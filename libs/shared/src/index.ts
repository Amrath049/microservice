// Queue names
export const QUEUES = {
  ORDER: 'order_queue',
  PAYMENT: 'payment_queue',
  RESTAURANT: 'restaurant_queue',
  DELIVERY: 'delivery_queue',
};

// Message patterns (Commands & Events)
export const PATTERNS = {
  // Commands sent from Order Orchestrator to other services
  PROCESS_PAYMENT: 'process_payment',
  REFUND_PAYMENT: 'refund_payment',
  CONFIRM_RESTAURANT: 'confirm_restaurant',
  CANCEL_RESTAURANT: 'cancel_restaurant',
  ASSIGN_RIDER: 'assign_rider',
  RELEASE_RIDER: 'release_rider',

  // Events published by services (for SSE / logging / CQRS read projections)
  EVENT_PUBLISHED: 'event_published',
};

// DTO Interfaces
export interface ProcessPaymentPayload {
  orderId: string;
  amount: number;
  customerId: string;
  forceFail?: boolean;
}

export interface RefundPaymentPayload {
  orderId: string;
  amount: number;
}

export interface ConfirmRestaurantPayload {
  orderId: string;
  restaurantId: string;
  items: Array<{ name: string; quantity: number }>;
  forceFail?: boolean;
}

export interface CancelRestaurantPayload {
  orderId: string;
}

export interface AssignRiderPayload {
  orderId: string;
  restaurantId: string;
  forceFail?: boolean;
}

export interface ReleaseRiderPayload {
  orderId: string;
}

// Global Event structure for Event Sourcing & CQRS Projections
export interface OrderEvent {
  id?: number;
  orderId: string;
  type: string;
  payload: any;
  timestamp: Date;
}
