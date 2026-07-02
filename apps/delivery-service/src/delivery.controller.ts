import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { DeliveryService } from './delivery.service';
import { PATTERNS, AssignRiderPayload, ReleaseRiderPayload } from '@shared/index';

@Controller()
export class DeliveryController {
  constructor(private readonly service: DeliveryService) {}

  @MessagePattern(PATTERNS.ASSIGN_RIDER)
  async handleAssign(@Payload() payload: AssignRiderPayload) {
    return this.service.assign(payload);
  }

  @MessagePattern(PATTERNS.RELEASE_RIDER)
  async handleRelease(@Payload() payload: ReleaseRiderPayload) {
    return this.service.release(payload);
  }

  @MessagePattern('get_delivery_assignments')
  async handleGetAssignments() {
    return this.service.getAssignments();
  }
}
