# Microservices Patterns — A Field Guide for Coders Splitting Up the Monolith

*Written for a backend developer (~2 years) who is comfortable with Node.js / NestJS / PostgreSQL but is meeting distributed-systems patterns for the first time.*

This is a companion to the deployment guide. Same rules: every term is explained the first time it appears, every concept gets a real-world (non-tech) analogy, and everything is anchored to one running example — **QuickBite**, a Swiggy/Zomato-style food delivery app.

We'll cover four patterns in this order: **Saga → CQRS → Event Sourcing → API Gateway**, then show all four working together in a single order, then a 30-day roadmap.

> ⚠️ **A senior-engineer warning up front:** these patterns are *powerful and frequently overused.* Each one trades simplicity for a specific benefit (scale, consistency, audit). You should reach for them when a real problem demands it — not on day one because they sound impressive. Each section ends with an honest "when NOT to use this." A boring modular monolith beats a broken microservices mess every single time.

---

## 0. Microservices in Five Minutes (the context these patterns live in)

You can't understand these four patterns without understanding the world they solve problems *for*. So let's set the stage.

### Monolith vs Microservices

> **Term — Monolith:** one single application that does everything — orders, payments, restaurants, delivery, notifications — all in one codebase, deployed as one unit, talking to one database.

> **Term — Microservices:** an architecture where you split that one big app into many small, independent services. Each service owns one business capability, has *its own database*, and is deployed independently.

> **Term — Service:** a small, self-contained app responsible for one thing (e.g. the Payment Service handles only payments).

### Real-world analogy 🍱

A **monolith** is an old-school all-in-one diner where one kitchen cooks every cuisine on the menu. Simple to start, but if the pizza oven breaks the whole kitchen shuts, and you can't expand the popular biryani station without rebuilding the entire kitchen.

**Microservices** are a **food court**: independent stalls (pizza, biryani, dosa, juice), each with its own kitchen, staff, and till. The juice stall can get busier and hire more people without touching the pizza stall. If one stall closes, the others keep serving. They coordinate (shared seating, a common entrance) but run independently.

### QuickBite, split up 🛵

A monolithic QuickBite is one app. The microservices version breaks into focused services, each with its own database:

- **Order Service** — creates and tracks orders
- **Payment Service** — charges cards, issues refunds
- **Restaurant Service** — menus, availability, accepting orders
- **Delivery Service** — assigns and tracks riders
- **Notification Service** — SMS / push / email
- **Offer Service** — coupons and discounts

**Why bother splitting?**
- **Independent scaling** — restaurant *browsing* gets 100× more traffic than *refunds*; scale them separately.
- **Independent deployment** — ship a delivery-tracking fix without redeploying payments.
- **Fault isolation** — if the Offer Service falls over, people can still order.
- **Team autonomy** — separate teams own separate services without stepping on each other.

### The new problems this creates (and which pattern fixes each)

Splitting the database is what makes microservices both powerful *and* hard. Three painful problems appear, plus one about the front door:

| New problem microservices create | The pattern that solves it |
|---|---|
| No single database transaction across services — how do you keep an order consistent when it spans Payment + Restaurant + Delivery? | **Saga** |
| Reads and writes now have wildly different needs and scale — how do you query data fast when it's scattered across services? | **CQRS** |
| How do you reliably track *what happened* across services, get a perfect audit trail, and rebuild state? | **Event Sourcing** |
| How do clients avoid talking to 20 separate services directly? | **API Gateway** |

One last term you'll need throughout, because these patterns are mostly **event-driven**:

> **Term — Event:** an immutable record that *something happened* — e.g. `OrderPlaced`, `PaymentAuthorized`. Past tense, factual, never changes.

> **Term — Message Broker (a.k.a. event bus, e.g. Kafka, RabbitMQ):** a piece of infrastructure services use to publish events and subscribe to them — like a post office or a group chat. Service A drops an event; any interested service picks it up, without A knowing or caring who's listening.

