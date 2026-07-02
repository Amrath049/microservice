import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { PaymentService } from './payment.service';
import { PATTERNS, ProcessPaymentPayload, RefundPaymentPayload } from '@shared/index';

@Controller()
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @MessagePattern(PATTERNS.PROCESS_PAYMENT)
  async handleProcessPayment(@Payload() payload: ProcessPaymentPayload) {
    return this.paymentService.charge(payload);
  }

  @MessagePattern(PATTERNS.REFUND_PAYMENT)
  async handleRefundPayment(@Payload() payload: RefundPaymentPayload) {
    return this.paymentService.refund(payload);
  }

  @MessagePattern('get_payments')
  async handleGetPayments() {
    return this.paymentService.getPayments();
  }
}
