const express = require('express');
const { v4: uuid } = require('uuid');
const db = require('../db/db');
const { authenticate, authorize } = require('../middleware/auth');
const { calculateOrderCharge, computeVolumetricWeight } = require('../utils/rateEngine');
const { findBestAgent } = require('../utils/autoAssign');
const { notifyOrderStatusChange } = require('../utils/notify');

const router = express.Router();

const VALID_TRANSITIONS = {
  Created: ['Assigned', 'Cancelled'],
  Assigned: ['Picked Up', 'Cancelled'],
  'Picked Up': ['In Transit', 'Failed'],
  'In Transit': ['Out for Delivery', 'Failed'],
  'Out for Delivery': ['Delivered', 'Failed'],
  Delivered: [],
  Failed: ['Rescheduled'],
  Rescheduled: ['Assigned'],
  Cancelled: [],
};

function generateOrderNumber() {
  const n = Math.floor(100000 + Math.random() * 900000);
  return `LM-${n}`;
}

function logStatus(orderId, status, actorId, actorRole, note = null) {
  db.prepare(
    `INSERT INTO order_status_history (id, order_id, status, note, actor_id, actor_role)
     VALUES (?,?,?,?,?,?)`
  ).run(uuid(), orderId, status, note, actorId, actorRole);
}

function getOrderWithZones(orderId) {
  return db
    .prepare(
      `SELECT o.*, pz.name as pickup_zone_name, dz.name as drop_zone_name,
              c.name as customer_name, c.email as customer_email,
              a.name as agent_name, a.phone as agent_phone
       FROM orders o
       LEFT JOIN zones pz ON pz.id = o.pickup_zone_id
       LEFT JOIN zones dz ON dz.id = o.drop_zone_id
       LEFT JOIN users c ON c.id = o.customer_id
       LEFT JOIN delivery_agents da ON da.id = o.assigned_agent_id
       LEFT JOIN users a ON a.id = da.user_id
       WHERE o.id = ?`
    )
    .get(orderId);
}

