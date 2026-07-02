export class GetOrderHistoryQuery {}

export class GetOrderStateQuery {
  constructor(public readonly orderId: string) {}
}

export class GetOrderEventsQuery {
  constructor(public readonly orderId: string) {}
}

export class GetAllEventsQuery {}
