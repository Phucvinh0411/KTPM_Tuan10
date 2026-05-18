const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const axios = require('axios');
const fs = require('fs');

const app = express();
const PORT = 3004;

app.use(cors());
app.use(express.json());

// Hardcoded Downstream URLs
const ORDER_SERVICE_URL = 'http://localhost:3003/api/orders';
const USER_SERVICE_URL = 'http://localhost:3001/api/users';

// Database connection helper - hardcoded credentials, dynamically resolving host if Docker
const getDbConfig = () => {
  const isDocker = fs.existsSync('/.dockerenv');
  return {
    host: isDocker ? 'db' : 'localhost',
    port: 3306,
    user: 'root',
    password: 'sapassword',
    database: 'payment_db'
  };
};

let pool;

async function connectDb() {
  const config = getDbConfig();
  console.log(`[PaymentService] Connecting to MariaDB at ${config.host}:${config.port}...`);
  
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
      console.log('[PaymentService] Connected to MariaDB successfully!');
      connection.release();
      break;
    } catch (err) {
      console.error(`[PaymentService] Database connection failed. Remaining attempts: ${attempts - 1}. Error: ${err.message}`);
      attempts--;
      if (attempts === 0) {
        process.exit(1);
      }
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}

// REST Routes

// POST /api/payments - Process payment for an order
app.post('/api/payments', async (req, res) => {
  const { orderId } = req.body;

  if (!orderId) {
    return res.status(400).json({ error: 'orderId is required' });
  }

  console.log(`[PaymentService] Starting payment processing for Order ID: ${orderId}`);

  try {
    // 1. Fetch Order Details from Order Service
    let order;
    try {
      const orderResponse = await axios.get(`${ORDER_SERVICE_URL}/${orderId}`);
      order = orderResponse.data;
    } catch (err) {
      console.error(`[PaymentService] Failed to fetch order details for ID ${orderId}:`, err.message);
      return res.status(404).json({ error: `Order #${orderId} not found or Order Service is down.` });
    }

    // Check order status
    if (order.status !== 'PENDING') {
      return res.status(400).json({ 
        error: `Order #${orderId} cannot be paid. Current status is: ${order.status}` 
      });
    }

    const userId = order.user_id;
    const amount = parseFloat(order.total_price);

    console.log(`[PaymentService] Order #${orderId} details: User ID ${userId}, Amount ${amount}. Attempting balance deduction...`);

    // 2. Call User Service to deduct money from wallet
    try {
      await axios.put(`${USER_SERVICE_URL}/${userId}/deduct`, { amount });
      console.log(`[PaymentService] Wallet deduction of ${amount} for User #${userId} successful.`);
    } catch (err) {
      const errorMsg = err.response?.data?.error || err.message;
      console.error(`[PaymentService] Failed wallet deduction for User #${userId}: ${errorMsg}`);
      
      // Save a failed payment record
      await pool.query(
        'INSERT INTO payments (order_id, amount, status) VALUES (?, ?, ?)',
        [orderId, amount, 'FAILED']
      );
      
      return res.status(400).json({ 
        error: 'Payment failed due to wallet deduction failure', 
        details: errorMsg 
      });
    }

    // 3. Record successful payment in Payment Database
    const [paymentResult] = await pool.query(
      'INSERT INTO payments (order_id, amount, status) VALUES (?, ?, ?)',
      [orderId, amount, 'COMPLETED']
    );
    const paymentId = paymentResult.insertId;
    console.log(`[PaymentService] Payment recorded successfully. Payment ID: ${paymentId}`);

    // 4. Update Order Status to PAID in Order Service
    try {
      await axios.put(`${ORDER_SERVICE_URL}/${orderId}`, { status: 'PAID' });
      console.log(`[PaymentService] Order #${orderId} marked as PAID in Order Service.`);
    } catch (err) {
      console.error(`[PaymentService] FAILED to update Order #${orderId} status to PAID in Order Service:`, err.message);
      // Note: In real life, we would compensate or retry. Here we report that the payment completed but order update failed.
      return res.status(500).json({
        message: 'Payment completed but failed to update Order Service status.',
        paymentId,
        status: 'COMPLETED'
      });
    }

    res.json({
      message: 'Payment processed and order marked as PAID successfully!',
      paymentId,
      orderId,
      amount,
      status: 'COMPLETED'
    });

  } catch (err) {
    console.error('[PaymentService] General error processing payment:', err);
    res.status(500).json({ error: 'Internal server error processing payment' });
  }
});

// GET /api/payments - Get all payments
app.get('/api/payments', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM payments ORDER BY id DESC');
    res.json(rows);
  } catch (err) {
    console.error('[PaymentService] Error fetching payments:', err);
    res.status(500).json({ error: 'Database error fetching payments' });
  }
});

// POST /api/payments/reset - Reset payments table (for demo/testing convenience)
app.post('/api/payments/reset', async (req, res) => {
  try {
    await pool.query('TRUNCATE TABLE payments');
    console.log('[PaymentService] Payments table truncated.');
    res.json({ message: 'Payments table reset successfully' });
  } catch (err) {
    console.error('[PaymentService] Error resetting payments:', err);
    res.status(500).json({ error: 'Database error resetting payments' });
  }
});

// Initialize database connection and listen
connectDb().then(() => {
  app.listen(PORT, () => {
    console.log(`[PaymentService] Listening on port ${PORT}`);
    console.log(`[PaymentService] Downstream Order URL: ${ORDER_SERVICE_URL}`);
    console.log(`[PaymentService] Downstream User URL: ${USER_SERVICE_URL}`);
  });
});
