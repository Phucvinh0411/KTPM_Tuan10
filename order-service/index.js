const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const axios = require('axios');
const fs = require('fs');
const { rateLimit } = require('express-rate-limit');
const { policy, handleAll, exponentialBackoff } = require('cockatiel');

const app = express();
const PORT = 3003;

app.use(cors());
app.use(express.json());

// Hardcoded Downstream Service URLs as required
const USER_SERVICE_URL = 'http://localhost:3001/api/users';
const FOOD_SERVICE_URL = 'http://localhost:3002/api/foods';

// Simulation state for demo/testing resilience
let simulateUserFailure = false;
let simulateFoodFailure = false;

// Database connection helper - hardcoded credentials, dynamically resolving host if Docker
const getDbConfig = () => {
  const isDocker = fs.existsSync('/.dockerenv');
  return {
    host: isDocker ? 'db' : 'localhost',
    port: 3306,
    user: 'root',
    password: 'sapassword',
    database: 'order_db'
  };
};

let pool;

async function connectDb() {
  const config = getDbConfig();
  console.log(`[OrderService] Connecting to MariaDB at ${config.host}:${config.port}...`);
  
  let attempts = 5;
  while (attempts > 0) {
    try {
      pool = mysql.createPool({
        ...config,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
      });
      // Test connection
      const connection = await pool.getConnection();
      console.log('[OrderService] Connected to MariaDB successfully!');
      connection.release();
      break;
    } catch (err) {
      console.error(`[OrderService] Database connection failed. Remaining attempts: ${attempts - 1}. Error: ${err.message}`);
      attempts--;
      if (attempts === 0) {
        process.exit(1);
      }
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}

// ---------------------------------------------------------
// RESILIENCE PATTERNS CONFIGURATION (COCKATIEL & CUSTOM LOGGER)
// ---------------------------------------------------------

// 1. Rate Limiter: Max 30 requests per 60 seconds on /api/orders
const orderRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 60 seconds
  max: 30, // Limit each IP to 30 requests per window
  message: { error: 'Too many order requests. Please try again after 60 seconds.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// 2. Retry Policy: Max 3 attempts, Exponential Backoff (200ms to 2000ms)
const retryPolicy = policy
  .handleAll()
  .retry()
  .attempts(3)
  .backoff(exponentialBackoff({
    initialDelay: 200,
    maxDelay: 2000
  }));

// Track circuit state for dashboard reporting
let circuitState = 'CLOSED';
let lastCircuitChange = Date.now();

// 3. Circuit Breaker Policy: Trips after 3 failures, moves to Half-Open after 15s (15000ms)
const circuitBreakerPolicy = policy
  .handleAll()
  .circuitBreaker(15000, {
    halfOpenAttempts: 1,
    failureThreshold: 3
  });

// Subscribe to Circuit Breaker events for tracking & logging
circuitBreakerPolicy.onBreak(() => {
  circuitState = 'OPEN';
  lastCircuitChange = Date.now();
  console.error(' [CircuitBreaker] State: OPEN. Circuit has TRIPPED due to consecutive failures. Downstream requests BLOCKED.');
});

circuitBreakerPolicy.onReset(() => {
  circuitState = 'CLOSED';
  lastCircuitChange = Date.now();
  console.log(' [CircuitBreaker] State: CLOSED. Downstream services healthy. Requests allowed.');
});

circuitBreakerPolicy.onHalfOpen(() => {
  circuitState = 'HALF-OPEN';
  lastCircuitChange = Date.now();
  console.log(' [CircuitBreaker] State: HALF-OPEN. Attempting 1 test request to check downstream service health.');
});

// Combine Retry and Circuit Breaker. 
// Note: Circuit Breaker goes on the outside to prevent hammering the service if it's already down.
// Retry goes on the inside to try multiple times before signaling failure to the circuit breaker.
const resiliencePolicy = policy.wrap(circuitBreakerPolicy, retryPolicy);

// Helper for making resilient HTTP calls
async function callServiceResiliently(serviceName, url, method = 'get', data = null) {
  return resiliencePolicy.execute(async ({ attempt }) => {
    // Log retries
    if (attempt > 1) {
      console.warn(`[Resilience] ${serviceName} call: Attempt #${attempt} retrying...`);
    }

    // Inject simulated failures for demonstration
    if (serviceName === 'UserService' && simulateUserFailure) {
      console.error(`[Simulation] Simulating Outage for UserService on attempt ${attempt}`);
      throw new Error('Simulated Outage: UserService is down');
    }
    if (serviceName === 'FoodService' && simulateFoodFailure) {
      console.error(`[Simulation] Simulating Outage for FoodService on attempt ${attempt}`);
      throw new Error('Simulated Outage: FoodService is down');
    }

    // Actual HTTP call
    const response = await axios({
      method,
      url,
      data,
      timeout: 1500 // Fail fast if service hangs
    });
    return response.data;
  });
}

// ---------------------------------------------------------
// REST ROUTES
// ---------------------------------------------------------

// POST /api/orders - Create a new order (Protected by Rate Limiter)
app.post('/api/orders', orderRateLimiter, async (req, res) => {
  const { userId, foodId, quantity } = req.body;

  if (!userId || !foodId || !quantity || quantity <= 0) {
    return res.status(400).json({ error: 'Missing or invalid parameters: userId, foodId, quantity' });
  }

  console.log(`[OrderService] Received order request: User ${userId}, Food ${foodId}, Qty ${quantity}`);

  try {
    // 1. Fetch user data (via Resilient User Service Call)
    let user;
    try {
      user = await callServiceResiliently('UserService', `${USER_SERVICE_URL}/${userId}`);
    } catch (err) {
      console.error(`[OrderService] Failed to retrieve user details: ${err.message}`);
      return res.status(503).json({ 
        error: 'User Service is currently unavailable.',
        circuitBreakerState: circuitState,
        details: err.message 
      });
    }

    // 2. Fetch food data (via Resilient Food Service Call)
    let food;
    try {
      food = await callServiceResiliently('FoodService', `${FOOD_SERVICE_URL}/${foodId}`);
    } catch (err) {
      console.error(`[OrderService] Failed to retrieve food details: ${err.message}`);
      return res.status(503).json({ 
        error: 'Food Service is currently unavailable.',
        circuitBreakerState: circuitState,
        details: err.message 
      });
    }

    // 3. Calculate Total Price
    const foodPrice = parseFloat(food.price);
    const totalPrice = foodPrice * quantity;
    const userBalance = parseFloat(user.balance);

    console.log(`[OrderService] Order Verification - Food: ${food.name} (Price: ${foodPrice}), Total: ${totalPrice}, User: ${user.name} (Balance: ${userBalance})`);

    // 4. Validate user balance
    if (userBalance < totalPrice) {
      return res.status(400).json({ 
        error: `Insufficient user balance. Total Order: ${totalPrice}, Wallet Balance: ${userBalance}` 
      });
    }

    // 5. Insert order as PENDING
    const [result] = await pool.query(
      'INSERT INTO orders (user_id, food_id, quantity, total_price, status) VALUES (?, ?, ?, ?, ?)',
      [userId, foodId, quantity, totalPrice, 'PENDING']
    );

    const createdOrder = {
      id: result.insertId,
      userId,
      foodId,
      foodName: food.name,
      userName: user.name,
      quantity,
      totalPrice,
      status: 'PENDING',
      createdAt: new Date()
    };

    console.log(`[OrderService] Order #${createdOrder.id} created successfully in PENDING status.`);
    res.status(201).json(createdOrder);

  } catch (err) {
    console.error('[OrderService] Internal error during order creation:', err);
    res.status(500).json({ error: 'Internal server error processing order' });
  }
});

// GET /api/orders - Get all orders
app.get('/api/orders', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM orders ORDER BY id DESC');
    res.json(rows);
  } catch (err) {
    console.error('[OrderService] Error fetching orders:', err);
    res.status(500).json({ error: 'Database error fetching orders' });
  }
});

// GET /api/orders/:id - Get order by ID
app.get('/api/orders/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query('SELECT * FROM orders WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error(`[OrderService] Error fetching order ${id}:`, err);
    res.status(500).json({ error: 'Database error fetching order' });
  }
});

