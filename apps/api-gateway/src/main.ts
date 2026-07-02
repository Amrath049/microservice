import { NestFactory } from '@nestjs/core';
import { GatewayModule } from './gateway.module';
import { Logger } from '@nestjs/common';

async function bootstrap() {
  const logger = new Logger('ApiGateway');
  const app = await NestFactory.create(GatewayModule);
  
  // Enable CORS for frontend Vite web client
  app.enableCors();
  
  await app.listen(3000);
  logger.log('API Gateway running on port 3000');
}
bootstrap();
