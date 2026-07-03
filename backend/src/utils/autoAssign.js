const db = require('../db/db');

/**
 * Haversine distance in km between two lat/lng points.
 */
function distanceKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some((v) => v === null || v === undefined)) return Infinity;
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Finds the best available agent for a pickup.
 *
 * Strategy:
 *  1. Candidate pool = agents where is_available = 1
 *  2. Prefer agents whose home zone matches the pickup zone (zone-first assignment,
 *     since last-mile agents typically service a fixed zone)
 *  3. Within the pool, rank by:
 *       a. current active_orders_count (ascending - least busy first)
 *       b. geographic distance to pickup lat/lng if available (ascending)
 *  4. If no agent is available in the pickup zone, fall back to the nearest
 *     available agent from any zone.
 *
 * Returns the chosen delivery_agents row, or null if no agent is available at all.
 */
function findBestAgent({ pickupZoneId, pickupLat = null, pickupLng = null }) {
  const allAvailable = db
    .prepare(`SELECT * FROM delivery_agents WHERE is_available = 1`)
    .all();

  if (allAvailable.length === 0) return null;

  const rank = (agent) => {
    const dist = pickupLat != null && pickupLng != null
      ? distanceKm(pickupLat, pickupLng, agent.current_lat, agent.current_lng)
      : 0;
    return { agent, dist };
  };

  const sameZone = allAvailable.filter((a) => a.zone_id === pickupZoneId);
  const pool = sameZone.length > 0 ? sameZone : allAvailable;

  const ranked = pool
    .map(rank)
    .sort((a, b) => {
      if (a.agent.active_orders_count !== b.agent.active_orders_count) {
        return a.agent.active_orders_count - b.agent.active_orders_count;
      }
      return a.dist - b.dist;
    });

  return ranked[0].agent;
}

module.exports = { findBestAgent, distanceKm };