// PUT /api/orders/:id - Update order status (used by Payment Service)
app.put('/api/orders/:id', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!status) {
    return res.status(400).json({ error: 'Status is required' });
  }

  try {
    const [result] = await pool.query('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    console.log(`[OrderService] Order #${id} status updated to ${status}`);
    res.json({ message: `Order status updated to ${status} successfully` });
  } catch (err) {
    console.error(`[OrderService] Error updating order status for #${id}:`, err);
    res.status(500).json({ error: 'Database error updating order' });
  }
});

// ---------------------------------------------------------
// SIMULATION & HEALTH ENDPOINTS (FOR DEMONSTRATION)
// ---------------------------------------------------------

// GET /api/orders/health - Get service health and resilience states
app.get('/api/orders/health', (req, res) => {
  res.json({
    service: 'Order Service',
    status: 'UP',
    resilience: {
      circuitBreaker: {
        state: circuitState,
        lastChangedMsAgo: Date.now() - lastCircuitChange,
        failureThreshold: 3,
        resetTimeoutMs: 15000
      },
      retry: {
        maxAttempts: 3,
        exponentialBackoff: {
          initial: '200ms',
          max: '2000ms'
        }
      },
      rateLimit: {
        limit: '30 requests / 60s',
        route: '/api/orders'
      }
    },
    simulations: {
      userOutage: simulateUserFailure,
      foodOutage: simulateFoodFailure
    }
  });
});

// POST /api/orders/simulate/toggle - Toggle simulated service failures
app.post('/api/orders/simulate/toggle', (req, res) => {
  const { service } = req.body;
  if (service === 'user') {
    simulateUserFailure = !simulateUserFailure;
    console.log(`[Simulation] UserService outage set to: ${simulateUserFailure}`);
    return res.json({ message: `UserService outage simulation set to ${simulateUserFailure}`, simulateUserFailure });
  }
  if (service === 'food') {
    simulateFoodFailure = !simulateFoodFailure;
    console.log(`[Simulation] FoodService outage set to: ${simulateFoodFailure}`);
    return res.json({ message: `FoodService outage simulation set to ${simulateFoodFailure}`, simulateFoodFailure });
  }
  
  res.status(400).json({ error: 'Invalid service. Specify "user" or "food".' });
});

// POST /api/orders/simulate/reset - Reset circuit breaker & simulations
app.post('/api/orders/simulate/reset', (req, res) => {
  simulateUserFailure = false;
  simulateFoodFailure = false;
  
  // Force reset circuit breaker to closed
  if (circuitState !== 'CLOSED') {
    circuitBreakerPolicy.reset();
    circuitState = 'CLOSED';
    lastCircuitChange = Date.now();
  }
  
  console.log('[Simulation] Simulations disabled and Circuit Breaker reset.');
  res.json({ message: 'Simulations disabled and Circuit Breaker reset successfully.' });
});

// Initialize database connection and listen
connectDb().then(() => {
  app.listen(PORT, () => {
    console.log(`[OrderService] Listening on port ${PORT}`);
    console.log(`[OrderService] Downstream User URL: ${USER_SERVICE_URL}`);
    console.log(`[OrderService] Downstream Food URL: ${FOOD_SERVICE_URL}`);
  });
});