> **🔑 Key Takeaway:** Microservices give you independent scaling, deployment, and fault-isolation by splitting one app into many — but splitting the database breaks easy transactions and easy queries, which is exactly what the next four patterns exist to fix.

---

## 1. The Saga Pattern — Transactions Across Services

### The problem

In your monolith, placing an order is *one database transaction*. The database guarantees **ACID** — most importantly **atomicity**: either every step commits, or if anything fails, the whole thing rolls back automatically. All-or-nothing, for free.

> **Term — Transaction:** a group of operations treated as a single unit — they all succeed together or all fail together.
> **Term — ACID / Atomicity:** the database guarantee that a transaction is all-or-nothing; a half-finished transaction never happens.

Now split the order across services. Placing a QuickBite order means:
1. Order Service creates the order
2. **Payment** Service charges the customer
3. **Restaurant** Service confirms the restaurant accepts it
4. **Delivery** Service assigns a rider

These are **four separate databases**. There is no magic "BEGIN TRANSACTION" that spans all four. So what happens when steps 1–2 succeed (customer is charged!) but step 4 fails (no riders available)? Without a plan, you've charged someone for food they'll never get. That's the nightmare microservices introduce, and the **Saga** is the answer.

> **Term — Saga:** a way to manage a transaction that spans multiple services, by breaking it into a sequence of *local* transactions (one per service). Each step has a matching **compensating transaction** — an "undo" — that runs if a later step fails. There's no global rollback, so you build the rollback yourself, step by step.

> **Term — Compensating transaction:** the explicit undo for a step. The compensation for "charge the customer" is "refund the customer." The compensation for "assign a rider" is "release the rider."

### Real-world analogy ✈️

Booking a vacation that needs a **flight + hotel + rental car**, each from a *different company* with no shared "cancel everything" button.

You book the flight ✅, book the hotel ✅, then try to book the car — sold out ❌.

There's no master rollback. To get back to a clean state you must **explicitly cancel the hotel, then cancel the flight** yourself. Each cancellation is a *compensating transaction*. The whole plan — the forward bookings **plus** the undo steps for when things go wrong — is the **saga**.

### Two flavours of saga

**Choreography** — no boss. Each service listens for events and reacts.
> Payment Service hears `OrderPlaced` → charges → emits `PaymentAuthorized`. Restaurant Service hears *that* → confirms → emits `RestaurantAccepted`. And so on. Like a **potluck dinner**: no organizer; everyone watches what's been brought and fills the gaps. Simple for short flows, but hard to follow when there are many steps ("who reacts to what?").

**Orchestration** — a central coordinator (the orchestrator) explicitly tells each service what to do, in order, and triggers compensations on failure.
> Like a **wedding planner**: one person holds the master plan, calls the florist, then the caterer, then the band, and if the band cancels, *they* phone everyone to undo. Easier to understand, monitor, and debug for complex flows; the orchestrator is one more thing to build.

### Code — an orchestration saga (TypeScript / NestJS-style)

The key idea: track completed steps, and on any failure, run their compensations in reverse.

```typescript
async function placeOrderSaga(order: Order) {
  const completed: string[] = [];

  // Each step is a LOCAL transaction in its own service
  const compensations: Record<string, () => Promise<void>> = {
    payment:    () => this.paymentService.refund(order),
    restaurant: () => this.restaurantService.cancel(order),
    delivery:   () => this.deliveryService.releaseRider(order),
  };

  try {
    await this.paymentService.charge(order);        completed.push('payment');
    await this.restaurantService.confirm(order);    completed.push('restaurant');
    await this.deliveryService.assignRider(order);  completed.push('delivery');

    await this.orderService.markConfirmed(order);   // 🎉 all good
  } catch (err) {
    // A later step failed → undo everything we already did, in REVERSE
    for (const step of completed.reverse()) {
      await compensations[step]();
    }
    await this.orderService.markCancelled(order, err.message);
  }
}
```

A choreography version instead has each service react to events:

