import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEntity } from './event.entity';
import { EventBus } from '@nestjs/cqrs';
import { OrderEvent } from '@shared/index';

@Injectable()
export class EventStoreService {
  private readonly logger = new Logger(EventStoreService.name);

  constructor(
    @InjectRepository(EventEntity)
    private readonly repo: Repository<EventEntity>,
    private readonly eventBus: EventBus,
  ) {}

  async append(orderId: string, type: string, payload: any): Promise<EventEntity> {
    this.logger.log(`Appending event: ${type} for Order ${orderId}`);
    
    const event = this.repo.create({
      orderId,
      type,
      payload,
    });
    
    const savedEvent = await this.repo.save(event);

    // Publish to NestJS CQRS EventBus so Projections can update the read model
    this.eventBus.publish(savedEvent);

    return savedEvent;
  }

  async getEventsByOrderId(orderId: string): Promise<EventEntity[]> {
    return this.repo.find({
      where: { orderId },
      order: { timestamp: 'ASC' },
    });
  }

  async getAllEvents(): Promise<EventEntity[]> {
    return this.repo.find({
      order: { timestamp: 'DESC' },
    });
  }

  // Event Sourcing "Rehydration" (rebuilding the aggregate state by folding events)
  async rehydrate(orderId: string): Promise<any> {
    const events = await this.getEventsByOrderId(orderId);
    if (events.length === 0) return null;

    return events.reduce((state: any, event) => {
      switch (event.type) {
        case 'OrderPlaced':
          return {
            orderId: event.orderId,
            customerId: event.payload.customerId,
            restaurantId: event.payload.restaurantId,
            totalAmount: event.payload.totalAmount,
            items: event.payload.items,
            status: 'PLACED',
            history: [event.type],
          };
        case 'PaymentAuthorized':
          return {
            ...state,
            status: 'PAID',
            transactionId: event.payload.transactionId,
            history: [...state.history, event.type],
          };
        case 'PaymentRefunded':
          return {
            ...state,
            status: 'REFUNDED',
            history: [...state.history, event.type],
          };
        case 'RestaurantAccepted':
          return {
            ...state,
            status: 'CONFIRMED',
            history: [...state.history, event.type],
          };
        case 'RestaurantCancelled':
          return {
            ...state,
            status: 'RESTAURANT_CANCELLED',
            history: [...state.history, event.type],
          };
        case 'RiderAssigned':
          return {
            ...state,
            status: 'ASSIGNED',
            riderName: event.payload.riderName,
            history: [...state.history, event.type],
          };
        case 'RiderReleased':
          return {
            ...state,
            status: 'RIDER_RELEASED',
            history: [...state.history, event.type],
          };
        case 'OrderCompleted':
          return {
            ...state,
            status: 'COMPLETED',
            history: [...state.history, event.type],
          };
        case 'OrderCancelled':
          return {
            ...state,
            status: 'CANCELLED',
            history: [...state.history, event.type],
          };
        default:
          return state;
      }
    }, {} as any);
  }
}
