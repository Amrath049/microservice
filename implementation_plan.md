# Implementation Plan: Mini-QuickBite Microservices Learning Project (Final)

We will build the **Mini-QuickBite** learning project using a NestJS monorepo, Docker Compose (PostgreSQL and RabbitMQ), and a Vite+React frontend dashboard.

For complete design details and diagrams, please review the [project_proposal.md](file:///d:/ProjectsRecent/microservice/project_proposal.md) artifact.

---

## User Review Required

All major configurations have been selected:
* **Database**: PostgreSQL (Docker-compose)
* **Message Broker**: RabbitMQ (Docker-compose)
* **Interface**: Vite + React Web App

> [!IMPORTANT]
> **Port Requirements**
> Please make sure ports `3000`, `3001`, `3002`, `3003`, `3004`, `5432`, `5672`, `15672`, and `5173` are free on your machine before running.

---

## Proposed Changes

We will create a NestJS monorepo structure. The code will live inside the workspace directory `d:\ProjectsRecent\microservice`.

### 1. Root & Infrastructure Configuration

We will write configurations to boot PostgreSQL and RabbitMQ and run our microservices concurrently.

#### [NEW] [docker-compose.yml](file:///d:/ProjectsRecent/microservice/docker-compose.yml)
Runs a PostgreSQL database (initialized with the necessary separate schemas/databases) and a RabbitMQ broker with the management UI active.

#### [NEW] [init-db.sql](file:///d:/ProjectsRecent/microservice/init-db.sql)
A SQL script mounted inside PostgreSQL to automatically create the databases: `order_db`, `payment_db`, `restaurant_db`, `delivery_db`.

#### [NEW] [package.json](file:///d:/ProjectsRecent/microservice/package.json)
Configures the NPM monorepo scripts, and installs NestJS dependencies, `@nestjs/microservices`, `@nestjs/typeorm`, `pg`, `amqplib`, and UI dependencies.

#### [NEW] [nest-cli.json](file:///d:/ProjectsRecent/microservice/nest-cli.json)
Nest CLI config for compiling our monorepo projects.

#### [NEW] [tsconfig.json](file:///d:/ProjectsRecent/microservice/tsconfig.json)
Typescript configuration for the NestJS workspace.

---

### 2. Services Configuration

Each service will live inside the `apps` directory:

#### [NEW] API Gateway Service `apps/api-gateway`
* Relays HTTP requests to `order-service` via HTTP clients.
* Serves the aggregated homepage API.
* Proxies SSE (Server-Sent Events) or WebSockets from the order service to the frontend so the UI updates automatically as events happen.

#### [NEW] Order Service `apps/order-service`
* Connects to `order_db` and RabbitMQ.
* Stores events in `events` database table (Event Sourcing).
* Separates reads and writes via NestJS CQRS (Write DB = Event Store, Read DB = Denormalized `order_history` table).
* Manages the Saga Orchestrator to dispatch `ProcessPayment`, `ConfirmRestaurant`, and `AssignRider` commands over RabbitMQ, listening to success/failure events and executing compensations.

#### [NEW] Payment Service `apps/payment-service`
* Connects to `payment_db` and RabbitMQ.
* Listens for `ProcessPaymentCommand` and `RefundPaymentCommand`.
* Publishes `PaymentAuthorizedEvent` or `PaymentRefundedEvent`. Contains a toggle or route to force failure.

#### [NEW] Restaurant Service `apps/restaurant-service`
* Connects to `restaurant_db` and RabbitMQ.
* Listens for `ConfirmRestaurantCommand` and `CancelRestaurantOrderCommand`.
* Publishes `RestaurantAcceptedEvent` or `RestaurantCancelledEvent`.

#### [NEW] Delivery Service `apps/delivery-service`
* Connects to `delivery_db` and RabbitMQ.
* Listens for `AssignRiderCommand` and `ReleaseRiderCommand`.
* Publishes `RiderAssignedEvent` or `RiderReleasedEvent` or `RiderAssignmentFailedEvent` (if failure toggled).

---

### 3. Frontend Web Client

#### [NEW] Visual Web App `apps/web-client`
* A Vite + React application.
* Connects to the API Gateway.
* Renders:
  * **Saga Simulator Panel**: Place order buttons (Normal, Force Payment Failure, Force Rider Failure).
  * **Saga Live Animation**: Visual pipeline illustrating RabbitMQ traffic in real time.
  * **Event Log Inspector**: View the raw, chronological PostgreSQL event stream.
  * **CQRS Read Store**: View the denormalized read database records.

---

## Verification Plan

### Automated/Infrastructure Tests
1. Boot PostgreSQL and RabbitMQ: `docker compose up -d`
2. Connect to PostgreSQL and verify databases are created.
3. Access RabbitMQ Management at `http://localhost:15672` to verify connection.

### Manual Verification
1. Run the entire monorepo: `npm run start:dev` (starts all services and the Vite frontend).
2. Open `http://localhost:5173` in the browser.
3. Place a successful order and trace the green flow (Saga complete). Inspect the Event Store in the UI.
4. Place a failed order (force rider assignment failure) and trace the rollback red/orange flow (Saga compensations run successfully). Inspect the refunded database tables.
