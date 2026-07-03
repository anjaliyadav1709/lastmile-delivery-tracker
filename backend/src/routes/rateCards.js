const express = require('express');
const { v4: uuid } = require('uuid');
const db = require('../db/db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// List active rate cards + COD config (any authenticated user, useful for a pricing preview page)
router.get('/', authenticate, (req, res) => {
  const rateCards = db
    .prepare('SELECT * FROM rate_cards WHERE is_active = 1 ORDER BY order_type, relation')
    .all();
  const codConfig = db.prepare('SELECT * FROM cod_surcharge_config').all();
  res.json({ rateCards, codConfig });
});

// Create/replace a rate card (admin only). Deactivates the previous active card
// for the same (order_type, relation) so history is preserved, not overwritten.
router.post('/', authenticate, authorize('admin'), (req, res) => {
  const { order_type, relation, base_price, price_per_kg, min_chargeable_kg } = req.body;

  if (!['B2B', 'B2C'].includes(order_type)) {
    return res.status(400).json({ error: 'order_type must be B2B or B2C' });
  }
  if (!['intra', 'inter'].includes(relation)) {
    return res.status(400).json({ error: 'relation must be intra or inter' });
  }

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE rate_cards SET is_active = 0
       WHERE order_type = ? AND relation = ? AND is_active = 1`
    ).run(order_type, relation);

    const id = uuid();
    db.prepare(
      `INSERT INTO rate_cards (id, order_type, relation, base_price, price_per_kg, min_chargeable_kg)
       VALUES (?,?,?,?,?,?)`
    ).run(
      id,
      order_type,
      relation,
      Number(base_price) || 0,
      Number(price_per_kg) || 0,
      Number(min_chargeable_kg) || 0.5
    );
    return id;
  });

  const id = tx();
  const rateCard = db.prepare('SELECT * FROM rate_cards WHERE id = ?').get(id);
  res.status(201).json({ rateCard });
});

// Upsert COD surcharge config for an order type (admin only)
router.put('/cod-config/:orderType', authenticate, authorize('admin'), (req, res) => {
  const { orderType } = req.params;
  const { flat_fee, percent_of_value, min_fee } = req.body;

  if (!['B2B', 'B2C'].includes(orderType)) {
    return res.status(400).json({ error: 'orderType must be B2B or B2C' });
  }

  const existing = db.prepare('SELECT * FROM cod_surcharge_config WHERE order_type = ?').get(orderType);
  if (existing) {
    db.prepare(
      `UPDATE cod_surcharge_config SET flat_fee=?, percent_of_value=?, min_fee=?, updated_at=datetime('now')
       WHERE order_type = ?`
    ).run(Number(flat_fee) || 0, Number(percent_of_value) || 0, Number(min_fee) || 0, orderType);
  } else {
    db.prepare(
      `INSERT INTO cod_surcharge_config (id, order_type, flat_fee, percent_of_value, min_fee)
       VALUES (?,?,?,?,?)`
    ).run(uuid(), orderType, Number(flat_fee) || 0, Number(percent_of_value) || 0, Number(min_fee) || 0);
  }

  const config = db.prepare('SELECT * FROM cod_surcharge_config WHERE order_type = ?').get(orderType);
  res.json({ config });
});

module.exports = router;