```typescript
// Payment Service — reacts to an event instead of being called directly
@EventPattern('order.placed')
async onOrderPlaced(order: Order) {
  try {
    await this.charge(order);
    this.broker.emit('payment.authorized', order);   // next service listens
  } catch {
    this.broker.emit('payment.failed', order);        // triggers compensation elsewhere
  }
}
```

> **One practical gotcha — idempotency.** Message brokers can deliver the same event twice. So "charge the customer" must be **idempotent**: running it twice must not charge twice. You usually achieve this with a unique key (e.g. an `orderId`) the service checks before acting.
> **Term — Idempotent:** an operation that has the same effect whether it runs once or many times.

### QuickBite example 🛵

A customer orders dinner. Payment is charged ✅, the restaurant accepts ✅, but at the rider step **no riders are free** ❌. The saga fires compensations in reverse: **release the restaurant confirmation → refund the payment → mark the order cancelled.** The customer instantly sees *"Sorry, no riders available right now — you've been fully refunded,"* instead of being charged for food that never comes. State stays consistent across all four services, with no global transaction.

### ✅ When to use / ❌ when not to
- **Use it** when a single business action genuinely spans multiple services that each own their own data and you need consistency (orders, bookings, money movement).
- **Avoid it** when the steps all live in one service/database — just use a normal database transaction. Don't build a saga for something a single `BEGIN…COMMIT` already handles.

> **🔑 Key Takeaway:** A Saga keeps a multi-service operation consistent without a global transaction by chaining local transactions, each paired with an undo (compensating transaction) that runs in reverse if a later step fails.

---

## 2. CQRS — Separating Reads from Writes

### What the letters mean

> **Term — CQRS (Command Query Responsibility Segregation):** an architecture that uses *different models* for changing data (commands/writes) and for reading data (queries/reads) — often even different databases — so each can be optimized independently.

> **Term — Command:** a request to *change* state — `PlaceOrder`, `CancelOrder`, `UpdateDeliveryStatus`. It's an instruction.
> **Term — Query:** a request to *read* state — "show this user's order history." It never changes anything.

### The problem it solves

Reading and writing have opposite needs:
- **Writes** need careful validation, business rules, and clean, **normalized** data (no duplication, one source of truth).
- **Reads** need to be *blazing fast* and are often **denormalized** — data pre-joined and duplicated so a screen loads with one lookup.

In QuickBite, writing an order is simple and per-order. But the *read* side is brutal: the "Track your order" screen is refreshed by **millions** of users constantly, and the "Order history" screen needs each order stitched together with the restaurant's name, the item details, the price breakdown, and the live delivery status — data owned by *different services*. Forcing both through one normalized schema makes those reads slow and expensive, and worse, all those "where's my food?" refreshes hammer the same database that's trying to safely process payments.

CQRS splits them:
- **Write side (command model):** validates and writes to the source-of-truth database (normalized PostgreSQL).
- **Read side (query model):** a *separate, denormalized* store built for exactly the queries the UI needs (a precomputed view, a **materialized view**, Elasticsearch, a cache, etc.).
- The two are kept in sync — usually by the write side **emitting events** that update the read side.

> **Term — Normalized vs Denormalized:** normalized data is stored once with no duplication (great for correct writes); denormalized data is pre-combined and duplicated (great for fast reads).
> **Term — Read model / Write model:** the two separate representations of your data — one tuned for querying, one tuned for changing.

### Real-world analogy 👨‍🍳

A restaurant has a **kitchen** and a **menu/display counter**.

- The **kitchen** (write side) is where food is actually made — messy, rule-bound, the real source of truth. You don't let customers wander in.
- The **menu board and glass display** (read side) is a clean, customer-facing presentation, arranged so people can browse and choose in seconds.

You maintain the display *separately* from the kitchen. When the kitchen changes something ("paneer's sold out"), you update the display. Nobody would force every browsing customer to walk into the kitchen and inspect the pots — that's what serving reads from the write database directly feels like.

### The honest tradeoff: eventual consistency