// ---------------------------------------------------------------
// PRICE PREVIEW - shown to customer before they confirm the order
// ---------------------------------------------------------------
router.post('/quote', authenticate, (req, res) => {
  const {
    pickupPincode,
    dropPincode,
    lengthCm,
    breadthCm,
    heightCm,
    actualWeightKg,
    orderType,
    paymentType,
    declaredValue,
  } = req.body;

  try {
    const quote = calculateOrderCharge({
      pickupPincode,
      dropPincode,
      lengthCm: Number(lengthCm),
      breadthCm: Number(breadthCm),
      heightCm: Number(heightCm),
      actualWeightKg: Number(actualWeightKg),
      orderType,
      paymentType,
      declaredValue: Number(declaredValue) || 0,
    });
    res.json({ quote });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------------------------------------------------------------
// CREATE ORDER - customer creates for self, or admin creates on behalf of a customer
// ---------------------------------------------------------------
router.post('/', authenticate, authorize('customer', 'admin'), (req, res) => {
  const {
    customerId, // required if admin is creating on behalf of a customer
    pickupAddress,
    pickupPincode,
    dropAddress,
    dropPincode,
    lengthCm,
    breadthCm,
    heightCm,
    actualWeightKg,
    orderType,
    paymentType,
    declaredValue,
    autoAssign, // boolean - if true, auto-assign an agent immediately after creation
  } = req.body;

  const resolvedCustomerId = req.user.role === 'admin' ? customerId : req.user.id;
  if (!resolvedCustomerId) {
    return res.status(400).json({ error: 'customerId is required when admin creates an order' });
  }
  const customer = db.prepare('SELECT * FROM users WHERE id = ? AND role = ?').get(resolvedCustomerId, 'customer');
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  if (!pickupAddress || !pickupPincode || !dropAddress || !dropPincode) {
    return res.status(400).json({ error: 'pickup/drop address and pincode are required' });
  }

  let quote;
  try {
    quote = calculateOrderCharge({
      pickupPincode,
      dropPincode,
      lengthCm: Number(lengthCm),
      breadthCm: Number(breadthCm),
      heightCm: Number(heightCm),
      actualWeightKg: Number(actualWeightKg),
      orderType,
      paymentType,
      declaredValue: Number(declaredValue) || 0,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const orderId = uuid();
  const orderNumber = generateOrderNumber();

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO orders (
        id, order_number, customer_id, created_by_id,
        pickup_address, pickup_pincode, drop_address, drop_pincode,
        pickup_zone_id, drop_zone_id,
        length_cm, breadth_cm, height_cm, actual_weight_kg, volumetric_weight_kg, chargeable_weight_kg,
        order_type, payment_type, declared_value,
        rate_card_id, base_charge, weight_charge, cod_surcharge, total_charge,
        status
      ) VALUES (?,?,?,?, ?,?,?,?, ?,?, ?,?,?,?,?,?, ?,?,?, ?,?,?,?,?, 'Created')`
    ).run(
      orderId,
      orderNumber,
      resolvedCustomerId,
      req.user.id,
      pickupAddress,
      pickupPincode,
      dropAddress,
      dropPincode,
      quote.pickupZone.id,
      quote.dropZone.id,
      Number(lengthCm),
      Number(breadthCm),
      Number(heightCm),
      Number(actualWeightKg),
      quote.volumetricWeightKg,
      quote.chargeableWeightKg,
      orderType,
      paymentType,
      Number(declaredValue) || 0,
      quote.rateCard.id,
      quote.baseCharge,
      quote.weightCharge,
      quote.codSurcharge,
      quote.totalCharge
    );

    logStatus(orderId, 'Created', req.user.id, req.user.role, 'Order created');
  });
  tx();

  let order = getOrderWithZones(orderId);

  // Optional immediate auto-assignment
  if (autoAssign) {
    const best = findBestAgent({
      pickupZoneId: order.pickup_zone_id,
    });
    if (best) {
      assignAgentToOrder(orderId, best.id, 'auto', req.user.id, req.user.role);
      order = getOrderWithZones(orderId);
    }
  }

  notifyOrderStatusChange(order, customer, 'Your order has been created.').catch(() => {});

  res.status(201).json({ order });
});

// ---------------------------------------------------------------
// LIST ORDERS - role-scoped, with admin filters
// ---------------------------------------------------------------
router.get('/', authenticate, (req, res) => {
  const { status, zoneId, agentId } = req.query;
  const clauses = [];
  const params = [];

  if (req.user.role === 'customer') {
    clauses.push('o.customer_id = ?');
    params.push(req.user.id);
  } else if (req.user.role === 'agent') {
    const agent = db.prepare('SELECT * FROM delivery_agents WHERE user_id = ?').get(req.user.id);
    clauses.push('o.assigned_agent_id = ?');
    params.push(agent ? agent.id : '___none___');
  }
  // admin: no scoping clause, sees all

  if (status) {
    clauses.push('o.status = ?');
    params.push(status);
  }
  if (zoneId) {
    clauses.push('(o.pickup_zone_id = ? OR o.drop_zone_id = ?)');
    params.push(zoneId, zoneId);
  }
  if (agentId) {
    clauses.push('o.assigned_agent_id = ?');
    params.push(agentId);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const orders = db
    .prepare(
      `SELECT o.*, pz.name as pickup_zone_name, dz.name as drop_zone_name,
              c.name as customer_name, a.name as agent_name
       FROM orders o
       LEFT JOIN zones pz ON pz.id = o.pickup_zone_id
       LEFT JOIN zones dz ON dz.id = o.drop_zone_id
       LEFT JOIN users c ON c.id = o.customer_id
       LEFT JOIN delivery_agents da ON da.id = o.assigned_agent_id
       LEFT JOIN users a ON a.id = da.user_id
       ${where}
       ORDER BY o.created_at DESC`
    )
    .all(...params);

  res.json({ orders });
});

// ---------------------------------------------------------------
// GET ONE ORDER + full immutable tracking timeline
// ---------------------------------------------------------------
router.get('/:id', authenticate, (req, res) => {
  const order = getOrderWithZones(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  if (req.user.role === 'customer' && order.customer_id !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  if (req.user.role === 'agent') {
    const agent = db.prepare('SELECT * FROM delivery_agents WHERE user_id = ?').get(req.user.id);
    if (!agent || order.assigned_agent_id !== agent.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
  }

  const timeline = db
    .prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC')
    .all(order.id);

  res.json({ order, timeline });
});

// ---------------------------------------------------------------
// ASSIGN AGENT (manual or auto) - admin only
// ---------------------------------------------------------------
function assignAgentToOrder(orderId, agentId, assignmentType, actorId, actorRole) {
  const tx = db.transaction(() => {
    const prevOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (prevOrder.assigned_agent_id) {
      db.prepare(
        `UPDATE delivery_agents SET active_orders_count = MAX(active_orders_count - 1, 0) WHERE id = ?`
      ).run(prevOrder.assigned_agent_id);
    }

    db.prepare(
      `UPDATE orders SET assigned_agent_id = ?, assignment_type = ?, status = 'Assigned', updated_at = datetime('now')
       WHERE id = ?`
    ).run(agentId, assignmentType, orderId);

    db.prepare(
      `UPDATE delivery_agents SET active_orders_count = active_orders_count + 1, updated_at = datetime('now')
       WHERE id = ?`
    ).run(agentId);

    logStatus(orderId, 'Assigned', actorId, actorRole, `Agent assigned (${assignmentType})`);
  });
  tx();
}

router.post('/:id/assign', authenticate, authorize('admin'), (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!['Created', 'Rescheduled'].includes(order.status)) {
    return res.status(400).json({ error: `Cannot assign an agent while order is in status "${order.status}"` });
  }

  const { agentId, auto } = req.body;
  let chosenAgentId = agentId;

  if (auto || !agentId) {
    const best = findBestAgent({ pickupZoneId: order.pickup_zone_id });
    if (!best) return res.status(409).json({ error: 'No available agents at this time' });
    chosenAgentId = best.id;
  } else {
    const agent = db.prepare('SELECT * FROM delivery_agents WHERE id = ?').get(agentId);
    if (!agent) return res.status(404).json({ error: 'Agent not found' });
    if (!agent.is_available) {
      return res.status(409).json({ error: 'Selected agent is not currently available' });
    }
  }

  assignAgentToOrder(req.params.id, chosenAgentId, auto || !agentId ? 'auto' : 'manual', req.user.id, req.user.role);

  const order2 = getOrderWithZones(req.params.id);
  const customer = db.prepare('SELECT * FROM users WHERE id = ?').get(order2.customer_id);
  notifyOrderStatusChange(order2, customer, `Assigned to agent ${order2.agent_name}`).catch(() => {});

  res.json({ order: order2 });
});

// ---------------------------------------------------------------
// UPDATE STATUS - agent (assigned only) or admin (any order, override allowed)
// ---------------------------------------------------------------
router.post('/:id/status', authenticate, authorize('agent', 'admin'), (req, res) => {
  const { status, note, failureReason } = req.body;
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  if (req.user.role === 'agent') {
    const agent = db.prepare('SELECT * FROM delivery_agents WHERE user_id = ?').get(req.user.id);
    if (!agent || order.assigned_agent_id !== agent.id) {
      return res.status(403).json({ error: 'You are not assigned to this order' });
    }
    const allowed = VALID_TRANSITIONS[order.status] || [];
    if (!allowed.includes(status)) {
      return res.status(400).json({
        error: `Invalid transition from "${order.status}" to "${status}"`,
        allowedNext: allowed,
      });
    }
  }
  // admin can override to any status (per spec: "Admin can ... override any order status")

  const tx = db.transaction(() => {
    db.prepare(`UPDATE orders SET status = ?, updated_at = datetime('now'), failure_reason = ? WHERE id = ?`).run(
      status,
      status === 'Failed' ? failureReason || note || null : order.failure_reason,
      req.params.id
    );

    if (status === 'Delivered' || status === 'Failed' || status === 'Cancelled') {
      if (order.assigned_agent_id) {
        db.prepare(
          `UPDATE delivery_agents SET active_orders_count = MAX(active_orders_count - 1, 0) WHERE id = ?`
        ).run(order.assigned_agent_id);
      }
    }

    logStatus(
      req.params.id,
      status,
      req.user.id,
      req.user.role,
      note || (req.user.role === 'admin' ? 'Status overridden by admin' : null)
    );
  });
  tx();

  const updated = getOrderWithZones(req.params.id);
  const customer = db.prepare('SELECT * FROM users WHERE id = ?').get(updated.customer_id);
  notifyOrderStatusChange(updated, customer, note).catch(() => {});

  res.json({ order: updated });
});

// ---------------------------------------------------------------
// FAILED DELIVERY -> RESCHEDULE (customer requests a new date)
// ---------------------------------------------------------------
router.post('/:id/reschedule', authenticate, authorize('customer', 'admin'), (req, res) => {
  const { newDate, autoAssign: shouldAutoAssign = true } = req.body;
  if (!newDate) return res.status(400).json({ error: 'newDate is required' });

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (req.user.role === 'customer' && order.customer_id !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  if (order.status !== 'Failed') {
    return res.status(400).json({ error: 'Only orders with status "Failed" can be rescheduled' });
  }

  const previousAgentId = order.assigned_agent_id;

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE orders SET status = 'Rescheduled', scheduled_date = ?, assigned_agent_id = NULL,
       assignment_type = NULL, updated_at = datetime('now') WHERE id = ?`
    ).run(newDate, req.params.id);

    if (previousAgentId) {
      db.prepare(
        `UPDATE delivery_agents SET active_orders_count = MAX(active_orders_count - 1, 0) WHERE id = ?`
      ).run(previousAgentId);
    }

    logStatus(req.params.id, 'Rescheduled', req.user.id, req.user.role, `Rescheduled to ${newDate}`);

    db.prepare(
      `INSERT INTO reschedule_requests (id, order_id, requested_date, previous_agent_id)
       VALUES (?,?,?,?)`
    ).run(uuid(), req.params.id, newDate, previousAgentId);
  });
  tx();

  let updated = getOrderWithZones(req.params.id);

  if (shouldAutoAssign) {
    const best = findBestAgent({ pickupZoneId: updated.pickup_zone_id });
    if (best) {
      assignAgentToOrder(req.params.id, best.id, 'auto', req.user.id, req.user.role);
      const latestReschedule = db
        .prepare(`SELECT id FROM reschedule_requests WHERE order_id = ? ORDER BY created_at DESC LIMIT 1`)
        .get(req.params.id);
      if (latestReschedule) {
        db.prepare(`UPDATE reschedule_requests SET new_agent_id = ? WHERE id = ?`).run(
          best.id,
          latestReschedule.id
        );
      }
      updated = getOrderWithZones(req.params.id);
    }
  }

  const customer = db.prepare('SELECT * FROM users WHERE id = ?').get(updated.customer_id);
  notifyOrderStatusChange(updated, customer, `Rescheduled for ${newDate}`).catch(() => {});

  res.json({ order: updated });
});

module.exports = router;
