# Walkthrough: Mini-QuickBite Project Implementation & Verification

The **Mini-QuickBite** microservices learning project has been successfully built, started, and verified!

Every pattern from [microservices-patterns-guide.md](file:///d:/ProjectsRecent/microservice/microservices-patterns-guide.md) has been implemented and tested:
1. **API Gateway**: Hand-rolled NestJS Gateway routing HTTP endpoints and aggregating home screen requests.
2. **Saga Orchestrator**: Sequentially executing RabbitMQ requests with automated, reverse-sequence compensating transactions on failure.
3. **CQRS**: Separating write-side commands (saving events) from the denormalized read-side database (optimized for fast queries).
4. **Event Sourcing**: Storing order changes as append-only immutable events, and replaying them to rehydrate the state.

---

## 🎬 Real-time Interaction Demo (WebP Recording)

Below is the recording of the browser subagent interacting with the **Mini-QuickBite Dashboard**. It demonstrates:
- Placing a successful order and seeing the Saga pipeline light up green.
- Forcing a delivery failure to watch the orchestrator trigger orange compensation steps (refunding payment and cancelling restaurant confirmations) in reverse sequence.
- Selecting orders to inspect their live rehydrated aggregate states and event timelines.

The recording is saved locally in the artifacts directory:
[quickbite_visual_tests_1782963969339.webp](file:///C:/Users/Amruth%20Prasad/.gemini/antigravity-ide/brain/3fb3a4b5-f25b-42c0-b9fd-04f05ea9e701/quickbite_visual_tests_1782963969339.webp)

---

## 📸 Final Dashboard Flow Screenshot

Here is the final view of the dashboard showing both successful (`ORD-UBY36ND`) and cancelled (`ORD-U7BK9FU`) orders, along with the live event store log and rehydrated inspector.

The screenshot is saved locally in the artifacts directory:
[final_dashboard_flow_1782964321376.png](file:///C:/Users/Amruth%20Prasad/.gemini/antigravity-ide/brain/3fb3a4b5-f25b-42c0-b9fd-04f05ea9e701/final_dashboard_flow_1782964321376.png)

---

## 📁 Codebase & Folder Directory

The project is structured as a clean NestJS monorepo inside the workspace:

```
d:\ProjectsRecent\microservice\
  ├── apps\
  │    ├── api-gateway\          <-- API Gateway Service (Port 3000)
  │    ├── order-service\        <-- Core Order Service (Port 3001)
  │    ├── payment-service\      <-- Payment Service (Port 3002)
  │    ├── restaurant-service\   <-- Restaurant Service (Port 3003)
  │    ├── delivery-service\     <-- Delivery Service (Port 3004)
  │    └── web-client\           <-- Vite + React Front-end UI (Port 5173)
  ├── libs\
  │    └── shared\               <-- Shared DTOs, queue patterns, and interfaces
  ├── docker-compose.yml         <-- Launches PostgreSQL & RabbitMQ
  ├── init-db.sql                <-- Initializes order, payment, restaurant, and delivery DBs
  └── package.json               <-- Root configuration containing start script
```

---

## 🛠️ Key Pattern Implementations

Here is where the core code files live in the workspace:

### 1. API Gateway (Request Aggregation & Routing)
* File: [gateway.controller.ts](file:///d:/ProjectsRecent/microservice/apps/api-gateway/src/gateway.controller.ts)
* *Concept*: Gateway exposes `/api/home` which runs parallel fetches to gather restaurant details, offer banners, and recent orders from the order database, merging them into one JSON payload. It also proxies SSE stream connections to keep the UI in sync.

### 2. Event Sourcing (Append-Only Event Store & Rehydration)
* File: [event-store.service.ts](file:///d:/ProjectsRecent/microservice/apps/order-service/src/event-store/event-store.service.ts)
* *Concept*: When an event happens, `append()` inserts it into the `events` table of `order_db`. The `rehydrate()` method takes all events for an order, sorts them chronologically, and uses `.reduce()` to rebuild the latest balance and status from scratch (time-travel logic).

### 3. Saga Orchestrator (Consistency and Compensations)
* File: [order-saga.orchestrator.ts](file:///d:/ProjectsRecent/microservice/apps/order-service/src/saga/order-saga.orchestrator.ts)
* *Concept*: Manages the workflow by dispatching `ProcessPaymentCommand`, `ConfirmRestaurantCommand`, and `AssignRiderCommand` over RabbitMQ. If any step throws an error, the catch block triggers compensation actions (`RefundPaymentCommand`, `CancelRestaurantOrderCommand`) in reverse order.

### 4. CQRS (Command & Query Separation)
* File: [order.handlers.ts](file:///d:/ProjectsRecent/microservice/apps/order-service/src/cqrs/order.handlers.ts)
* *Concept*: Splits the write-handling commands (`PlaceOrderCommand` which generates UUIDs and appends events) from the query-handling models (`GetOrderHistoryQuery` which fetches immediately from `order_history` table). Projections listen to events and project them onto the denormalized read database.

---

## 🚀 How to Run the Project Locally

If the servers are stopped or you want to restart them, use these commands:

1. **Boot Docker Infrastructure**:
   ```bash
   npm run docker:up
   ```
   *This starts PostgreSQL and RabbitMQ. You can check the RabbitMQ panel at http://localhost:15672 (user: `guest`, pass: `guest`).*

2. **Boot All Services & Web Client Concurrently**:
   ```bash
   npm run start
   ```
   *This starts the API Gateway (port 3000), Order (port 3001), Payment (port 3002), Restaurant (port 3003), Delivery (port 3004), and the Vite web client (port 5173).*

3. **Interact and Learn**:
   * Open your browser to `http://localhost:5173/`.
   * Try normal orders and forced failures.
   * Open pgAdmin or any DB client at `localhost:5432` to inspect the `events` and `order_history` tables in the `order_db` database.
