import { NestFactory } from '@nestjs/core';
import { Transport, MicroserviceOptions } from '@nestjs/microservices';
import { RestaurantModule } from './restaurant.module';
import { QUEUES } from '@shared/index';
import { Logger } from '@nestjs/common';

async function bootstrap() {
  const logger = new Logger('RestaurantService');
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(RestaurantModule, {
    transport: Transport.RMQ,
    options: {
      urls: ['amqp://localhost:5672'],
      queue: QUEUES.RESTAURANT,
      queueOptions: {
        durable: false,
      },
    },
  });
  await app.listen();
  logger.log('Restaurant Microservice is running on RabbitMQ');
}
bootstrap();
