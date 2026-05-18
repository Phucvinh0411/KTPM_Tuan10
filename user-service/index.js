const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const fs = require('fs');

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

// Database connection helper - hardcoded credentials, dynamically resolving host if Docker
const getDbConfig = () => {
  const isDocker = fs.existsSync('/.dockerenv');
  return {
    host: isDocker ? 'db' : 'localhost',
    port: 3306,
    user: 'root',
    password: 'sapassword',
    database: 'user_db'
  };
};

let pool;

async function connectDb() {
  const config = getDbConfig();
  console.log(`[UserService] Connecting to MariaDB at ${config.host}:${config.port}...`);
  
  // Retry database connection a few times (helps in docker compose startup race condition)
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
      console.log('[UserService] Connected to MariaDB successfully!');
      connection.release();
      break;
    } catch (err) {
      console.error(`[UserService] Database connection failed. Remaining attempts: ${attempts - 1}. Error: ${err.message}`);
      attempts--;
      if (attempts === 0) {
        process.exit(1);
      }
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}

// REST Routes

// GET /api/users - Get all users
app.get('/api/users', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM users');
    res.json(rows);
  } catch (err) {
    console.error('[UserService] Error fetching users:', err);
    res.status(500).json({ error: 'Database error fetching users' });
  }
});

// GET /api/users/:id - Get user by ID
app.get('/api/users/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error(`[UserService] Error fetching user ${id}:`, err);
    res.status(500).json({ error: 'Database error fetching user' });
  }
});

// PUT /api/users/:id/deduct - Deduct money from user balance
app.put('/api/users/:id/deduct', async (req, res) => {
  const { id } = req.params;
  const { amount } = req.body;

  if (amount === undefined || amount <= 0) {
    return res.status(400).json({ error: 'Invalid deduction amount' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // 1. Fetch current user balance
    const [rows] = await connection.query('SELECT balance FROM users WHERE id = ? FOR UPDATE', [id]);
    if (rows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'User not found' });
    }

    const currentBalance = parseFloat(rows[0].balance);
    if (currentBalance < amount) {
      await connection.rollback();
      return res.status(400).json({ error: `Insufficient balance. Required: ${amount}, Current: ${currentBalance}` });
    }

    // 2. Perform deduction
    const newBalance = currentBalance - amount;
    await connection.query('UPDATE users SET balance = ? WHERE id = ?', [newBalance, id]);

    await connection.commit();
    console.log(`[UserService] Deducted ${amount} from User ID ${id}. New balance: ${newBalance}`);
    res.json({ message: 'Balance deducted successfully', newBalance });
  } catch (err) {
    await connection.rollback();
    console.error(`[UserService] Error deducting balance for user ${id}:`, err);
    res.status(500).json({ error: 'Database error processing deduction' });
  } finally {
    connection.release();
  }
});

// POST /api/users/:id/deposit - Add funds to user balance (for testing)
app.post('/api/users/:id/deposit', async (req, res) => {
  const { id } = req.params;
  const { amount } = req.body;

  if (amount === undefined || amount <= 0) {
    return res.status(400).json({ error: 'Invalid deposit amount' });
  }

  try {
    const [rows] = await pool.query('SELECT balance FROM users WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const currentBalance = parseFloat(rows[0].balance);
    const newBalance = currentBalance + amount;

    await pool.query('UPDATE users SET balance = ? WHERE id = ?', [newBalance, id]);
    console.log(`[UserService] Deposited ${amount} to User ID ${id}. New balance: ${newBalance}`);
    res.json({ message: 'Balance deposited successfully', newBalance });
  } catch (err) {
    console.error(`[UserService] Error depositing balance for user ${id}:`, err);
    res.status(500).json({ error: 'Database error processing deposit' });
  }
});

// POST /api/users/reset - Reset balances (for demo/testing convenience)
app.post('/api/users/reset', async (req, res) => {
  try {
    await pool.query('UPDATE users SET balance = 500000.00 WHERE id = 1');
    await pool.query('UPDATE users SET balance = 150000.00 WHERE id = 2');
    await pool.query('UPDATE users SET balance = 50000.00 WHERE id = 3');
    console.log('[UserService] User balances reset to default.');
    res.json({ message: 'Balances reset successfully' });
  } catch (err) {
    console.error('[UserService] Error resetting balances:', err);
    res.status(500).json({ error: 'Database error resetting balances' });
  }
});

// Initialize database connection and listen
connectDb().then(() => {
  app.listen(PORT, () => {
    console.log(`[UserService] Listening on port ${PORT}`);
  });
});
