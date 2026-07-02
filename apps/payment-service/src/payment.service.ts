import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Payment } from './payment.entity';
import { ProcessPaymentPayload, RefundPaymentPayload } from '@shared/index';

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
  ) {}

  async charge(payload: ProcessPaymentPayload) {
    this.logger.log(`Processing payment for Order ${payload.orderId} of amount ${payload.amount}`);

    // Simulation of failure:
    // 1. Explicitly forced failure from UI
    // 2. Magic amount 400 represents a card decline simulation
    if (payload.forceFail || payload.amount === 400) {
      this.logger.warn(`Payment failed/declined for Order ${payload.orderId}`);
      const payment = this.paymentRepository.create({
        orderId: payload.orderId,
        customerId: payload.customerId,
        amount: payload.amount,
        status: 'FAILED',
        transactionId: null,
      });
      await this.paymentRepository.save(payment);
      return { success: false, message: 'Card declined / Insufficient funds' };
    }

    const transactionId = `TX-${Math.random().toString(36).substring(2, 11).toUpperCase()}`;
    const payment = this.paymentRepository.create({
      orderId: payload.orderId,
      customerId: payload.customerId,
      amount: payload.amount,
      status: 'AUTHORIZED',
      transactionId,
    });

    await this.paymentRepository.save(payment);
    this.logger.log(`Payment authorized successfully. TxID: ${transactionId}`);
    return { success: true, transactionId };
  }

  async refund(payload: RefundPaymentPayload) {
    this.logger.log(`Processing refund for Order ${payload.orderId}`);

    const payment = await this.paymentRepository.findOne({
      where: { orderId: payload.orderId, status: 'AUTHORIZED' },
    });

    if (!payment) {
      this.logger.warn(`Active authorized payment not found for Order ${payload.orderId}`);
      return { success: false, message: 'Authorized payment not found' };
    }

    payment.status = 'REFUNDED';
    await this.paymentRepository.save(payment);
    this.logger.log(`Refunded payment for Order ${payload.orderId}`);
    return { success: true };
  }

  async getPayments() {
    return this.paymentRepository.find({ order: { createdAt: 'DESC' } });
  }
}
