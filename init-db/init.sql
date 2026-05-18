-- Create databases if they do not exist
CREATE DATABASE IF NOT EXISTS user_db;
CREATE DATABASE IF NOT EXISTS food_db;
CREATE DATABASE IF NOT EXISTS order_db;
CREATE DATABASE IF NOT EXISTS payment_db;

-- Initialize user_db
USE user_db;
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  phone VARCHAR(20),
  address VARCHAR(255),
  balance DECIMAL(10,2) DEFAULT 100000.00
);

INSERT INTO users (id, name, email, phone, address, balance) VALUES
(1, 'Nguyen Van A', 'a.nguyen@example.com', '0901234567', '123 Nguyen Trai, Q.1, HCMC', 500000.00),
(2, 'Tran Thi B', 'b.tran@example.com', '0912345678', '456 Le Loi, Q.3, HCMC', 150000.00),
(3, 'Le Van C', 'c.le@example.com', '0923456789', '789 CMT8, Q.10, HCMC', 50000.00)
ON DUPLICATE KEY UPDATE id=id;

-- Initialize food_db
USE food_db;
CREATE TABLE IF NOT EXISTS foods (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  description TEXT,
  image_url VARCHAR(500),
  category VARCHAR(100)
);

INSERT INTO foods (id, name, price, description, image_url, category) VALUES
(1, 'Pho Bo Dac Biet', 75000.00, 'Traditional Vietnamese noodle soup with tender beef brisket, meatballs, and rich bone broth.', 'https://images.unsplash.com/photo-1582878826629-29b7ad1cdc43?w=500&auto=format&fit=crop&q=60', 'Vietnamese'),
(2, 'Banh Mi Thit Nuong', 35000.00, 'Crispy baguette filled with grilled pork, cucumber, pickled carrots, cilantro, and chili sauce.', 'https://images.unsplash.com/photo-1600454021970-351feb2a5146?w=500&auto=format&fit=crop&q=60', 'Vietnamese'),
(3, 'Com Tam Suon Bi Cha', 60000.00, 'Broken rice served with marinated grilled pork chop, shredded pork skin, steamed egg meatloaf, and sweet fish sauce.', 'https://images.unsplash.com/photo-1596797038530-2c107229654b?w=500&auto=format&fit=crop&q=60', 'Vietnamese'),
(4, 'Bun Cha Ha Noi', 65000.00, 'Grilled pork patties and slices served in warm dipping sauce, with rice vermicelli noodles and fresh herbs.', 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=500&auto=format&fit=crop&q=60', 'Vietnamese'),
(5, 'Pizza Seafood Large', 189000.00, 'Hand-tossed pizza crust topped with fresh shrimp, squid, crab sticks, bell peppers, mozzarella, and marinara sauce.', 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=500&auto=format&fit=crop&q=60', 'Western'),
(6, 'Double Beef Burger', 89000.00, 'Two juicy grilled beef patties, cheddar cheese, crisp lettuce, tomato, onions, and special chef sauce in a brioche bun.', 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=500&auto=format&fit=crop&q=60', 'Western')
ON DUPLICATE KEY UPDATE id=id;

-- Initialize order_db
USE order_db;
CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  food_id INT NOT NULL,
  quantity INT NOT NULL,
  total_price DECIMAL(10,2) NOT NULL,
  status VARCHAR(50) DEFAULT 'PENDING',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Initialize payment_db
USE payment_db;
CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  status VARCHAR(50) DEFAULT 'COMPLETED',
  payment_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
