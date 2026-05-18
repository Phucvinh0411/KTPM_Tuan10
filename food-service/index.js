const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const fs = require('fs');

const app = express();
const PORT = 3002;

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
    database: 'food_db'
  };
};

let pool;

async function connectDb() {
  const config = getDbConfig();
  console.log(`[FoodService] Connecting to MariaDB at ${config.host}:${config.port}...`);
  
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
      console.log('[FoodService] Connected to MariaDB successfully!');
      connection.release();
      break;
    } catch (err) {
      console.error(`[FoodService] Database connection failed. Remaining attempts: ${attempts - 1}. Error: ${err.message}`);
      attempts--;
      if (attempts === 0) {
        process.exit(1);
      }
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}

// REST Routes

// GET /api/foods - Get all foods
app.get('/api/foods', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM foods');
    res.json(rows);
  } catch (err) {
    console.error('[FoodService] Error fetching foods:', err);
    res.status(500).json({ error: 'Database error fetching foods' });
  }
});

// GET /api/foods/:id - Get food by ID
app.get('/api/foods/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query('SELECT * FROM foods WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Food item not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error(`[FoodService] Error fetching food ${id}:`, err);
    res.status(500).json({ error: 'Database error fetching food' });
  }
});

// POST /api/foods - Add new food item (for admin/testing purposes)
app.post('/api/foods', async (req, res) => {
  const { name, price, description, image_url, category } = req.body;
  if (!name || !price || price <= 0) {
    return res.status(400).json({ error: 'Name and a valid price are required' });
  }

  try {
    const [result] = await pool.query(
      'INSERT INTO foods (name, price, description, image_url, category) VALUES (?, ?, ?, ?, ?)',
      [name, price, description || '', image_url || '', category || 'Other']
    );
    res.status(201).json({
      id: result.insertId,
      name,
      price,
      description,
      image_url,
      category
    });
  } catch (err) {
    console.error('[FoodService] Error adding food item:', err);
    res.status(500).json({ error: 'Database error adding food item' });
  }
});

// Initialize database connection and listen
connectDb().then(() => {
  app.listen(PORT, () => {
    console.log(`[FoodService] Listening on port ${PORT}`);
  });
});
