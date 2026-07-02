import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { RestaurantService } from './restaurant.service';
import { PATTERNS, ConfirmRestaurantPayload, CancelRestaurantPayload } from '@shared/index';

@Controller()
export class RestaurantController {
  constructor(private readonly service: RestaurantService) {}

  @MessagePattern(PATTERNS.CONFIRM_RESTAURANT)
  async handleConfirm(@Payload() payload: ConfirmRestaurantPayload) {
    return this.service.confirm(payload);
  }

  @MessagePattern(PATTERNS.CANCEL_RESTAURANT)
  async handleCancel(@Payload() payload: CancelRestaurantPayload) {
    return this.service.cancel(payload);
  }

  @MessagePattern('get_restaurant_confirmations')
  async handleGetConfirmations() {
    return this.service.getConfirmations();
  }
}
