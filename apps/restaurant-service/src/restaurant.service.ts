import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RestaurantConfirmation } from './restaurant.entity';
import { ConfirmRestaurantPayload, CancelRestaurantPayload } from '@shared/index';

@Injectable()
export class RestaurantService {
  private readonly logger = new Logger(RestaurantService.name);

  constructor(
    @InjectRepository(RestaurantConfirmation)
    private readonly repo: Repository<RestaurantConfirmation>,
  ) {}

  async confirm(payload: ConfirmRestaurantPayload) {
    this.logger.log(`Checking restaurant availability for Order ${payload.orderId} at Restaurant ${payload.restaurantId}`);

    // Simulation of failure:
    // 1. Explicitly forced failure from UI
    // 2. Special restaurant ID 'closed-restaurant' represent a restaurant closing simulation
    if (payload.forceFail || payload.restaurantId === 'closed-restaurant') {
      this.logger.warn(`Restaurant confirmation failed for Order ${payload.orderId}`);
      return { success: false, message: 'Restaurant is closed or out of ingredients' };
    }

    const confirmation = this.repo.create({
      orderId: payload.orderId,
      restaurantId: payload.restaurantId,
      status: 'CONFIRMED',
    });

    await this.repo.save(confirmation);
    this.logger.log(`Restaurant confirmed Order ${payload.orderId}`);
    return { success: true };
  }

  async cancel(payload: CancelRestaurantPayload) {
    this.logger.log(`Cancelling restaurant confirmation for Order ${payload.orderId}`);

    const confirmation = await this.repo.findOne({
      where: { orderId: payload.orderId, status: 'CONFIRMED' },
    });

    if (!confirmation) {
      this.logger.warn(`Active confirmation not found for Order ${payload.orderId}`);
      return { success: false, message: 'Active confirmation not found' };
    }

    confirmation.status = 'CANCELLED';
    await this.repo.save(confirmation);
    this.logger.log(`Cancelled restaurant order confirmation for Order ${payload.orderId}`);
    return { success: true };
  }

  async getConfirmations() {
    return this.repo.find({ order: { createdAt: 'DESC' } });
  }
}