Because the read model is updated *after* the write (via an event), it can lag by milliseconds to seconds. This is called **eventual consistency** — the read side will catch up, just not instantly.

> **Term — Eventual consistency:** different copies of data become consistent *after a short delay*, rather than the instant a change is made. Fine for "order history"; think carefully before using it where users expect to see their own change immediately.

### Code — command vs query handlers (NestJS has a built-in `@nestjs/cqrs`)

```typescript
// ---- COMMAND side: changes state, enforces rules, writes the source of truth ----
class PlaceOrderCommand {
  constructor(public readonly dto: PlaceOrderDto) {}
}

@CommandHandler(PlaceOrderCommand)
class PlaceOrderHandler {
  async execute({ dto }: PlaceOrderCommand) {
    const order = await this.writeRepo.save(dto);          // normalized write DB
    this.eventBus.publish(new OrderPlacedEvent(order));    // tell the read side
    return order.id;
  }
}

// ---- QUERY side: reads from a fast, denormalized store. No cross-service joins ----
@QueryHandler(GetOrderHistoryQuery)
class GetOrderHistoryHandler {
  async execute({ userId }: GetOrderHistoryQuery) {
    // Single fast lookup — restaurant name, items, status already baked in
    return this.readDb.find({ userId });
  }
}

// A projection keeps the read model in sync when things change
@EventsHandler(OrderPlacedEvent)
class OrderHistoryProjection {
  async handle(e: OrderPlacedEvent) {
    await this.readDb.insert({
      orderId: e.order.id,
      userId: e.order.userId,
      restaurantName: e.order.restaurantName,   // denormalized on purpose
      items: e.order.items,
      status: 'placed',
    });
  }
}
```

### QuickBite example 🛵

Commands like `PlaceOrder` and `UpdateDeliveryStatus` flow through the write model into the Order Service's PostgreSQL. Meanwhile the **live order-tracking screen** and **order history** are served from a separate denormalized read store (say Elasticsearch or a cached view) that already contains the restaurant name, items, and status — so each "where's my food?" tap is one instant read that never touches the transactional database. The write side absorbs careful order processing; the read side absorbs massive read traffic. Each scales on its own.

### ✅ When to use / ❌ when not to
- **Use it** when reads and writes have very different scale or shape — read-heavy dashboards, search, feeds, analytics over data that's expensive to assemble live.
- **Avoid it** for simple CRUD where reads and writes look the same. Maintaining two models and an event pipeline is real overhead; a single repository is simpler and correct for most modules.

> **🔑 Key Takeaway:** CQRS splits the write path (commands, validation, source of truth) from the read path (fast, denormalized queries) so each can be optimized and scaled independently — at the cost of the read side being eventually consistent.

---

## 3. Event Sourcing — Storing What Happened, Not Just What Is

### The big idea

The normal way to store data is **state-oriented**: one row per order, and you `UPDATE` it as things change. You only ever keep the *latest* state; the history of how it got there is thrown away.

**Event Sourcing** flips this. You never store current state directly. Instead you store the **full, ordered, immutable sequence of events** that happened to the thing. Current state is *derived* by replaying those events.

