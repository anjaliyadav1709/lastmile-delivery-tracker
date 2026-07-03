/**
 * Seed script - creates an initial admin user, two sample zones with pincodes,
 * default rate cards (B2B/B2C x intra/inter), COD surcharge config, and a
 * couple of delivery agents. Safe to re-run (uses INSERT OR IGNORE where sensible).
 *
 * Usage: npm run seed
 */
const { v4: uuid } = require('uuid');
const bcrypt = require('bcryptjs');
const db = require('./db');

function upsertUser({ name, email, phone, password, role }) {
  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (existing) return existing;
  const id = uuid();
  const password_hash = bcrypt.hashSync(password, 10);
  db.prepare(
    `INSERT INTO users (id, name, email, phone, password_hash, role) VALUES (?,?,?,?,?,?)`
  ).run(id, name, email, phone, password_hash, role);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

function upsertZone(name, description) {
  const existing = db.prepare('SELECT * FROM zones WHERE name = ?').get(name);
  if (existing) return existing;
  const id = uuid();
  db.prepare('INSERT INTO zones (id, name, description) VALUES (?,?,?)').run(id, name, description);
  return db.prepare('SELECT * FROM zones WHERE id = ?').get(id);
}

function upsertArea(zoneId, pincode, area_name, city) {
  const existing = db.prepare('SELECT * FROM zone_areas WHERE pincode = ?').get(pincode);
  if (existing) return existing;
  const id = uuid();
  db.prepare(
    'INSERT INTO zone_areas (id, zone_id, pincode, area_name, city) VALUES (?,?,?,?,?)'
  ).run(id, zoneId, pincode, area_name, city);
}

function upsertRateCard(order_type, relation, base_price, price_per_kg, min_chargeable_kg) {
  const existing = db
    .prepare('SELECT * FROM rate_cards WHERE order_type=? AND relation=? AND is_active=1')
    .get(order_type, relation);
  if (existing) return existing;
  const id = uuid();
  db.prepare(
    `INSERT INTO rate_cards (id, order_type, relation, base_price, price_per_kg, min_chargeable_kg)
     VALUES (?,?,?,?,?,?)`
  ).run(id, order_type, relation, base_price, price_per_kg, min_chargeable_kg);
}

function upsertCod(order_type, flat_fee, percent_of_value, min_fee) {
  const existing = db.prepare('SELECT * FROM cod_surcharge_config WHERE order_type=?').get(order_type);
  if (existing) return existing;
  const id = uuid();
  db.prepare(
    `INSERT INTO cod_surcharge_config (id, order_type, flat_fee, percent_of_value, min_fee)
     VALUES (?,?,?,?,?)`
  ).run(id, order_type, flat_fee, percent_of_value, min_fee);
}

function upsertAgent(userId, zoneId, lat, lng) {
  const existing = db.prepare('SELECT * FROM delivery_agents WHERE user_id=?').get(userId);
  if (existing) return existing;
  const id = uuid();
  db.prepare(
    `INSERT INTO delivery_agents (id, user_id, zone_id, current_lat, current_lng, is_available)
     VALUES (?,?,?,?,?,1)`
  ).run(id, userId, zoneId, lat, lng);
}

// ---- Run seed ----
const admin = upsertUser({
  name: 'Admin',
  email: 'admin@lastmile.test',
  phone: '9999900000',
  password: 'Admin@123',
  role: 'admin',
});

const zoneA = upsertZone('Zone A - South', 'Southern metro area');
const zoneB = upsertZone('Zone B - North', 'Northern metro area');

upsertArea(zoneA.id, '110001', 'Connaught Place', 'Delhi');
upsertArea(zoneA.id, '110016', 'Hauz Khas', 'Delhi');
upsertArea(zoneB.id, '110034', 'Model Town', 'Delhi');
upsertArea(zoneB.id, '110088', 'Rohini', 'Delhi');

// Rate cards: base_price, price_per_kg, min_chargeable_kg
upsertRateCard('B2C', 'intra', 30, 15, 0.5);
upsertRateCard('B2C', 'inter', 50, 20, 0.5);
upsertRateCard('B2B', 'intra', 20, 10, 1.0);
upsertRateCard('B2B', 'inter', 40, 14, 1.0);

upsertCod('B2C', 15, 1.5, 15);
upsertCod('B2B', 10, 1.0, 10);

const agent1User = upsertUser({
  name: 'Agent Rakesh',
  email: 'agent1@lastmile.test',
  phone: '9888800001',
  password: 'Agent@123',
  role: 'agent',
});
const agent2User = upsertUser({
  name: 'Agent Sunita',
  email: 'agent2@lastmile.test',
  phone: '9888800002',
  password: 'Agent@123',
  role: 'agent',
});

upsertAgent(agent1User.id, zoneA.id, 28.6139, 77.209);
upsertAgent(agent2User.id, zoneB.id, 28.7041, 77.1025);

const customer = upsertUser({
  name: 'Demo Customer',
  email: 'customer@lastmile.test',
  phone: '9777700000',
  password: 'Customer@123',
  role: 'customer',
});

console.log('Seed complete.');
console.log('Admin login   : admin@lastmile.test / Admin@123');
console.log('Agent login   : agent1@lastmile.test / Agent@123 (Zone A)');
console.log('Agent login   : agent2@lastmile.test / Agent@123 (Zone B)');
console.log('Customer login: customer@lastmile.test / Customer@123');
console.log('Sample pincodes -> Zone A: 110001, 110016 | Zone B: 110034, 110088');
