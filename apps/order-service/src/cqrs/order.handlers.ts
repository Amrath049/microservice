import { CommandHandler, ICommandHandler, QueryHandler, IQueryHandler, EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Logger } from '@nestjs/common';
import { PlaceOrderCommand } from './order.commands';
import { GetOrderHistoryQuery, GetOrderStateQuery, GetOrderEventsQuery, GetAllEventsQuery } from './order.queries';
import { OrderHistory } from './order-history.entity';
import { EventEntity } from '../event-store/event.entity';
import { EventStoreService } from '../event-store/event-store.service';
import { OrderSagaOrchestrator } from '../saga/order-saga.orchestrator';
import { EventSseService } from '../event-sse.service';

// ==========================================
// 1. COMMAND HANDLERS (Write Side)
// ==========================================

@CommandHandler(PlaceOrderCommand)
export class PlaceOrderHandler implements ICommandHandler<PlaceOrderCommand> {
  private readonly logger = new Logger(PlaceOrderHandler.name);

  constructor(
    private readonly eventStore: EventStoreService,
    private readonly sagaOrchestrator: OrderSagaOrchestrator,
  ) {}

  async execute(command: PlaceOrderCommand): Promise<string> {
    const orderId = `ORD-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
    this.logger.log(`Handling PlaceOrderCommand for Order ${orderId}`);

    // Append the initial OrderPlaced event to the event store
    await this.eventStore.append(orderId, 'OrderPlaced', {
      customerId: command.customerId,
      restaurantId: command.restaurantId,
      items: command.items,
      totalAmount: command.totalAmount,
    });

    // Start Saga asynchronously in the background so we don't block the client
    this.sagaOrchestrator.execute(orderId, {
      customerId: command.customerId,
      restaurantId: command.restaurantId,
      items: command.items,
      totalAmount: command.totalAmount,
      forcePaymentFail: command.forcePaymentFail,
      forceDeliveryFail: command.forceDeliveryFail,
    });

    // Immediately return the generated orderId
    return orderId;
  }
}

// ==========================================
// 2. QUERY HANDLERS (Read Side)
// ==========================================

@QueryHandler(GetOrderHistoryQuery)
export class GetOrderHistoryHandler implements IQueryHandler<GetOrderHistoryQuery> {
  constructor(
    @InjectRepository(OrderHistory)
    private readonly repo: Repository<OrderHistory>,
  ) {}

  async execute(): Promise<OrderHistory[]> {
    return this.repo.find({ order: { createdAt: 'DESC' } });
  }
}

@QueryHandler(GetOrderStateQuery)
export class GetOrderStateHandler implements IQueryHandler<GetOrderStateQuery> {
  constructor(private readonly eventStore: EventStoreService) {}

  async execute(query: GetOrderStateQuery): Promise<any> {
    // Replay events to build the current state (time-travel/event sourcing rehydration)
    return this.eventStore.rehydrate(query.orderId);
  }
}

@QueryHandler(GetOrderEventsQuery)
export class GetOrderEventsHandler implements IQueryHandler<GetOrderEventsQuery> {
  constructor(private readonly eventStore: EventStoreService) {}

  async execute(query: GetOrderEventsQuery): Promise<EventEntity[]> {
    return this.eventStore.getEventsByOrderId(query.orderId);
  }
}

@QueryHandler(GetAllEventsQuery)
export class GetAllEventsHandler implements IQueryHandler<GetAllEventsQuery> {
  constructor(private readonly eventStore: EventStoreService) {}

  async execute(): Promise<EventEntity[]> {
    return this.eventStore.getAllEvents();
  }
}

// ==========================================
// 3. PROJECTIONS (Event Handlers that update Read DB)
// ==========================================

@EventsHandler(EventEntity)
export class OrderProjectionsHandler implements IEventHandler<EventEntity> {
  private readonly logger = new Logger(OrderProjectionsHandler.name);

  constructor(
    @InjectRepository(OrderHistory)
    private readonly readRepo: Repository<OrderHistory>,
    private readonly sseService: EventSseService,
  ) {}

  async handle(event: EventEntity) {
    this.logger.log(`PROJECTION: Processing event ${event.type} for Order ${event.orderId}`);

    switch (event.type) {
      case 'OrderPlaced':
        const newOrder = this.readRepo.create({
          orderId: event.orderId,
          customerId: event.payload.customerId,
          restaurantId: event.payload.restaurantId,
          totalAmount: event.payload.totalAmount,
          items: event.payload.items,
          status: 'PLACED',
          riderName: null,
        });
        await this.readRepo.save(newOrder);
        break;

      case 'PaymentAuthorized':
        await this.readRepo.update(event.orderId, { status: 'PAID' });
        break;

      case 'RestaurantAccepted':
        await this.readRepo.update(event.orderId, { status: 'CONFIRMED' });
        break;

      case 'RiderAssigned':
        await this.readRepo.update(event.orderId, {
          status: 'ASSIGNED',
          riderName: event.payload.riderName,
        });
        break;

      case 'OrderCompleted':
        await this.readRepo.update(event.orderId, { status: 'COMPLETED' });
        break;

      case 'OrderCancelled':
        await this.readRepo.update(event.orderId, { status: 'CANCELLED' });
        break;

      default:
        // Other events (compensations like PaymentRefunded, RiderReleased) don't change status directly
        // because the OrderCancelled event is always appended at the end of a failed Saga flow.
        break;
    }

    // Emit event to the SSE clients (real-time React UI)
    this.sseService.emit({
      orderId: event.orderId,
      type: event.type,
      payload: event.payload,
      timestamp: event.timestamp || new Date(),
    });
  }
}
