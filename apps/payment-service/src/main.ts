import { NestFactory } from '@nestjs/core';
import { Transport, MicroserviceOptions } from '@nestjs/microservices';
import { PaymentModule } from './payment.module';
import { QUEUES } from '@shared/index';
import { Logger } from '@nestjs/common';

async function bootstrap() {
  const logger = new Logger('PaymentService');
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(PaymentModule, {
    transport: Transport.RMQ,
    options: {
      urls: ['amqp://localhost:5672'],
      queue: QUEUES.PAYMENT,
      queueOptions: {
        durable: false,
      },
    },
  });
  await app.listen();
  logger.log('Payment Microservice is running on RabbitMQ');
}
bootstrap();
