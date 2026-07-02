import React, { useState, useEffect, useRef } from 'react';
import { 
  ShoppingBag, 
  CreditCard, 
  Utensils, 
  Truck, 
  Clock, 
  FileText, 
  AlertTriangle, 
  CheckCircle, 
  XCircle, 
  RefreshCw,
  Compass,
  ArrowRight,
  Database,
  Eye
} from 'lucide-react';

interface Restaurant {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
}

interface Offer {
  code: string;
  description: string;
  discountPercentage: number;
}

interface OrderHistoryItem {
  orderId: string;
  customerId: string;
  restaurantId: string;
  totalAmount: number;
  status: string;
  riderName: string | null;
  items: Array<{ name: string; quantity: number }>;
  createdAt: string;
  updatedAt: string;
}

interface EventLog {
  id?: number;
  orderId: string;
  type: string;
  payload: any;
  timestamp: string;
}

export default function App() {
  // App state
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [orders, setOrders] = useState<OrderHistoryItem[]>([]);
  const [events, setEvents] = useState<EventLog[]>([]);
  
  // Placement state
  const [selectedRestaurant, setSelectedRestaurant] = useState<string>('R1');
  const [forcePaymentFail, setForcePaymentFail] = useState(false);
  const [forceDeliveryFail, setForceDeliveryFail] = useState(false);
  const [isPlacing, setIsPlacing] = useState(false);

  // Active tracking saga state
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [activeSagaState, setActiveSagaState] = useState<{
    order: 'idle' | 'pending' | 'success' | 'error';
    payment: 'idle' | 'pending' | 'success' | 'error' | 'compensating';
    restaurant: 'idle' | 'pending' | 'success' | 'error' | 'compensating';
    delivery: 'idle' | 'pending' | 'success' | 'error' | 'compensating';
  }>({
    order: 'idle',
    payment: 'idle',
    restaurant: 'idle',
    delivery: 'idle',
  });

  // Time-travel inspector state
  const [inspectedOrderId, setInspectedOrderId] = useState<string | null>(null);
  const [inspectedEvents, setInspectedEvents] = useState<EventLog[]>([]);
  const [rehydratedState, setRehydratedState] = useState<any>(null);

  const eventSourceRef = useRef<EventSource | null>(null);

  // Load home data (API Gateway Request Aggregation)
  const fetchHomeData = async () => {
    try {
      const res = await fetch('http://localhost:3000/api/home');
      if (res.ok) {
        const data = await res.json();
        setRestaurants(data.restaurants || []);
        setOffers(data.offers || []);
        setOrders(data.recentOrders || []);
      }
    } catch (err) {
      console.error('Error fetching aggregated gateway data:', err);
    }
  };

  // Load system events
  const fetchEvents = async () => {
    try {
      const res = await fetch('http://localhost:3000/api/orders/events');
      if (res.ok) {
        const data = await res.json();
        setEvents(data);
      }
    } catch (err) {
      console.error('Error fetching system events:', err);
    }
  };

  // Set up Server-Sent Events (SSE) subscription for real-time updates
  useEffect(() => {
    fetchHomeData();
    fetchEvents();

    const connectSse = () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }

      console.log('Connecting to API Gateway SSE stream...');
      const es = new EventSource('http://localhost:3000/api/orders/sse');
      eventSourceRef.current = es;

      es.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          const data = parsed.data;
          console.log('SSE Event Received:', data);

          // Add to system event log locally
          setEvents((prev) => [data, ...prev]);

          // Refresh the aggregated order list (CQRS Read Model sync)
          fetchHomeData();

          // If this event belongs to the order we are currently watching, update the Saga UI
          if (activeOrderId && data.orderId === activeOrderId) {
            updateSagaVisuals(data.type, data.payload);
          }
        } catch (err) {
          console.error('Error parsing SSE event:', err);
        }
      };

      es.onerror = (err) => {
        console.error('SSE Error, reconnecting in 5s...', err);
        es.close();
        setTimeout(connectSse, 5000);
      };
    };

    connectSse();

    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, [activeOrderId]);

  // Update Saga Visual Pipeline states dynamically based on incoming events
  const updateSagaVisuals = (eventType: string, payload: any) => {
    setActiveSagaState((prev) => {
      const next = { ...prev };
      
      switch (eventType) {
        case 'OrderPlaced':
          next.order = 'success';
          next.payment = 'pending';
          break;
        case 'PaymentAuthorized':
          next.payment = 'success';
          next.restaurant = 'pending';
          break;
        case 'PaymentFailed':
          next.payment = 'error';
          break;
        case 'RestaurantAccepted':
          next.restaurant = 'success';
          next.delivery = 'pending';
          break;
        case 'RestaurantRejected':
          next.restaurant = 'error';
          next.payment = 'compensating';
          break;
        case 'RiderAssigned':
          next.delivery = 'success';
          break;
        case 'RiderAssignmentFailed':
          next.delivery = 'error';
          next.restaurant = 'compensating';
          break;
        case 'RestaurantCancelled':
          next.restaurant = 'compensating'; // animated transition
          next.payment = 'compensating';
          break;
        case 'PaymentRefunded':
          next.payment = 'compensating';
          break;
        case 'OrderCompleted':
          next.order = 'success';
          next.payment = 'success';
          next.restaurant = 'success';
          next.delivery = 'success';
          break;
        case 'OrderCancelled':
          next.order = 'error';
          if (next.payment === 'compensating') next.payment = 'error';
          if (next.restaurant === 'compensating') next.restaurant = 'error';
          if (next.delivery === 'compensating') next.delivery = 'error';
          break;
      }
      return next;
    });
  };

  // Place Order Action
  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPlacing(true);

    // Dynamic Failure Mock Configuration based on selections
    const isClosed = selectedRestaurant === 'closed-restaurant';
    const isNoRiders = selectedRestaurant === 'no-riders';

    // Simulate order payload
    const orderPayload = {
      customerId: 'CUST-8831',
      restaurantId: selectedRestaurant,
      items: [
        { name: 'Paneer Makhani Butter Biryani', quantity: 1 },
        { name: 'Garlic Naan', quantity: 2 },
        { name: 'Fresh Mint Lime Fizz', quantity: 1 },
      ],
      // If payment fail option checked: amount = 400 triggers simulated card decline
      totalAmount: forcePaymentFail ? 400 : 480,
      forcePaymentFail,
      forceDeliveryFail: forceDeliveryFail || isNoRiders,
    };

    // Reset tracking saga state
    setActiveSagaState({
      order: 'pending',
      payment: 'idle',
      restaurant: 'idle',
      delivery: 'idle',
    });

    try {
      const res = await fetch('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer learning-jwt-token-xyz', // simulated auth header verified at gateway
        },
        body: JSON.stringify(orderPayload),
      });

      if (res.ok) {
        const data = await res.json();
        setActiveOrderId(data.orderId);
        setInspectedOrderId(data.orderId);
        console.log('Placed order successfully, tracking Order ID:', data.orderId);
      } else {
        alert('Gateway blocked request (e.g. Unauthorized)');
      }
    } catch (err) {
      console.error('Failed placing order:', err);
    } finally {
      setIsPlacing(false);
    }
  };

  // Inspect specific order (Event Sourcing timeline & State rehydration)
  const inspectOrder = async (orderId: string) => {
    setInspectedOrderId(orderId);
    try {
      // 1. Fetch raw event stream for this order (Event Store Audit)
      const eventsRes = await fetch(`http://localhost:3000/api/orders/${orderId}/events`);
      if (eventsRes.ok) {
        const eventsData = await eventsRes.json();
        setInspectedEvents(eventsData);
      }

      // 2. Fetch rehydrated aggregate state (Event Sourcing replayed view)
      const stateRes = await fetch(`http://localhost:3000/api/orders/${orderId}/state`);
      if (stateRes.ok) {
        const stateData = await stateRes.json();
        setRehydratedState(stateData);
      }
    } catch (err) {
      console.error('Error inspecting order:', err);
    }
  };

  // Helper colors for Saga steps
  const getStepClass = (state: 'idle' | 'pending' | 'success' | 'error' | 'compensating') => {
    switch (state) {
      case 'idle': return 'bg-slate-900 border-slate-700 text-slate-500';
      case 'pending': return 'bg-amber-950 border-amber-500 text-amber-300 status-glow-pending';
      case 'success': return 'bg-emerald-950 border-emerald-500 text-emerald-300 status-glow-success';
      case 'compensating': return 'bg-orange-950 border-orange-500 text-orange-400 pulse-compensating';
      case 'error': return 'bg-red-950 border-red-500 text-red-300 status-glow-error';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      
      {/* Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', paddingBottom: '1rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '2.5rem', fontWeight: 700, background: 'linear-gradient(to right, #ff7e5f, #feb47b)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            Mini-QuickBite 🛵
          </h1>
          <p style={{ margin: '5px 0 0 0', color: '#9ca3af' }}>
            Interactive Saga, CQRS, & Event Sourcing Microservices Visualizer
          </p>
        </div>
        <button onClick={fetchHomeData} className="glass-panel" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', padding: '0.75rem 1rem', background: '#1e293b' }}>
          <RefreshCw size={16} /> Sync Data
        </button>
      </header>

      {/* Main Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
        
        {/* Left Column: Place Order & Saga Visualizer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          
          {/* Order Panel */}
          <div className="glass-panel">
            <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.7rem' }}><ShoppingBag /> Place Order</h2>
            <form onSubmit={handlePlaceOrder} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Select Restaurant</label>
                <select 
                  value={selectedRestaurant} 
                  onChange={(e) => setSelectedRestaurant(e.target.value)}
                  style={{ width: '100%', padding: '0.75rem', background: '#111827', border: '1px solid #374151', borderRadius: '8px', color: '#f3f4f6' }}
                >
                  {restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.cuisine}) - ⭐ {r.rating}
                    </option>
                  ))}
                </select>
              </div>

              {/* Simulation Flags */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', background: 'rgba(255, 255, 255, 0.02)', padding: '1rem', borderRadius: '8px', border: '1px dashed #374151' }}>
                <span style={{ fontWeight: 600, fontSize: '0.9rem', color: '#feb47b', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <AlertTriangle size={16} /> Saga Failure Overrides (Test Compensations)
                </span>
                
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input 
                    type="checkbox" 
                    checked={forcePaymentFail} 
                    onChange={(e) => {
                      setForcePaymentFail(e.target.checked);
                      if (e.target.checked) setForceDeliveryFail(false);
                    }} 
                  />
                  Force Payment Failure (Simulates Card Declined)
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input 
                    type="checkbox" 
                    checked={forceDeliveryFail} 
                    onChange={(e) => {
                      setForceDeliveryFail(e.target.checked);
                      if (e.target.checked) setForcePaymentFail(false);
                    }} 
                  />
                  Force Delivery Failure (Simulates No Riders Available)
                </label>
              </div>

              <button 
                type="submit" 
                disabled={isPlacing}
                style={{ 
                  padding: '1rem', 
                  borderRadius: '8px', 
                  border: 'none', 
                  background: 'linear-gradient(to right, #ff7e5f, #feb47b)', 
                  color: '#0d0f14', 
                  fontWeight: 700, 
                  cursor: isPlacing ? 'not-allowed' : 'pointer', 
                  transition: 'opacity 0.2s' 
                }}
              >
                {isPlacing ? 'Sending to API Gateway...' : 'Submit Order to Gateway (₹480)'}
              </button>
            </form>
          </div>

          {/* Saga Visualizer */}
          <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
              <Compass /> Saga Pipeline Visualizer
            </h2>
            {activeOrderId ? (
              <div style={{ padding: '0.5rem 0' }}>
                <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.9rem', color: '#9ca3af' }}>
                  Active Tracking Order ID: <strong style={{ color: '#feb47b' }}>{activeOrderId}</strong>
                </p>

                {/* Orchestration Pipeline nodes */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', position: 'relative' }}>
                  
                  {/* Step 1: Order */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <div className={`glass-panel ${getStepClass(activeSagaState.order)}`} style={{ flex: 1, padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem', borderWidth: '1px' }}>
                      <ShoppingBag size={20} />
                      <div>
                        <div style={{ fontWeight: 600 }}>1. Order Service (Orchestrator)</div>
                        <div style={{ fontSize: '0.8rem', opacity: 0.8 }}>Appends OrderPlaced Event</div>
                      </div>
                    </div>
                  </div>

                  {/* Step 2: Payment */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <div className={`glass-panel ${getStepClass(activeSagaState.payment)}`} style={{ flex: 1, padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem', borderWidth: '1px' }}>
                      <CreditCard size={20} />
                      <div>
                        <div style={{ fontWeight: 600 }}>2. Payment Service (charge/refund)</div>
                        <div style={{ fontSize: '0.8rem', opacity: 0.8 }}>
                          {activeSagaState.payment === 'compensating' ? 'SAGA COMPENSATION: Refunding Card' : 'Processes Transaction'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Step 3: Restaurant */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <div className={`glass-panel ${getStepClass(activeSagaState.restaurant)}`} style={{ flex: 1, padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem', borderWidth: '1px' }}>
                      <Utensils size={20} />
                      <div>
                        <div style={{ fontWeight: 600 }}>3. Restaurant Service (confirm/cancel)</div>
                        <div style={{ fontSize: '0.8rem', opacity: 0.8 }}>
                          {activeSagaState.restaurant === 'compensating' ? 'SAGA COMPENSATION: Cancelling Order' : 'Accepts Food Confirmation'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Step 4: Delivery */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <div className={`glass-panel ${getStepClass(activeSagaState.delivery)}`} style={{ flex: 1, padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem', borderWidth: '1px' }}>
                      <Truck size={20} />
                      <div>
                        <div style={{ fontWeight: 600 }}>4. Delivery Service (assign/release)</div>
                        <div style={{ fontSize: '0.8rem', opacity: 0.8 }}>Dispatches Delivery Partner</div>
                      </div>
                    </div>
                  </div>

                </div>
              </div>
            ) : (
              <div style={{ padding: '2rem', textAlign: 'center', color: '#4b5563', border: '1px dashed #374151', borderRadius: '12px' }}>
                Place an order to see the Saga Orchestrator execute RabbitMQ commands and compensating actions in real time!
              </div>
            )}
          </div>
        </div>

        {/* Right Column: CQRS Read Database & Live Event Store */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          
          {/* CQRS Read database history */}
          <div className="glass-panel" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
              <Clock /> CQRS Order History (Read Model)
            </h2>
            <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: '#9ca3af' }}>
              Served instantly from the denormalized database view table.
            </p>
            <div style={{ overflowY: 'auto', maxHeight: '220px', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {orders.map((o) => (
                <div 
                  key={o.orderId} 
                  onClick={() => inspectOrder(o.orderId)}
                  style={{ 
                    padding: '0.75rem 1rem', 
                    background: inspectedOrderId === o.orderId ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.03)', 
                    borderRadius: '8px', 
                    cursor: 'pointer', 
                    border: inspectedOrderId === o.orderId ? '1px solid #feb47b' : '1px solid transparent',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div>
                    <span style={{ fontWeight: 600, color: '#feb47b' }}>{o.orderId}</span>
                    <div style={{ fontSize: '0.8rem', opacity: 0.7 }}>
                      {o.items.map(i => `${i.name} (${i.quantity})`).join(', ')}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>₹{o.totalAmount}</span>
                    <span 
                      style={{ 
                        fontSize: '0.75rem', 
                        fontWeight: 700, 
                        padding: '0.2rem 0.5rem', 
                        borderRadius: '4px',
                        background: o.status === 'COMPLETED' ? 'rgba(16, 185, 129, 0.15)' : o.status === 'CANCELLED' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                        color: o.status === 'COMPLETED' ? '#10b981' : o.status === 'CANCELLED' ? '#ef4444' : '#f59e0b'
                      }}
                    >
                      {o.status}
                    </span>
                    <Eye size={16} style={{ opacity: 0.5 }} />
                  </div>
                </div>
              ))}
              {orders.length === 0 && (
                <div style={{ textAlign: 'center', padding: '1.5rem', color: '#6b7280' }}>No history records yet.</div>
              )}
            </div>
          </div>

          {/* System event log terminal */}
          <div className="glass-panel" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
              <Database /> Live Event Store Log (Write Model Facts)
            </h2>
            <p style={{ margin: '0 0 1rem 0', fontSize: '0.85rem', color: '#9ca3af' }}>
              Chronological append-only facts written directly to the source of truth database.
            </p>
            <div 
              style={{ 
                background: '#07090e', 
                border: '1px solid #1f2937', 
                borderRadius: '8px', 
                padding: '1rem', 
                fontFamily: 'monospace', 
                fontSize: '0.8rem', 
                overflowY: 'auto', 
                maxHeight: '220px', 
                display: 'flex', 
                flexDirection: 'column', 
                gap: '0.5rem' 
              }}
            >
              {events.map((ev, i) => (
                <div key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '0.25rem' }}>
                  <span style={{ color: '#6b7280' }}>[{new Date(ev.timestamp).toLocaleTimeString()}]</span>{' '}
                  <span style={{ color: '#feb47b', fontWeight: 600 }}>{ev.orderId}</span>{' '}
                  <span style={{ color: '#10b981' }}>{ev.type}</span>:
                  <pre style={{ margin: '2px 0 0 0', color: '#d1d5db', whiteSpace: 'pre-wrap', fontSize: '0.75rem' }}>
                    {JSON.stringify(ev.payload)}
                  </pre>
                </div>
              ))}
              {events.length === 0 && (
                <div style={{ color: '#4b5563', textAlign: 'center', padding: '1rem' }}>Listening for live events from RabbitMQ / Gateway...</div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Time Travel & Rehydration Inspector */}
      {inspectedOrderId && (
        <div className="glass-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.5rem' }}>
            <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.7rem', color: '#ff7e5f' }}>
              <FileText /> Time Travel & Event Rehydration Inspector
            </h2>
            <button 
              onClick={() => inspectOrder(inspectedOrderId)} 
              style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
            >
              <RefreshCw size={14} /> Refresh Inspector
            </button>
          </div>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
            
            {/* Aggregate Rehydration (Derived State) */}
            <div>
              <h3 style={{ marginTop: 0, fontSize: '1.1rem', color: '#feb47b' }}>Rehydrated Aggregate State</h3>
              <p style={{ fontSize: '0.8rem', color: '#9ca3af', marginBottom: '1rem' }}>
                Computed dynamically by replaying (folding) all matching events.
              </p>
              {rehydratedState ? (
                <div style={{ background: '#111827', border: '1px solid #374151', borderRadius: '8px', padding: '1rem' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                    <tbody>
                      <tr style={{ borderBottom: '1px solid #1f2937' }}><td style={{ padding: '0.5rem 0', color: '#9ca3af' }}>Order ID</td><td style={{ padding: '0.5rem 0', fontWeight: 600 }}>{rehydratedState.orderId}</td></tr>
                      <tr style={{ borderBottom: '1px solid #1f2937' }}><td style={{ padding: '0.5rem 0', color: '#9ca3af' }}>Customer ID</td><td style={{ padding: '0.5rem 0' }}>{rehydratedState.customerId}</td></tr>
                      <tr style={{ borderBottom: '1px solid #1f2937' }}><td style={{ padding: '0.5rem 0', color: '#9ca3af' }}>Restaurant ID</td><td style={{ padding: '0.5rem 0' }}>{rehydratedState.restaurantId}</td></tr>
                      <tr style={{ borderBottom: '1px solid #1f2937' }}><td style={{ padding: '0.5rem 0', color: '#9ca3af' }}>Calculated Balance</td><td style={{ padding: '0.5rem 0', fontWeight: 600 }}>₹{rehydratedState.totalAmount}</td></tr>
                      <tr style={{ borderBottom: '1px solid #1f2937' }}><td style={{ padding: '0.5rem 0', color: '#9ca3af' }}>Derived Status</td><td style={{ padding: '0.5rem 0' }}>
                        <span style={{ color: rehydratedState.status === 'COMPLETED' ? '#10b981' : rehydratedState.status === 'CANCELLED' ? '#ef4444' : '#f59e0b', fontWeight: 700 }}>
                          {rehydratedState.status}
                        </span>
                      </td></tr>
                      {rehydratedState.riderName && (
                        <tr style={{ borderBottom: '1px solid #1f2937' }}><td style={{ padding: '0.5rem 0', color: '#9ca3af' }}>Assigned Rider</td><td style={{ padding: '0.5rem 0' }}>{rehydratedState.riderName}</td></tr>
                      )}
                      <tr>
                        <td style={{ padding: '0.5rem 0', color: '#9ca3af', verticalAlign: 'top' }}>Event Audit Sequence</td>
                        <td style={{ padding: '0.5rem 0' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {rehydratedState.history?.map((h: string, idx: number) => (
                              <div key={idx} style={{ fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                                <span style={{ color: '#feb47b' }}>#{idx + 1}</span> {h}
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ color: '#4b5563' }}>Loading rehydrated state...</div>
              )}
            </div>

            {/* Event Timeline */}
            <div>
              <h3 style={{ marginTop: 0, fontSize: '1.1rem', color: '#feb47b' }}>Immutable Event Stream Timeline</h3>
              <p style={{ fontSize: '0.8rem', color: '#9ca3af', marginBottom: '1rem' }}>
                The raw chronological stream stored in the Event Store for <strong>{inspectedOrderId}</strong>.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', borderLeft: '2px solid #1f2937', paddingLeft: '1rem', marginLeft: '0.5rem' }}>
                {inspectedEvents.map((ev, idx) => (
                  <div key={idx} style={{ position: 'relative' }}>
                    <div style={{ position: 'absolute', left: '-1.4rem', top: '0.2rem', width: '8px', height: '8px', borderRadius: '50%', background: '#feb47b' }} />
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, display: 'flex', justifyContent: 'space-between' }}>
                      <span>{ev.type}</span>
                      <span style={{ fontSize: '0.75rem', fontWeight: 400, color: '#6b7280' }}>
                        {new Date(ev.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <pre style={{ margin: '4px 0 0 0', background: '#111827', padding: '0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontFamily: 'monospace', color: '#9ca3af' }}>
                      {JSON.stringify(ev.payload)}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
            
          </div>
        </div>
      )}

    </div>
  );
}
