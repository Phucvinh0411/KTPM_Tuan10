import React, { useState, useEffect, useRef } from 'react';
import { 
  Shield, 
  Activity, 
  RefreshCw, 
  AlertTriangle, 
  CheckCircle, 
  XCircle, 
  User, 
  ShoppingBag, 
  CreditCard, 
  Coins, 
  Plus, 
  Zap,
  Terminal as TerminalIcon,
  Wifi,
  WifiOff,
  Flame,
  ArrowRight
} from 'lucide-react';

// Hardcoded API endpoints matching local port setups
const USER_API = 'http://localhost:3001/api/users';
const FOOD_API = 'http://localhost:3002/api/foods';
const ORDER_API = 'http://localhost:3003/api/orders';
const PAYMENT_API = 'http://localhost:3004/api/payments';

export default function App() {
  // Application Data States
  const [users, setUsers] = useState([]);
  const [foods, setFoods] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  
  // Order Form State
  const [quantity, setQuantity] = useState(1);
  const [selectedFoodId, setSelectedFoodId] = useState(null);

  // Resilience & Health States
  const [healthData, setHealthData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);

  // Console Logs State
  const [consoleLogs, setConsoleLogs] = useState([
    { id: 1, time: new Date().toLocaleTimeString(), tag: 'SYSTEM', type: 'system', text: 'Resilience Dashboard initialized.' },
    { id: 2, time: new Date().toLocaleTimeString(), tag: 'SYSTEM', type: 'system', text: 'All microservice connections bound to localhost.' }
  ]);

  const consoleEndRef = useRef(null);

  // Add a log to the debug console
  const addLog = (tag, type, text) => {
    setConsoleLogs(prev => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        time: new Date().toLocaleTimeString(),
        tag,
        type,
        text
      }
    ]);
  };

  // Scroll to bottom of console logs
  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [consoleLogs]);

  // Fetch initial data
  const fetchData = async () => {
    try {
      // Fetch users
      const usersRes = await fetch(USER_API);
      const usersData = await usersRes.json();
      setUsers(usersData);
      if (usersData.length > 0 && !selectedUser) {
        setSelectedUser(usersData[0]);
      }

      // Fetch menu
      const foodsRes = await fetch(FOOD_API);
      const foodsData = await foodsRes.json();
      setFoods(foodsData);
      if (foodsData.length > 0 && !selectedFoodId) {
        setSelectedFoodId(foodsData[0].id);
      }

      // Fetch orders
      const ordersRes = await fetch(ORDER_API);
      const ordersData = await ordersRes.json();
      setOrders(ordersData);

      // Fetch payments
      const paymentsRes = await fetch(PAYMENT_API);
      const paymentsData = await paymentsRes.json();
      setPayments(paymentsData);
    } catch (err) {
      console.error("Error fetching system data:", err);
    }
  };

  // Fetch Order Service Health (for Circuit Breaker Telemetry)
  const fetchHealth = async () => {
    try {
      const res = await fetch(`${ORDER_API}/health`);
      if (res.ok) {
        const data = await res.json();
        setHealthData(data);
      }
    } catch (err) {
      // Order service might be starting up or down
      setHealthData(null);
    }
  };

  // Auto-refresh loops
  useEffect(() => {
    fetchData();
    fetchHealth();
    
    // Poll fast for health/circuit breaker stats, slower for list items
    const healthInterval = setInterval(fetchHealth, 1500);
    const dataInterval = setInterval(fetchData, 4000);

    return () => {
      clearInterval(healthInterval);
      clearInterval(dataInterval);
    };
  }, []);

  // Show a message overlay
  const showToast = (message, isError = false) => {
    setActionMessage({ text: message, isError });
    setTimeout(() => setActionMessage(null), 5000);
  };

  // Deposit funds to a user's wallet
  const handleDeposit = async (userId) => {
    try {
      const res = await fetch(`${USER_API}/${userId}/deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 100000 })
      });
      if (res.ok) {
        const data = await res.json();
        addLog('USER_SVC', 'success', `Deposited 100,000 VND to User #${userId}. New Balance: ${data.newBalance} VND`);
        showToast(`Deposited 100,000 VND to user!`);
        fetchData();
      }
    } catch (err) {
      addLog('USER_SVC', 'breaker', `Deposit failed: ${err.message}`);
    }
  };

  // Reset Wallet Balances & Clear payments
  const handleResetSystem = async () => {
    try {
      addLog('SYSTEM', 'system', 'Resetting database tables...');
      
      // Reset users
      await fetch(`${USER_API}/reset`, { method: 'POST' });
      // Reset payments
      await fetch(`${PAYMENT_API}/reset`, { method: 'POST' });
      // Reset simulations
      await fetch(`${ORDER_API}/simulate/reset`, { method: 'POST' });
      
      addLog('SYSTEM', 'success', 'All system data and simulations successfully reset!');
      showToast('System variables reset to defaults!');
      fetchData();
      fetchHealth();
    } catch (err) {
      addLog('SYSTEM', 'breaker', `Reset failed: ${err.message}`);
    }
  };

  // Toggle Outages
  const handleToggleOutage = async (serviceName) => {
    try {
      const res = await fetch(`${ORDER_API}/simulate/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ service: serviceName })
      });
      if (res.ok) {
        const data = await res.json();
        const active = serviceName === 'user' ? data.simulateUserFailure : data.simulateFoodFailure;
        addLog('SIMULATOR', active ? 'breaker' : 'success', 
          `Simulated outage for ${serviceName === 'user' ? 'User Service' : 'Food Service'} has been ${active ? 'ENABLED 🔴' : 'DISABLED 🟢'}`
        );
        fetchHealth();
      }
    } catch (err) {
      showToast('Order Service seems to be offline.', true);
      addLog('SIMULATOR', 'breaker', 'Unable to toggle simulation. Is Order Service running?');
    }
  };

  // Create an Order
  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!selectedUser || !selectedFoodId) {
      showToast('Please select a user and food item.', true);
      return;
    }

    setLoading(true);
    const userId = selectedUser.id;
    const foodId = parseInt(selectedFoodId);
    const qty = parseInt(quantity);

    addLog('ORDER_SVC', 'system', `Creating Order: User #${userId}, Food #${foodId}, Qty: ${qty}...`);
    
    // Proactively log retry expectations
    const isUserOut = healthData?.simulations?.userOutage;
    const isFoodOut = healthData?.simulations?.foodOutage;
    if (isUserOut || isFoodOut) {
      addLog('ORDER_SVC', 'retry', `Downstream service outage active. Expecting Cockatiel Retry attempts...`);
    }

    try {
      const res = await fetch(ORDER_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, foodId, quantity: qty })
      });

      const data = await res.json();

      if (res.ok) {
        addLog('ORDER_SVC', 'success', `Order #${data.id} created successfully! Total: ${data.totalPrice} VND. Status: PENDING.`);
        showToast('Order placed successfully!');
        setQuantity(1);
        fetchData();
      } else {
        // Handle failure, checking for Circuit Breaker responses
        const circuitStateMsg = data.circuitBreakerState ? ` [Circuit State: ${data.circuitBreakerState}]` : '';
        addLog('ORDER_SVC', 'breaker', `Order Refused: ${data.error}${circuitStateMsg}`);
        showToast(data.error || 'Failed to place order.', true);
      }
    } catch (err) {
      addLog('ORDER_SVC', 'breaker', `Order Service connection error: ${err.message}`);
      showToast('Order Service failed to respond.', true);
    } finally {
      setLoading(false);
    }
  };

  // Complete Payment for an Order
  const handlePayOrder = async (orderId) => {
    addLog('PAYMENT_SVC', 'system', `Processing Payment for Order #${orderId}...`);
    try {
      const res = await fetch(PAYMENT_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId })
      });
      const data = await res.json();

      if (res.ok) {
        addLog('PAYMENT_SVC', 'success', `Payment #${data.paymentId} completed successfully! Order status updated to PAID.`);
        showToast('Order Paid Successfully!');
        fetchData();
      } else {
        addLog('PAYMENT_SVC', 'breaker', `Payment Declined: ${data.error}`);
        showToast(data.error || 'Payment failed.', true);
      }
    } catch (err) {
      addLog('PAYMENT_SVC', 'breaker', `Payment Service connection error: ${err.message}`);
      showToast('Payment Service failed to respond.', true);
    }
  };

  // Helper values for circuit styling
  const cbState = healthData?.resilience?.circuitBreaker?.state || 'OFFLINE';
  
  const getCircuitStateColor = (state) => {
    switch (state) {
      case 'CLOSED': return 'var(--accent-success)';
      case 'OPEN': return 'var(--accent-error)';
      case 'HALF-OPEN': return 'var(--accent-warning)';
      default: return 'var(--text-muted)';
    }
  };

  return (
    <div className="container fade-in">
      {/* HEADER SECTION */}
      <header className="glass-panel" style={{ padding: '20px', marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ background: 'var(--accent-primary)', borderRadius: '8px', padding: '6px', color: 'white' }}>
              <Flame size={28} />
            </div>
            <h1 style={{ fontSize: '1.8rem', color: 'var(--text-primary)' }}>GastroFlow</h1>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '4px' }}>
            Premium Food Ordering Microservices Dashboard & Resilience Console
          </p>
        </div>
        
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          {/* Circuit Breaker Status Banner */}
          <div className="glass-panel" style={{ padding: '8px 16px', background: 'rgba(0,0,0,0.2)', display: 'flex', alignItems: 'center', gap: '10px', borderRadius: '12px' }}>
            <Activity size={18} style={{ color: getCircuitStateColor(cbState) }} />
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Circuit Breaker:</span>
            <span className={`badge ${cbState === 'CLOSED' ? 'badge-closed' : cbState === 'OPEN' ? 'badge-open' : 'badge-half-open'}`}>
              {cbState}
            </span>
          </div>

          <button onClick={handleResetSystem} className="btn-secondary" style={{ padding: '8px 14px', borderRadius: '10px', fontSize: '0.85rem' }}>
            <RefreshCw size={14} />
            Reset Data & Circuits
          </button>
        </div>
      </header>

      {/* TOAST ALERT OVERLAY */}
      {actionMessage && (
        <div style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 1000,
          background: actionMessage.isError ? 'rgba(239, 68, 68, 0.95)' : 'rgba(16, 185, 129, 0.95)',
          color: 'white',
          padding: '12px 24px',
          borderRadius: '8px',
          fontWeight: 600,
          boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          animation: 'fadeIn 0.2s ease-out'
        }}>
          {actionMessage.isError ? <AlertTriangle size={18} /> : <CheckCircle size={18} />}
          {actionMessage.text}
        </div>
      )}

      {/* THREE-COLUMN GRID LAYOUT */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr 0.9fr', gap: '20px' }}>
        
        {/* COLUMN 1: WALLET & FOOD SELECTION */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* USER WALLET MANAGER */}
          <section className="glass-panel glow-card-blue" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Coins style={{ color: 'var(--accent-secondary)' }} size={20} />
                Customer Wallets
              </h2>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Interactive MariaDB</span>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {users.map(u => (
                <div key={u.id} style={{
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center', 
                  background: selectedUser?.id === u.id ? 'rgba(59, 130, 246, 0.1)' : 'rgba(255,255,255,0.02)',
                  border: selectedUser?.id === u.id ? '1px solid rgba(59,130,246,0.3)' : '1px solid var(--glass-border)',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  cursor: 'pointer'
                }}
                onClick={() => setSelectedUser(u)}
                >
                  <div>
                    <h3 style={{ fontSize: '0.95rem', fontWeight: 600 }}>{u.name}</h3>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{u.email}</p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ textAlign: 'right' }}>
                      <span style={{ fontSize: '0.95rem', color: 'var(--accent-success)', fontWeight: 700 }}>
                        {parseFloat(u.balance).toLocaleString()}đ
                      </span>
                    </div>
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleDeposit(u.id); }} 
                      style={{ background: 'rgba(16, 185, 129, 0.15)', color: 'var(--accent-success)', width: '28px', height: '28px', borderRadius: '6px' }}
                      title="Add 100,000 VND"
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* GOURMET MENU & PLACE ORDER */}
          <section className="glass-panel glow-card-orange" style={{ padding: '20px' }}>
            <h2 style={{ fontSize: '1.2rem', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShoppingBag style={{ color: 'var(--accent-primary)' }} size={20} />
              Gourmet Menu
            </h2>

            <form onSubmit={handlePlaceOrder}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px', maxHeight: '300px', overflowY: 'auto', marginBottom: '16px', paddingRight: '4px' }}>
                {foods.map(f => (
                  <div key={f.id} style={{
                    border: selectedFoodId === f.id ? '2px solid var(--accent-primary)' : '1px solid var(--glass-border)',
                    background: selectedFoodId === f.id ? 'rgba(255, 94, 58, 0.08)' : 'rgba(255,255,255,0.02)',
                    borderRadius: '12px',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  onClick={() => setSelectedFoodId(f.id)}
                  >
                    <img src={f.image_url} alt={f.name} style={{ width: '100%', height: '80px', objectFit: 'cover' }} />
                    <div style={{ padding: '8px' }}>
                      <span className="badge" style={{ padding: '1px 6px', fontSize: '0.65rem', background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)', marginBottom: '4px' }}>{f.category}</span>
                      <h4 style={{ fontSize: '0.85rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</h4>
                      <p style={{ fontSize: '0.85rem', color: 'var(--accent-primary)', fontWeight: 700 }}>{parseFloat(f.price).toLocaleString()}đ</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Order form footer fields */}
              {selectedUser && selectedFoodId && (
                <div className="glass-panel" style={{ padding: '12px', background: 'rgba(0,0,0,0.15)', marginBottom: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '6px' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Ordering for:</span>
                    <strong style={{ color: 'var(--accent-secondary)' }}>{selectedUser.name}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '10px' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Food item:</span>
                    <strong style={{ color: 'var(--text-primary)' }}>{foods.find(f => f.id === selectedFoodId)?.name}</strong>
                  </div>
                  
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Quantity</label>
                      <input 
                        type="number" 
                        min="1" 
                        max="10" 
                        value={quantity} 
                        onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                        style={{ padding: '6px 10px' }}
                      />
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Total Price</span>
                      <strong style={{ fontSize: '1.1rem', color: 'var(--accent-success)', display: 'block' }}>
                        {((foods.find(f => f.id === selectedFoodId)?.price || 0) * quantity).toLocaleString()}đ
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              <button 
                type="submit" 
                className="btn-primary" 
                style={{ width: '100%', padding: '12px' }}
                disabled={loading || !selectedUser || !selectedFoodId}
              >
                {loading ? <RefreshCw className="animate-spin" size={16} /> : <Zap size={16} />}
                Place Order (Rate-Limited Route)
              </button>
            </form>
          </section>
        </div>

        {/* COLUMN 2: RESILIENCE CONTROL & HEALTH TELEMETRY */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* RESILIENCE CONTROL PANEL */}
          <section className="glass-panel" style={{ padding: '20px', borderLeft: '3px solid var(--accent-primary)' }}>
            <h2 style={{ fontSize: '1.2rem', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Shield style={{ color: 'var(--accent-primary)' }} size={20} />
              Resilience Outage Console
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '16px' }}>
              Turn simulated service outages ON/OFF to test Cockatiel retry retries and circuit breaker trips!
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* User service outage toggle */}
              <div className="glass-panel" style={{ padding: '12px', background: 'rgba(0,0,0,0.1)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>User Service Outage</h3>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Blocks balance validations</p>
                  </div>
                  <button 
                    onClick={() => handleToggleOutage('user')} 
                    className={healthData?.simulations?.userOutage ? "btn-danger" : "btn-secondary"}
                    style={{ padding: '6px 12px', borderRadius: '8px', fontSize: '0.75rem' }}
                  >
                    {healthData?.simulations?.userOutage ? "Outage: ACTIVE 🔴" : "Simulate Outage 🟢"}
                  </button>
                </div>
              </div>

              {/* Food service outage toggle */}
              <div className="glass-panel" style={{ padding: '12px', background: 'rgba(0,0,0,0.1)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>Food Service Outage</h3>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Blocks price/menu lookups</p>
                  </div>
                  <button 
                    onClick={() => handleToggleOutage('food')} 
                    className={healthData?.simulations?.foodOutage ? "btn-danger" : "btn-secondary"}
                    style={{ padding: '6px 12px', borderRadius: '8px', fontSize: '0.75rem' }}
                  >
                    {healthData?.simulations?.foodOutage ? "Outage: ACTIVE 🔴" : "Simulate Outage 🟢"}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* DYNAMIC SYSTEM MAP */}
          <section className="glass-panel" style={{ padding: '20px' }}>
            <h2 style={{ fontSize: '1.2rem', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Wifi style={{ color: 'var(--accent-secondary)' }} size={20} />
              Microservices System Map
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', position: 'relative' }}>
              {/* Frontend Node */}
              <div style={{ display: 'flex', justifyItems: 'center', alignItems: 'center', gap: '10px', padding: '8px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--glass-border)', borderRadius: '8px' }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--accent-success)' }} />
                <span style={{ fontSize: '0.85rem', flex: 1 }}>Frontend Service (Port 3000)</span>
                <span className="badge badge-paid" style={{ fontSize: '0.6rem' }}>ONLINE</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center' }}><ArrowRight size={14} style={{ transform: 'rotate(90deg)', color: 'var(--text-muted)' }} /></div>

              {/* Central Order Service Node */}
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '10px', 
                padding: '8px', 
                background: 'rgba(255, 94, 58, 0.05)', 
                border: '1px solid rgba(255, 94, 58, 0.2)', 
                borderRadius: '8px',
                position: 'relative'
              }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: getCircuitStateColor(cbState) }} />
                <span style={{ fontSize: '0.85rem', flex: 1, fontWeight: 'bold' }}>Order Service (Port 3003)</span>
                <span className={`badge ${cbState === 'CLOSED' ? 'badge-paid' : 'badge-open'}`} style={{ fontSize: '0.6rem' }}>
                  {cbState === 'CLOSED' ? 'HEALTHY' : cbState}
                </span>
              </div>

              {/* Split arrows */}
              <div style={{ display: 'flex', justifyContent: 'space-around', margin: '2px 0' }}>
                <ArrowRight size={12} style={{ transform: 'rotate(135deg)', color: 'var(--text-muted)' }} />
                <ArrowRight size={12} style={{ transform: 'rotate(90deg)', color: 'var(--text-muted)' }} />
                <ArrowRight size={12} style={{ transform: 'rotate(45deg)', color: 'var(--text-muted)' }} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                {/* User service child node */}
                <div style={{ 
                  padding: '6px', 
                  background: healthData?.simulations?.userOutage ? 'rgba(239, 68, 68, 0.05)' : 'rgba(255,255,255,0.02)', 
                  border: healthData?.simulations?.userOutage ? '1px solid rgba(239, 68, 68, 0.2)' : '1px solid var(--glass-border)', 
                  borderRadius: '6px',
                  textAlign: 'center'
                }}>
                  <p style={{ fontSize: '0.75rem', fontWeight: 600 }}>User Svc</p>
                  <p style={{ fontSize: '0.65rem', color: healthData?.simulations?.userOutage ? 'var(--accent-error)' : 'var(--accent-success)' }}>
                    {healthData?.simulations?.userOutage ? 'CRASHED' : 'ONLINE'}
                  </p>
                </div>

                {/* Payment service child node */}
                <div style={{ 
                  padding: '6px', 
                  background: 'rgba(255,255,255,0.02)', 
                  border: '1px solid var(--glass-border)', 
                  borderRadius: '6px',
                  textAlign: 'center'
                }}>
                  <p style={{ fontSize: '0.75rem', fontWeight: 600 }}>Payment</p>
                  <p style={{ fontSize: '0.65rem', color: 'var(--accent-success)' }}>ONLINE</p>
                </div>

                {/* Food service child node */}
                <div style={{ 
                  padding: '6px', 
                  background: healthData?.simulations?.foodOutage ? 'rgba(239, 68, 68, 0.05)' : 'rgba(255,255,255,0.02)', 
                  border: healthData?.simulations?.foodOutage ? '1px solid rgba(239, 68, 68, 0.2)' : '1px solid var(--glass-border)', 
                  borderRadius: '6px',
                  textAlign: 'center'
                }}>
                  <p style={{ fontSize: '0.75rem', fontWeight: 600 }}>Food Svc</p>
                  <p style={{ fontSize: '0.65rem', color: healthData?.simulations?.foodOutage ? 'var(--accent-error)' : 'var(--accent-success)' }}>
                    {healthData?.simulations?.foodOutage ? 'CRASHED' : 'ONLINE'}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* TELEMETRY SPECS */}
          <section className="glass-panel" style={{ padding: '16px', background: 'rgba(0,0,0,0.15)' }}>
            <h3 style={{ fontSize: '0.9rem', marginBottom: '8px', color: 'var(--text-secondary)' }}>Resilience Policies Spec</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '0.75rem' }}>
              <div>
                <p style={{ color: 'var(--text-muted)' }}>Rate Limiter:</p>
                <p style={{ fontWeight: 600 }}>30 requests / 60s</p>
              </div>
              <div>
                <p style={{ color: 'var(--text-muted)' }}>Retry Strategy:</p>
                <p style={{ fontWeight: 600 }}>3x Attempts (Exp. Backoff)</p>
              </div>
              <div>
                <p style={{ color: 'var(--text-muted)' }}>Circuit breaker:</p>
                <p style={{ fontWeight: 600 }}>Trip after 3 errors</p>
              </div>
              <div>
                <p style={{ color: 'var(--text-muted)' }}>CB Reset timeout:</p>
                <p style={{ fontWeight: 600 }}>15 seconds (Half-Open)</p>
              </div>
            </div>
          </section>
        </div>

        {/* COLUMN 3: ORDER HISTORY & TERMINAL LOGS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* LIVE ORDERS LIST */}
          <section className="glass-panel" style={{ padding: '20px', flex: 1, display: 'flex', flexDirection: 'column' }}>
            <h2 style={{ fontSize: '1.2rem', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShoppingBag style={{ color: 'var(--accent-secondary)' }} size={20} />
              Recent Orders
            </h2>
            
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '350px' }}>
              {orders.length === 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '150px', color: 'var(--text-muted)' }}>
                  <ShoppingBag size={30} style={{ marginBottom: '8px' }} />
                  <p style={{ fontSize: '0.85rem' }}>No orders placed yet.</p>
                </div>
              ) : (
                orders.map(o => {
                  const uName = users.find(u => u.id === o.user_id)?.name || `User #${o.user_id}`;
                  const fName = foods.find(f => f.id === o.food_id)?.name || `Food #${o.food_id}`;
                  
                  return (
                    <div key={o.id} className="glass-panel fade-in" style={{ padding: '12px', background: 'rgba(255,255,255,0.01)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Order #{o.id}</span>
                        <span className={`badge ${o.status === 'PENDING' ? 'badge-pending' : 'badge-paid'}`}>
                          {o.status}
                        </span>
                      </div>
                      
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                        <p>{uName} ordered: {o.quantity}x {fName}</p>
                        <p style={{ marginTop: '2px', fontWeight: 'bold', color: 'var(--accent-secondary)' }}>
                          Total: {parseFloat(o.total_price).toLocaleString()}đ
                        </p>
                      </div>

                      {o.status === 'PENDING' && (
                        <button 
                          onClick={() => handlePayOrder(o.id)}
                          className="btn-success" 
                          style={{ width: '100%', padding: '6px', fontSize: '0.75rem', borderRadius: '6px' }}
                        >
                          <CreditCard size={12} />
                          Pay with Payment Service
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* DEBUG TERMINAL CONSOLE */}
          <section className="glass-panel" style={{ padding: '20px' }}>
            <h2 style={{ fontSize: '1.1rem', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TerminalIcon style={{ color: 'var(--text-muted)' }} size={18} />
              Resilience Log Console
            </h2>
            
            <div className="terminal-console">
              {consoleLogs.map(log => (
                <div key={log.id} className="terminal-line">
                  <span className="terminal-time">[{log.time}]</span>
                  <span className={`terminal-tag ${
                    log.type === 'system' ? 'tag-system' : 
                    log.type === 'retry' ? 'tag-retry' : 
                    log.type === 'breaker' ? 'tag-breaker' : 
                    'tag-success'
                  }`}>
                    {log.tag}
                  </span>
                  <span style={{ color: log.type === 'breaker' ? 'var(--accent-error)' : log.type === 'retry' ? 'var(--accent-warning)' : 'inherit' }}>
                    {log.text}
                  </span>
                </div>
              ))}
              <div ref={consoleEndRef} />
            </div>
          </section>

        </div>

      </div>
    </div>
  );
}