> **Term — Event Sourcing:** persisting an entity as the complete history of events that changed it (append-only, never updated or deleted), and computing its current state by replaying those events.
> **Term — Event store:** the append-only database that holds the event streams (the source of truth).
> **Term — Projection:** a read-friendly view built by replaying events (this is how Event Sourcing naturally feeds CQRS's read model).
> **Term — Rehydrate / Replay:** rebuilding an entity's current state by re-running its events from the beginning.

### Real-world analogy 🏦

A **bank account.**

- The *state-oriented* version just stores `balance = ₹5,000`. If you dispute it, the bank has no idea *how* it reached that number.
- The *event-sourced* version stores every **transaction**: `deposit ₹2,000`, `withdraw ₹500`, `deposit ₹3,500`… The balance is simply the sum of all transactions. Want last Tuesday's balance? Replay the transactions up to Tuesday. The **ledger of transactions is the truth; the balance is just a derived view.** Banks genuinely work this way — and for the same reasons you might: audit, dispute resolution, and trust.

A developer's analogy: **Git.** Git doesn't store "the current file"; it stores the sequence of commits (changes). You can check out any past state, see exactly who changed what and when, and rebuild history. Event Sourcing is *Git for your business data.*

### Why it's powerful

- **Perfect audit trail** — every change is recorded forever. Gold for payments, refunds, and disputes.
- **Time travel & debugging** — reconstruct the exact state at any past moment ("what did this order look like at 8:42 p.m.?").
- **Build new views from old data** — invent a new analytics dashboard next year and replay *historical* events into it; the data was captured all along.
- **Natural fit with events** — it pairs perfectly with event-driven microservices, sagas, and CQRS.

### Code — append events; rebuild state by folding them

```typescript
// You NEVER do: UPDATE orders SET status = 'delivered' WHERE id = 8821
// Instead you APPEND immutable facts to the order's event stream:
await eventStore.append('order-8821', [
  { type: 'OrderPlaced',       data: { items, total: 480 }, at: '20:31' },
  { type: 'PaymentAuthorized', data: { amount: 480 },       at: '20:31' },
  { type: 'RestaurantAccepted',data: {},                    at: '20:33' },
  { type: 'RiderAssigned',     data: { riderId: 'R-12' },   at: '20:41' },
  { type: 'Delivered',         data: {},                    at: '21:05' },
]);

// Current state is REBUILT by replaying (folding) the events:
function rebuildOrder(events: OrderEvent[]) {
  return events.reduce((order, e) => {
    switch (e.type) {
      case 'OrderPlaced':        return { ...order, status: 'placed', ...e.data };
      case 'PaymentAuthorized':  return { ...order, status: 'paid' };
      case 'RestaurantAccepted': return { ...order, status: 'confirmed' };
      case 'RiderAssigned':      return { ...order, status: 'assigned', riderId: e.data.riderId };
      case 'Delivered':          return { ...order, status: 'delivered' };
      default:                   return order;
    }
  }, {} as Order);
}
```

> **Performance note — snapshots.** Replaying thousands of events every read would be slow, so systems periodically save a **snapshot** (the computed state at event #500), then only replay events *after* the snapshot. Most event-store tools handle this for you.

### The honest costs
- **More complex** than CRUD — you maintain projections to query current state.
- **Schema evolution is hard** — events are immutable *forever*, so you must keep old event versions readable for all time.
- **Eventual consistency** again, between events and their projections.
- It's a **specialist tool**, not a default.

### QuickBite example 🛵

QuickBite stores each order as an event stream: `OrderPlaced → PaymentAuthorized → RestaurantAccepted → FoodBeingPrepared → RiderAssigned → PickedUp → Delivered`.

- A customer claims *"I was charged but never got my food."* Support replays the stream and sees *exactly* what happened and when — no guesswork, full proof.
- The ops team wants a new metric: *average minutes from `OrderPlaced` to `PickedUp`.* They replay last year's events into a fresh projection — the data was there all along, no new tracking needed.
- Fraud detection, SLA monitoring, and refund eligibility all read cleanly from the immutable history.

### ✅ When to use / ❌ when not to
- **Use it** where history, audit, and "what was true at time T" genuinely matter — payments, ledgers, order/booking lifecycles, anything regulated or disputable.
- **Avoid it** for simple data where you only ever care about the latest value (a user's profile settings). The complexity isn't worth it; a plain table is right.

> **🔑 Key Takeaway:** Event Sourcing keeps the full immutable history of events as the source of truth and derives current state by replaying them — buying you a perfect audit trail and time travel, at the price of real added complexity.

---

## 4. The API Gateway — One Front Door to Many Services

### The problem

You've now got 6+ services. Should the QuickBite mobile app know the network address of every one, authenticate separately with each, handle each service's quirks, and make five round-trips just to render the home screen? Absolutely not. That's fragile, slow, leaks your internal architecture to clients, and forces *every* service to re-implement auth, logging, and rate limiting.

> **Term — API Gateway:** a single entry point that sits in front of all your microservices. Clients talk only to it; it routes each request to the right service and handles shared concerns (auth, rate limiting, aggregation) in one place.
> **Term — Cross-cutting concerns:** things every service needs but shouldn't each reinvent — authentication, logging, rate limiting, TLS. The gateway centralizes them.
> **Term — Reverse proxy:** a server that receives client requests and forwards them to backend services (the gateway is, at its core, a smart reverse proxy).

### Real-world analogy 🏨

A hotel **front desk / concierge.**

Guests don't barge into the kitchen, the laundry, or maintenance directly. They go to the **front desk**, which checks their room key (authentication), figures out which department should handle the request (routing), and shields them entirely from the hotel's internal org chart. The hotel can reorganize departments tomorrow and guests never notice — they still just call the front desk.

For the *aggregation* trick, think of a **waiter**: you don't talk to the chef, the bartender, and the cashier separately. You tell the waiter once; they coordinate with the kitchen, the bar, and the till, and bring everything back to your table in one trip.

### What a gateway does for you
- **Routing** — `/orders → Order Service`, `/restaurants → Restaurant Service`.
- **Authentication / authorization** — verify the user *once*, at the door.
- **Rate limiting** — stop a buggy or malicious client from flooding the system.
- **Request aggregation** — turn one client call into several backend calls and combine the results.
- **Plumbing** — TLS termination, logging, caching, request/response shaping.

> **Term — Rate limiting:** capping how many requests a client may make in a time window, to protect the system.
> **Term — Request aggregation:** the gateway calling several services for one client request and merging the responses into one.
> **Term — BFF (Backend for Frontend):** a gateway tailored to a specific client — e.g. one gateway shaped for the mobile app, another for the web app — so each gets exactly the data shape it needs.

### Code — a thin gateway in NestJS that routes and aggregates

```typescript
@Controller()
class GatewayController {
  // ONE mobile call → fan out to several services → combine into one response
  @UseGuards(AuthGuard)            // auth handled once, here at the front door
  @Get('home')
  async home(@Req() req) {
    const userId = req.user.id;

    const [restaurants, offers, activeOrder] = await Promise.all([
      this.http.get('http://restaurant-svc/nearby'),
      this.http.get('http://offer-svc/active'),
      this.http.get(`http://order-svc/active/${userId}`),
    ]);

    return { restaurants, offers, activeOrder };   // single combined payload
  }

  // Simple pass-through routing for everything else
  @All('orders/*')
  proxyOrders(@Req() req) {
    return this.http.forward('http://order-svc', req);
  }
}
```

In practice many teams use a ready-made gateway (**NGINX**, **Kong**, **AWS API Gateway**, **Traefik**) configured declaratively, rather than hand-writing one — but the NestJS version above shows what it's *doing* under the hood.

### QuickBite example 🛵

The QuickBite app only ever talks to `api.quickbite.com` — the gateway. Open the app and the gateway authenticates you once, then **aggregates** the home screen in a single response: nearby restaurants (Restaurant Service) + active coupons (Offer Service) + your in-progress order (Order Service). `/orders/place` is routed to the Order Service; `/payments` to the Payment Service — the app has no idea these are separate systems. Rate limiting at the gateway shields everything behind it. And when QuickBite later splits the Restaurant Service into two, **the mobile app doesn't change one line**, because the gateway hides the internal layout.

### ✅ When to use / ❌ when not to
- **Use it** the moment you have more than a couple of services that external clients call — it's almost mandatory in microservices.
- **Avoid over-stuffing it** with business logic. A gateway routes, authenticates, and aggregates; it must *not* become a new mini-monolith holding domain rules. Keep it thin.

> **🔑 Key Takeaway:** An API Gateway is the single front door to your microservices — routing, authenticating, rate-limiting, and aggregating in one place — so clients stay simple and your internal architecture stays hidden and free to change.

---

## 5. All Four Together — One QuickBite Order, End to End

Patterns are easier to remember when you see them cooperate. Here's a single order flowing through all four.

1. **API Gateway 🏨** — The mobile app opens; the gateway authenticates the user once and *aggregates* the home screen. The user taps "Place order," and the gateway routes the request to the Order Service.

2. **CQRS — command side 👨‍🍳** — The request becomes a `PlaceOrder` **command**. The write model validates it (valid items? restaurant open? coupon legit?).

3. **Event Sourcing 🏦** — Rather than just saving a row, the Order Service **appends** an `OrderPlaced` event to the order's immutable stream — the source of truth.

4. **Saga ✈️** — `OrderPlaced` kicks off the order **saga**: charge Payment → confirm Restaurant → assign a rider in Delivery. Each step is a local transaction that emits its own event (`PaymentAuthorized`, `RestaurantAccepted`, `RiderAssigned`), each appended to the stream.

5. **CQRS — read side, fed by Event Sourcing 📋** — Those events update denormalized **projections**: the "Track your order" screen, order history, and the ops dashboard — so reads are instant and never touch the write database.

6. **Failure path 🔁** — If "assign a rider" fails, the saga runs **compensations** in reverse (release restaurant → refund payment), appends an `OrderCancelled` event, the projections update, and the customer sees an instant "refunded" message.

7. **API Gateway again 🏨** — The customer opens "Track order"; the gateway routes to the fast read model and returns the live status in one hop.

### The whole picture

```
                         ┌──────────────────────────────┐
   Mobile App  ────────▶ │        API GATEWAY           │  (auth, routing, aggregation)
                         └───────────────┬──────────────┘
                                         │ PlaceOrder (command)
                                         ▼
                            ┌─────────────────────────┐
                            │   ORDER SERVICE (write)  │  CQRS write side
                            │  validate → append event │  ──► EVENT STORE (source of truth)
                            └────────────┬─────────────┘        │ OrderPlaced
                                         │ emits event          │
                                         ▼                      ▼
        ┌──────── SAGA (orchestrated) ────────┐      ┌────────────────────────┐
        │  Payment ▶ Restaurant ▶ Delivery    │      │  PROJECTIONS (read DB) │ CQRS read side
        │  each step = local txn + undo on    │ ───▶ │  track-order, history, │
        │  failure (compensating transaction) │      │  analytics  (fast reads)│
        └─────────────────────────────────────┘      └────────────────────────┘
                                                                 ▲
   Mobile App  ───── "Track my order" ──────▶ API GATEWAY ──────┘  (one fast read)
