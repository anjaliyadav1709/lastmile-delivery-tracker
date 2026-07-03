const db = require('../db/db');

/**
 * Detects the zone for a given pincode by looking it up in zone_areas.
 * Returns the zone row, or null if the pincode isn't mapped to any zone
 * (admin has not yet configured it).
 */
function detectZoneByPincode(pincode) {
  const area = db
    .prepare('SELECT * FROM zone_areas WHERE pincode = ?')
    .get(String(pincode).trim());
  if (!area) return null;
  return db.prepare('SELECT * FROM zones WHERE id = ?').get(area.zone_id);
}

module.exports = { detectZoneByPincode };
