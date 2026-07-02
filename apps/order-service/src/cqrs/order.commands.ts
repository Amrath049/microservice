export class PlaceOrderCommand {
  constructor(
    public readonly customerId: string,
    public readonly restaurantId: string,
    public readonly items: Array<{ name: string; quantity: number }>,
    public readonly totalAmount: number,
    public readonly forcePaymentFail?: boolean,
    public readonly forceDeliveryFail?: boolean,
  ) {}
}
