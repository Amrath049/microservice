import { NestFactory } from '@nestjs/core';
import { Transport, MicroserviceOptions } from '@nestjs/microservices';
import { DeliveryModule } from './delivery.module';
import { QUEUES } from '@shared/index';
import { Logger } from '@nestjs/common';

async function bootstrap() {
  const logger = new Logger('DeliveryService');
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(DeliveryModule, {
    transport: Transport.RMQ,
    options: {
      urls: ['amqp://localhost:5672'],
      queue: QUEUES.DELIVERY,
      queueOptions: {
        durable: false,
      },
    },
  });
  await app.listen();
  logger.log('Delivery Microservice is running on RabbitMQ');
}
bootstrap();
