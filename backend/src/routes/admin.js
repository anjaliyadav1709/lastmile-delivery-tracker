const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuid } = require('uuid');
const db = require('../db/db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate, authorize('admin'));

// List all customers (for the "create order on behalf of" picker)
router.get('/customers', (req, res) => {
  const customers = db
    .prepare(`SELECT id, name, email, phone, created_at FROM users WHERE role = 'customer' ORDER BY name`)
    .all();
  res.json({ customers });
});

// Admin can create additional admin users
router.post('/users', (req, res) => {
  const { name, email, phone, password, role } = req.body;
  if (!['customer', 'agent', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return res.status(409).json({ error: 'Email already registered' });

  const id = uuid();
  const password_hash = bcrypt.hashSync(password, 10);
  db.prepare(
    `INSERT INTO users (id, name, email, phone, password_hash, role) VALUES (?,?,?,?,?,?)`
  ).run(id, name, email, phone || null, password_hash, role);

  if (role === 'agent') {
    db.prepare(
      `INSERT INTO delivery_agents (id, user_id, is_available) VALUES (?,?,1)`
    ).run(uuid(), id);
  }

  const user = db.prepare('SELECT id, name, email, phone, role FROM users WHERE id = ?').get(id);
  res.status(201).json({ user });
});

// Dashboard summary counts
router.get('/dashboard-summary', (req, res) => {
  const byStatus = db
    .prepare('SELECT status, COUNT(*) as count FROM orders GROUP BY status')
    .all();
  const totalOrders = db.prepare('SELECT COUNT(*) as count FROM orders').get().count;
  const totalAgents = db.prepare('SELECT COUNT(*) as count FROM delivery_agents').get().count;
  const availableAgents = db
    .prepare('SELECT COUNT(*) as count FROM delivery_agents WHERE is_available = 1')
    .get().count;
  const totalCustomers = db
    .prepare(`SELECT COUNT(*) as count FROM users WHERE role = 'customer'`)
    .get().count;

  res.json({ byStatus, totalOrders, totalAgents, availableAgents, totalCustomers });
});

module.exports = router;