```

> **🔑 Key Takeaway:** In a mature microservices order flow, the API Gateway is the front door, commands and events (CQRS + Event Sourcing) capture every change as the source of truth, and a Saga safely coordinates the multi-service work with built-in undo — each pattern solving one specific pain the others don't.

---

## 6. Your 30-Day Learning Roadmap

These are *architectural* patterns, so the plan is **read a little, then build a tiny event-driven QuickBite to feel it.** ~1 hour on weekdays, more on weekends. Use your own NestJS skills — `@nestjs/microservices` and `@nestjs/cqrs` exist precisely for this.

### Week 1 — Microservices + API Gateway 🏨
*Goal: run two services behind one gateway.*

- **Day 1:** Read what microservices actually are and the trade-offs vs a monolith. → *Martin Fowler, "Microservices":* https://martinfowler.com/articles/microservices.html
- **Day 2–3:** Browse the canonical pattern catalogue (you'll return to this all month). → *microservices.io patterns:* https://microservices.io/patterns/
- **Day 4:** Build two tiny NestJS services (e.g. `order-svc`, `restaurant-svc`) that talk over HTTP. → *NestJS microservices docs:* https://docs.nestjs.com/microservices/basics
- **Day 5:** Put a thin **API Gateway** in front that routes to both and aggregates one combined endpoint. → *API Gateway pattern:* https://microservices.io/patterns/apigateway.html
- **Weekend:** Add auth + rate limiting at the gateway only. Try a ready-made gateway for comparison. → *Kong:* https://docs.konghq.com/ · *NGINX as gateway:* https://docs.nginx.com/

### Week 2 — Events + the Saga pattern ✈️
*Goal: a multi-service order that stays consistent, with working compensations.*

- **Day 6–7:** Learn event-driven messaging. Stand up a broker locally (RabbitMQ is the gentler start; Kafka is the industry heavyweight). → *RabbitMQ tutorials:* https://www.rabbitmq.com/tutorials · *Kafka intro:* https://kafka.apache.org/intro
- **Day 8:** Free, hands-on event-streaming courses. → *Confluent Developer:* https://developer.confluent.io/
- **Day 9–10:** Read the Saga pattern, then implement an **orchestration** saga for a QuickBite order (Payment → Restaurant → Delivery) with compensations. → *Saga pattern:* https://microservices.io/patterns/data/saga.html
- **Weekend:** Re-implement it as a **choreography** saga (services react to events). Make a step fail on purpose and watch the compensations run. Add **idempotency** keys so a re-delivered event doesn't double-charge.

### Week 3 — CQRS + Event Sourcing 🏦
*Goal: separate read/write models, then store an order as events.*

- **Day 11–12:** Read CQRS from the source. Then implement it with NestJS's CQRS module — commands write, queries read a separate model. → *Martin Fowler, CQRS:* https://martinfowler.com/bliki/CQRS.html · *NestJS CQRS:* https://docs.nestjs.com/recipes/cqrs
- **Day 13:** Add a **projection**: an event updates a denormalized read model that powers a fast "order history" query. Feel the **eventual consistency** lag.
- **Day 14–15:** Read Event Sourcing, then store an order as an append-only event stream and rebuild its state by replaying. → *Martin Fowler, Event Sourcing:* https://martinfowler.com/eaaDev/EventSourcing.html · *Pattern page:* https://microservices.io/patterns/data/event-sourcing.html
- **Weekend:** Try a real event store and add **snapshots** so replays stay fast. → *EventStoreDB docs:* https://developers.eventstore.com/

### Week 4 — Capstone: build mini-QuickBite with all four 🚀
*Goal: one order flow that uses Gateway + Saga + CQRS + Event Sourcing together.*

- **Day 16–22 — Capstone.** Build a stripped-down QuickBite:
  1. Services: `order`, `payment`, `restaurant`, `delivery` (NestJS).
  2. An **API Gateway** as the only entry point (routing + one aggregated endpoint + auth).
  3. **Event Sourcing** in the Order Service — orders stored as event streams.
  4. A **Saga** coordinating payment → restaurant → delivery, with compensations.
  5. **CQRS** — a denormalized read model (projection) powering "track order" + "history."
  6. Deliberately fail the rider step and prove the order is cleanly refunded and cancelled.
  7. A short README diagramming how the four patterns interact (reuse the diagram above).
- **Day 23–30 — Go deeper / harden:** add a dead-letter queue for failed events, retries with backoff, basic observability (trace one order across services), and write up *which patterns you'd actually keep* for a real product and which were overkill for this size. That reflection is the most valuable output.

### Keep-going resources
- **The microservices pattern catalogue (free, canonical):** https://microservices.io/patterns/
- **Backend developer roadmap (visual):** https://roadmap.sh/backend
- **Software architecture roadmap:** https://roadmap.sh/software-design-architecture
- **The gold-standard book (not free, but *the* reference):** *Designing Data-Intensive Applications* — Martin Kleppmann. Worth it once these basics click.

> **🔑 Final Takeaway:** You learn these patterns by building one small event-driven system that breaks on purpose and heals itself — and by being disciplined enough to know which patterns a real product actually needs, rather than adopting all four because they're fashionable.

---

*Start with the monolith. Split it only when the pain is real. Then reach for exactly the pattern that pain calls for — no more.*
