import { Controller, Post, Get, Body, Param, Sse, Logger } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { PlaceOrderCommand } from './cqrs/order.commands';
import { GetOrderHistoryQuery, GetOrderStateQuery, GetOrderEventsQuery, GetAllEventsQuery } from './cqrs/order.queries';
import { EventSseService } from './event-sse.service';

@Controller('orders')
export class OrderController {
  private readonly logger = new Logger(OrderController.name);

  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly sseService: EventSseService,
  ) {}

  @Post()
  async placeOrder(@Body() body: {
    customerId: string;
    restaurantId: string;
    items: Array<{ name: string; quantity: number }>;
    totalAmount: number;
    forcePaymentFail?: boolean;
    forceDeliveryFail?: boolean;
  }) {
    this.logger.log(`Received order request for customer ${body.customerId}`);
    const orderId = await this.commandBus.execute(
      new PlaceOrderCommand(
        body.customerId,
        body.restaurantId,
        body.items,
        body.totalAmount,
        body.forcePaymentFail,
        body.forceDeliveryFail,
      ),
    );
    return { orderId, status: 'PROCESSING' };
  }

  @Get()
  async getOrderHistory() {
    return this.queryBus.execute(new GetOrderHistoryQuery());
  }

  @Get('events')
  async getAllEvents() {
    return this.queryBus.execute(new GetAllEventsQuery());
  }

  @Get(':id/state')
  async getOrderState(@Param('id') orderId: string) {
    return this.queryBus.execute(new GetOrderStateQuery(orderId));
  }

  @Get(':id/events')
  async getOrderEvents(@Param('id') orderId: string) {
    return this.queryBus.execute(new GetOrderEventsQuery(orderId));
  }

  @Sse('sse')
  sse() {
    this.logger.log('Client connected to Order Server-Sent Events stream');
    return this.sseService.stream();
  }
}
