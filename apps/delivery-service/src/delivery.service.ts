import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DeliveryAssignment } from './delivery.entity';
import { AssignRiderPayload, ReleaseRiderPayload } from '@shared/index';

@Injectable()
export class DeliveryService {
  private readonly logger = new Logger(DeliveryService.name);

  private readonly riders = ['Ramesh Kumar', 'Suresh Raina', 'Amit Sharma', 'Priya Patel', 'Sunita Rao'];

  constructor(
    @InjectRepository(DeliveryAssignment)
    private readonly repo: Repository<DeliveryAssignment>,
  ) {}

  async assign(payload: AssignRiderPayload) {
    this.logger.log(`Assigning rider for Order ${payload.orderId} at Restaurant ${payload.restaurantId}`);

    // Simulation of failure:
    // 1. Explicitly forced failure from UI
    // 2. Special restaurant ID 'no-riders' represents rider shortage simulation
    if (payload.forceFail || payload.restaurantId === 'no-riders') {
      this.logger.warn(`No riders available for Order ${payload.orderId}`);
      return { success: false, message: 'No delivery partners nearby' };
    }

    const riderName = this.riders[Math.floor(Math.random() * this.riders.length)];
    const assignment = this.repo.create({
      orderId: payload.orderId,
      riderName,
      status: 'ASSIGNED',
    });

    await this.repo.save(assignment);
    this.logger.log(`Rider ${riderName} assigned to Order ${payload.orderId}`);
    return { success: true, riderName };
  }

  async release(payload: ReleaseRiderPayload) {
    this.logger.log(`Releasing rider for Order ${payload.orderId}`);

    const assignment = await this.repo.findOne({
      where: { orderId: payload.orderId, status: 'ASSIGNED' },
    });

    if (!assignment) {
      this.logger.warn(`Active rider assignment not found for Order ${payload.orderId}`);
      return { success: false, message: 'Active assignment not found' };
    }

    assignment.status = 'RELEASED';
    await this.repo.save(assignment);
    this.logger.log(`Released rider ${assignment.riderName} from Order ${payload.orderId}`);
    return { success: true };
  }

  async getAssignments() {
    return this.repo.find({ order: { createdAt: 'DESC' } });
  }
}
