const express = require('express');
const { v4: uuid } = require('uuid');
const bcrypt = require('bcryptjs');
const db = require('../db/db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// List all agents with their user info (admin only)
router.get('/', authenticate, authorize('admin'), (req, res) => {
  const agents = db
    .prepare(
      `SELECT da.*, u.name, u.email, u.phone, z.name as zone_name
       FROM delivery_agents da
       JOIN users u ON u.id = da.user_id
       LEFT JOIN zones z ON z.id = da.zone_id
       ORDER BY u.name`
    )
    .all();
  res.json({ agents });
});

// Admin creates a new agent (user + agent profile in one step)
router.post('/', authenticate, authorize('admin'), (req, res) => {
  const { name, email, phone, password, zone_id, current_lat, current_lng } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'name, email, password are required' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return res.status(409).json({ error: 'Email already registered' });

  const userId = uuid();
  const password_hash = bcrypt.hashSync(password, 10);
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, name, email, phone, password_hash, role) VALUES (?,?,?,?,?,'agent')`
    ).run(userId, name, email, phone || null, password_hash);

    const agentId = uuid();
    db.prepare(
      `INSERT INTO delivery_agents (id, user_id, zone_id, current_lat, current_lng, is_available)
       VALUES (?,?,?,?,?,1)`
    ).run(agentId, userId, zone_id || null, current_lat || null, current_lng || null);
    return agentId;
  });

  const agentId = tx();
  const agent = db
    .prepare(
      `SELECT da.*, u.name, u.email, u.phone FROM delivery_agents da
       JOIN users u ON u.id = da.user_id WHERE da.id = ?`
    )
    .get(agentId);
  res.status(201).json({ agent });
});

// Update agent availability / location (agent updates their own, admin can update any)
router.patch('/:id', authenticate, authorize('admin', 'agent'), (req, res) => {
  const agent = db.prepare('SELECT * FROM delivery_agents WHERE id = ?').get(req.params.id);
  if (!agent) return res.status(404).json({ error: 'Agent not found' });

  if (req.user.role === 'agent' && agent.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Agents may only update their own profile' });
  }

  const { is_available, current_lat, current_lng, zone_id } = req.body;
  db.prepare(
    `UPDATE delivery_agents SET
       is_available = COALESCE(?, is_available),
       current_lat = COALESCE(?, current_lat),
       current_lng = COALESCE(?, current_lng),
       zone_id = COALESCE(?, zone_id),
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    is_available === undefined ? null : is_available ? 1 : 0,
    current_lat ?? null,
    current_lng ?? null,
    zone_id ?? null,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM delivery_agents WHERE id = ?').get(req.params.id);
  res.json({ agent: updated });
});

// Get the logged-in agent's own profile
router.get('/me/profile', authenticate, authorize('agent'), (req, res) => {
  const agent = db.prepare('SELECT * FROM delivery_agents WHERE user_id = ?').get(req.user.id);
  if (!agent) return res.status(404).json({ error: 'Agent profile not found' });
  res.json({ agent });
});

module.exports = router;
