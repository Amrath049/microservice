import { NestFactory } from '@nestjs/core';
import { OrderModule } from './order.module';
import { Logger } from '@nestjs/common';

async function bootstrap() {
  const logger = new Logger('OrderService');
  const app = await NestFactory.create(OrderModule);
  
  // Enable CORS so the React frontend or API gateway can connect
  app.enableCors();
  
  await app.listen(3001);
  logger.log('Order Service HTTP API running on port 3001');
}
bootstrap();
