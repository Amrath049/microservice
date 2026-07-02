import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CqrsModule } from '@nestjs/cqrs';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { QUEUES } from '@shared/index';

import { OrderController } from './order.controller';
import { EventEntity } from './event-store/event.entity';
import { OrderHistory } from './cqrs/order-history.entity';
import { EventStoreService } from './event-store/event-store.service';
import { OrderSagaOrchestrator } from './saga/order-saga.orchestrator';
import { EventSseService } from './event-sse.service';

import {
  PlaceOrderHandler,
  GetOrderHistoryHandler,
  GetOrderStateHandler,
  GetOrderEventsHandler,
  GetAllEventsHandler,
  OrderProjectionsHandler,
} from './cqrs/order.handlers';

@Module({
  imports: [
    CqrsModule,
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: 'localhost',
      port: 5432,
      username: 'postgres',
      password: 'password',
      database: 'order_db',
      entities: [EventEntity, OrderHistory],
      synchronize: true,
    }),
    TypeOrmModule.forFeature([EventEntity, OrderHistory]),
    ClientsModule.register([
      {
        name: 'PAYMENT_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: ['amqp://localhost:5672'],
          queue: QUEUES.PAYMENT,
          queueOptions: {
            durable: false,
          },
        },
      },
      {
        name: 'RESTAURANT_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: ['amqp://localhost:5672'],
          queue: QUEUES.RESTAURANT,
          queueOptions: {
            durable: false,
          },
        },
      },
      {
        name: 'DELIVERY_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: ['amqp://localhost:5672'],
          queue: QUEUES.DELIVERY,
          queueOptions: {
            durable: false,
          },
        },
      },
    ]),
  ],
  controllers: [OrderController],
  providers: [
    EventStoreService,
    OrderSagaOrchestrator,
    EventSseService,
    PlaceOrderHandler,
    GetOrderHistoryHandler,
    GetOrderStateHandler,
    GetOrderEventsHandler,
    GetAllEventsHandler,
    OrderProjectionsHandler,
  ],
})
export class OrderModule {}
