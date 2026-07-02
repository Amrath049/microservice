import { Injectable, Inject, Logger } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { EventStoreService } from '../event-store/event-store.service';
import { PATTERNS } from '@shared/index';

@Injectable()
export class OrderSagaOrchestrator {
  private readonly logger = new Logger(OrderSagaOrchestrator.name);

  constructor(
    @Inject('PAYMENT_SERVICE') private readonly paymentClient: ClientProxy,
    @Inject('RESTAURANT_SERVICE') private readonly restaurantClient: ClientProxy,
    @Inject('DELIVERY_SERVICE') private readonly deliveryClient: ClientProxy,
    private readonly eventStore: EventStoreService,
  ) {}

  async execute(orderId: string, details: {
    customerId: string;
    restaurantId: string;
    items: any[];
    totalAmount: number;
    forcePaymentFail?: boolean;
    forceDeliveryFail?: boolean;
  }) {
    this.logger.log(`Starting Order Saga for Order ${orderId}`);
    const completedSteps: string[] = [];

    // Map compensating undo actions
    const compensations: Record<string, () => Promise<any>> = {
      payment: async () => {
        this.logger.warn(`SAGA COMPENSATE: Refunding payment for Order ${orderId}`);
        await this.eventStore.append(orderId, 'PaymentRefunded', { amount: details.totalAmount });
        return firstValueFrom(
          this.paymentClient.send(PATTERNS.REFUND_PAYMENT, { orderId, amount: details.totalAmount })
        );
      },
      restaurant: async () => {
        this.logger.warn(`SAGA COMPENSATE: Cancelling restaurant confirmation for Order ${orderId}`);
        await this.eventStore.append(orderId, 'RestaurantCancelled', {});
        return firstValueFrom(
          this.restaurantClient.send(PATTERNS.CANCEL_RESTAURANT, { orderId })
        );
      },
      delivery: async () => {
        this.logger.warn(`SAGA COMPENSATE: Releasing rider for Order ${orderId}`);
        await this.eventStore.append(orderId, 'RiderReleased', {});
        return firstValueFrom(
          this.deliveryClient.send(PATTERNS.RELEASE_RIDER, { orderId })
        );
      },
    };

    try {
      // Step 1: Charge Payment
      this.logger.log(`SAGA STEP 1: Charging customer for Order ${orderId}`);
      const paymentRes = await firstValueFrom(
        this.paymentClient.send(PATTERNS.PROCESS_PAYMENT, {
          orderId,
          amount: details.totalAmount,
          customerId: details.customerId,
          forceFail: details.forcePaymentFail,
        })
      );

      if (!paymentRes.success) {
        throw new Error(`Payment failed: ${paymentRes.message}`);
      }
      
      await this.eventStore.append(orderId, 'PaymentAuthorized', { transactionId: paymentRes.transactionId });
      completedSteps.push('payment');

      // Step 2: Confirm with Restaurant
      this.logger.log(`SAGA STEP 2: Requesting restaurant confirmation for Order ${orderId}`);
      const restaurantRes = await firstValueFrom(
        this.restaurantClient.send(PATTERNS.CONFIRM_RESTAURANT, {
          orderId,
          restaurantId: details.restaurantId,
          items: details.items,
        })
      );

      if (!restaurantRes.success) {
        throw new Error(`Restaurant confirmation failed: ${restaurantRes.message}`);
      }

      await this.eventStore.append(orderId, 'RestaurantAccepted', {});
      completedSteps.push('restaurant');

      // Step 3: Assign Rider
      this.logger.log(`SAGA STEP 3: Requesting rider assignment for Order ${orderId}`);
      const deliveryRes = await firstValueFrom(
        this.deliveryClient.send(PATTERNS.ASSIGN_RIDER, {
          orderId,
          restaurantId: details.restaurantId,
          forceFail: details.forceDeliveryFail,
        })
      );

      if (!deliveryRes.success) {
        throw new Error(`Delivery assignment failed: ${deliveryRes.message}`);
      }

      await this.eventStore.append(orderId, 'RiderAssigned', { riderName: deliveryRes.riderName });
      completedSteps.push('delivery');

      // Success path completed!
      this.logger.log(`Order Saga completed successfully for Order ${orderId}`);
      await this.eventStore.append(orderId, 'OrderCompleted', {});

    } catch (err) {
      this.logger.error(`Order Saga failed at step ${completedSteps.length + 1}: ${err.message}. Triggering rollback...`);
      
      // Log the failure event
      if (completedSteps.length === 0) {
        await this.eventStore.append(orderId, 'PaymentFailed', { reason: err.message });
      } else if (completedSteps.length === 1) {
        await this.eventStore.append(orderId, 'RestaurantRejected', { reason: err.message });
      } else if (completedSteps.length === 2) {
        await this.eventStore.append(orderId, 'RiderAssignmentFailed', { reason: err.message });
      }

      // Roll back completed steps in reverse order
      for (const step of completedSteps.reverse()) {
        try {
          await compensations[step]();
        } catch (compErr) {
          this.logger.error(`Failed executing compensation for step ${step}: ${compErr.message}`);
        }
      }

      // Append final cancelled event
      await this.eventStore.append(orderId, 'OrderCancelled', { reason: err.message });
    }
  }
}
