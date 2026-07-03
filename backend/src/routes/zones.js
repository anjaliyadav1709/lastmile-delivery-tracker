const express = require('express');
const { v4: uuid } = require('uuid');
const db = require('../db/db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// List zones (any authenticated user - customers need this to see coverage)
router.get('/', authenticate, (req, res) => {
  const zones = db.prepare('SELECT * FROM zones ORDER BY name').all();
  const withAreas = zones.map((z) => ({
    ...z,
    areas: db.prepare('SELECT * FROM zone_areas WHERE zone_id = ?').all(z.id),
  }));
  res.json({ zones: withAreas });
});

// Create zone (admin only)
router.post('/', authenticate, authorize('admin'), (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  const id = uuid();
  try {
    db.prepare('INSERT INTO zones (id, name, description) VALUES (?,?,?)').run(
      id,
      name,
      description || null
    );
  } catch (err) {
    return res.status(409).json({ error: 'Zone name already exists' });
  }
  const zone = db.prepare('SELECT * FROM zones WHERE id = ?').get(id);
  res.status(201).json({ zone });
});

// Assign a pincode/area to a zone (admin only)
router.post('/:zoneId/areas', authenticate, authorize('admin'), (req, res) => {
  const { zoneId } = req.params;
  const { pincode, area_name, city } = req.body;
  if (!pincode) return res.status(400).json({ error: 'pincode is required' });

  const zone = db.prepare('SELECT * FROM zones WHERE id = ?').get(zoneId);
  if (!zone) return res.status(404).json({ error: 'Zone not found' });

  const existing = db.prepare('SELECT * FROM zone_areas WHERE pincode = ?').get(pincode);
  if (existing) {
    // Re-map pincode to a different zone
    db.prepare('UPDATE zone_areas SET zone_id = ?, area_name = ?, city = ? WHERE pincode = ?').run(
      zoneId,
      area_name || existing.area_name,
      city || existing.city,
      pincode
    );
  } else {
    db.prepare(
      'INSERT INTO zone_areas (id, zone_id, pincode, area_name, city) VALUES (?,?,?,?,?)'
    ).run(uuid(), zoneId, pincode, area_name || null, city || null);
  }

  const areas = db.prepare('SELECT * FROM zone_areas WHERE zone_id = ?').all(zoneId);
  res.status(201).json({ areas });
});

router.delete('/areas/:areaId', authenticate, authorize('admin'), (req, res) => {
  db.prepare('DELETE FROM zone_areas WHERE id = ?').run(req.params.areaId);
  res.json({ success: true });
});

module.exports = router;
