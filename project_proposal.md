# Mini-QuickBite: A Hands-on Microservices Learning Project (Final Design)

To help you master the concepts described in [microservices-patterns-guide.md](file:///d:/ProjectsRecent/microservice/microservices-patterns-guide.md), we will build **Mini-QuickBite**, a simplified event-driven food delivery backend.

Based on your preferences, this project will be built as a **NestJS Monorepo** running on **Docker Compose** with **PostgreSQL** and **RabbitMQ**, accompanied by a **React/Vite web UI** to visually inspect everything.

---

## 1. System Architecture & Tech Stack

Our services are fully decoupled. They share a repository (monorepo), but run as separate processes, listen on separate ports, communicate via **RabbitMQ** messages, and connect to **separate PostgreSQL databases**.

```mermaid
graph TD
    Client[Web UI - Vite/React] -->|HTTP: Port 5173 / 3000| Gateway[API Gateway Service: Port 3000]
    
    subgraph Docker Infrastructure
        RMQ[RabbitMQ Broker: Port 5672 / 15672]
        DB[(PostgreSQL Container: Port 5432)]
    end

    Gateway -->|HTTP / Aggregation| OrderSvc[Order Service: Port 3001]
    
    OrderSvc -->|Publish Event / Command| RMQ
    RMQ -->|Subscribes / Processes| PaymentSvc[Payment Service: Port 3002]
    RMQ -->|Subscribes / Processes| RestaurantSvc[Restaurant Service: Port 3003]
    RMQ -->|Subscribes / Processes| DeliverySvc[Delivery Service: Port 3004]

    %% Databases
    OrderSvc -->|Writes/Reads| order_db[(order_db - Event Store & Read Model)]
    PaymentSvc -->|Writes| payment_db[(payment_db)]
    RestaurantSvc -->|Writes| restaurant_db[(restaurant_db)]
    DeliverySvc -->|Writes| delivery_db[(delivery_db)]
```

### Runtime Ports
* **Web UI**: `http://localhost:5173` (Vite dev server)
* **API Gateway**: `http://localhost:3000` (Direct HTTP entry point)
* **RabbitMQ Management Dashboard**: `http://localhost:15672` (Inspect queues, exchanges, and messages)
* **PostgreSQL**: `localhost:5432` (Contains databases: `order_db`, `payment_db`, `restaurant_db`, `delivery_db`)

---

## 2. The Services & Their Roles

### 1. API Gateway (Port 3000)
* **Role**: The front door.
* **Responsibilities**:
  * Proxies HTTP requests to the Order Service.
  * Aggregates data for the Web UI home page (combining restaurant list, active offers, and active user orders in one HTTP call).

### 2. Order Service (Port 3001)
* **Role**: Orchestrates the order lifecycles and manages state.
* **Key Patterns**:
  * **Event Sourcing**: Stores orders as a stream of events (`OrderPlaced`, `PaymentAuthorized`, `RestaurantAccepted`, `RiderAssigned`, `OrderCancelled`, etc.) in the `events` table of `order_db`.
  * **CQRS**: 
    * *Write Model*: Appends new events to the Event Store.
    * *Read Model*: Projections subscribe to events and update a denormalized table `order_history` optimized for fast queries.
  * **Saga Orchestration**: Controls the flow of the transactions via RabbitMQ:
    1. Send `ProcessPaymentCommand` -> Payment Service
    2. Send `ConfirmRestaurantCommand` -> Restaurant Service
    3. Send `AssignRiderCommand` -> Delivery Service
    *If any service fails (e.g. Delivery rider assignment fails), the orchestrator emits corresponding compensation events (`RefundPaymentCommand`, `CancelRestaurantOrderCommand`) to rollback state in reverse order.*

### 3. Payment Service (Port 3002)
* **Role**: Simulates credit card charges and refunds.
* **Actions**: Listens for payment commands and publishes `PaymentAuthorized` or `PaymentRefunded` events. Can simulate card declines for test cases.

### 4. Restaurant Service (Port 3003)
* **Role**: Simulates restaurant accepting/rejecting the order.
* **Actions**: Listens for confirmation commands and publishes `RestaurantAccepted` or `RestaurantCancelled` events.

### 5. Delivery Service (Port 3004)
* **Role**: Simulates rider dispatch.
* **Actions**: Listens for rider commands and publishes `RiderAssigned` or `RiderReleased` events. Can simulate "No Riders Available" to test the Saga rollback.

---

## 3. Order Saga Flow & Compensations

Here is a visual showing what happens when a **Rider Assignment Fails** (No riders available), triggering a roll-back compensation sequence:

```mermaid
sequenceDiagram
    autonumber
    participant Gateway as API Gateway
    participant Order as Order Service (Orchestrator)
    participant RMQ as RabbitMQ (Broker)
    participant Payment as Payment Service
    participant Restaurant as Restaurant Service
    participant Delivery as Delivery Service

    Gateway->>Order: POST /api/orders (Create Order)
    Note over Order: Appends "OrderPlaced" to Event Store
    
    Order->>RMQ: Publish: ProcessPaymentCommand
    RMQ->>Payment: Deliver Command
    Payment->>Payment: Deduct funds
    Payment->>RMQ: Publish: PaymentAuthorizedEvent
    RMQ->>Order: Deliver Event
    Note over Order: Appends "PaymentAuthorized" to Event Store

    Order->>RMQ: Publish: ConfirmRestaurantCommand
    RMQ->>Restaurant: Deliver Command
    Restaurant->>Restaurant: Confirm food items
    Restaurant->>RMQ: Publish: RestaurantAcceptedEvent
    RMQ->>Order: Deliver Event
    Note over Order: Appends "RestaurantAccepted" to Event Store

    Order->>RMQ: Publish: AssignRiderCommand
    RMQ->>Delivery: Deliver Command
    Note over Delivery: Simulated Failure:<br/>No riders nearby!
    Delivery->>RMQ: Publish: RiderAssignmentFailedEvent
    RMQ->>Order: Deliver Event
    Note over Order: Appends "RiderAssignmentFailed" to Event Store

    Note over Order: Saga Orchestrator detects failure!<br/>Triggers compensations in reverse order
    
    Order->>RMQ: Publish: CancelRestaurantOrderCommand
    RMQ->>Restaurant: Deliver Command
    Restaurant->>Restaurant: Cancel food prep
    Restaurant->>RMQ: Publish: RestaurantCancelledEvent
    
    Order->>RMQ: Publish: RefundPaymentCommand
    RMQ->>Payment: Deliver Command
    Payment->>Payment: Credit refund
    Payment->>RMQ: Publish: PaymentRefundedEvent

    RMQ->>Order: Deliver events
    Note over Order: Appends "OrderCancelled" to Event Store
    Note over Order: CQRS read projection updates final state to "CANCELLED"
```

---

## 4. Visual Web Interface
To make learning interactive, we will build a modern dashboard:
1. **Interactive Order Placer**: Place normal orders, or trigger simulation buttons like "Force Payment Failure" or "Force Delivery Failure".
2. **Saga Live Animation**: Visual pipeline illustrating RabbitMQ traffic in real time.
3. **Event Log Inspector**: View the raw, chronological PostgreSQL event stream.
4. **CQRS Read Store**: View the denormalized read database records.
