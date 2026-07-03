-- ============================================================
-- Last-Mile Delivery Tracker - Database Schema (SQLite)
-- ============================================================

PRAGMA foreign_keys = ON;

-- ---------- USERS ----------
-- Single users table with a role flag. Agents have extra fields in delivery_agents.
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,                 -- uuid
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  phone         TEXT,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('customer', 'agent', 'admin')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- ZONES ----------
CREATE TABLE IF NOT EXISTS zones (
  id          TEXT PRIMARY KEY,                   -- uuid
  name        TEXT NOT NULL UNIQUE,                -- e.g. "Zone A - South Delhi"
  description TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Areas (pincodes/localities) mapped to a zone. Zone detection looks up here.
CREATE TABLE IF NOT EXISTS zone_areas (
  id          TEXT PRIMARY KEY,                    -- uuid
  zone_id     TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  pincode     TEXT NOT NULL,
  area_name   TEXT,
  city        TEXT,
  UNIQUE (pincode)
);

-- ---------- RATE CARDS ----------
-- One row per (order_type, relation) e.g. B2B-intra, B2B-inter, B2C-intra, B2C-inter.
-- "relation" = 'intra' (pickup zone == drop zone) or 'inter' (pickup zone != drop zone).
CREATE TABLE IF NOT EXISTS rate_cards (
  id                TEXT PRIMARY KEY,               -- uuid
  order_type        TEXT NOT NULL CHECK (order_type IN ('B2B','B2C')),
  relation          TEXT NOT NULL CHECK (relation IN ('intra','inter')),
  base_price        REAL NOT NULL DEFAULT 0,        -- flat base charge
  price_per_kg      REAL NOT NULL DEFAULT 0,        -- charged per chargeable kg
  min_chargeable_kg REAL NOT NULL DEFAULT 0.5,       -- minimum billable weight
  effective_from    TEXT NOT NULL DEFAULT (datetime('now')),
  is_active         INTEGER NOT NULL DEFAULT 1,     -- allows versioning: old rows kept, deactivated
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (order_type, relation, is_active, effective_from)
);

-- COD surcharge configuration, per order type. Flat + percentage, admin configurable.
CREATE TABLE IF NOT EXISTS cod_surcharge_config (
  id              TEXT PRIMARY KEY,                 -- uuid
  order_type      TEXT NOT NULL UNIQUE CHECK (order_type IN ('B2B','B2C')),
  flat_fee        REAL NOT NULL DEFAULT 0,
  percent_of_value REAL NOT NULL DEFAULT 0,          -- % of declared order value (0 if not used)
  min_fee         REAL NOT NULL DEFAULT 0,
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- DELIVERY AGENTS ----------
CREATE TABLE IF NOT EXISTS delivery_agents (
  id             TEXT PRIMARY KEY,                  -- uuid, also = users.id (1:1)
  user_id        TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  zone_id        TEXT REFERENCES zones(id),          -- home/default zone
  current_lat    REAL,
  current_lng    REAL,
  is_available   INTEGER NOT NULL DEFAULT 1,         -- 1 = free to take new orders
  active_orders_count INTEGER NOT NULL DEFAULT 0,    -- denormalized for fast "least busy" lookup
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- ORDERS ----------
CREATE TABLE IF NOT EXISTS orders (
  id                  TEXT PRIMARY KEY,               -- uuid
  order_number        TEXT NOT NULL UNIQUE,           -- human friendly e.g. LM-100234
  customer_id         TEXT NOT NULL REFERENCES users(id),
  created_by_id       TEXT NOT NULL REFERENCES users(id),   -- customer or admin (admin can create on behalf)

  pickup_address      TEXT NOT NULL,
  pickup_pincode      TEXT NOT NULL,
  drop_address        TEXT NOT NULL,
  drop_pincode        TEXT NOT NULL,

  pickup_zone_id      TEXT REFERENCES zones(id),
  drop_zone_id        TEXT REFERENCES zones(id),

  length_cm           REAL NOT NULL,
  breadth_cm          REAL NOT NULL,
  height_cm           REAL NOT NULL,
  actual_weight_kg     REAL NOT NULL,
  volumetric_weight_kg REAL NOT NULL,
  chargeable_weight_kg REAL NOT NULL,

  order_type          TEXT NOT NULL CHECK (order_type IN ('B2B','B2C')),
  payment_type        TEXT NOT NULL CHECK (payment_type IN ('Prepaid','COD')),
  declared_value      REAL NOT NULL DEFAULT 0,

  rate_card_id        TEXT REFERENCES rate_cards(id),
  base_charge         REAL NOT NULL DEFAULT 0,
  weight_charge        REAL NOT NULL DEFAULT 0,
  cod_surcharge        REAL NOT NULL DEFAULT 0,
  total_charge          REAL NOT NULL DEFAULT 0,

  status               TEXT NOT NULL DEFAULT 'Created'
                        CHECK (status IN (
                          'Created','Assigned','Picked Up','In Transit',
                          'Out for Delivery','Delivered','Failed','Rescheduled','Cancelled'
                        )),

  assigned_agent_id    TEXT REFERENCES delivery_agents(id),
  assignment_type      TEXT CHECK (assignment_type IN ('auto','manual')),

  scheduled_date       TEXT,                          -- reschedule target date (nullable)
  failure_reason        TEXT,

  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at             TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_agent ON orders(assigned_agent_id);
CREATE INDEX IF NOT EXISTS idx_orders_zones ON orders(pickup_zone_id, drop_zone_id);

-- ---------- IMMUTABLE ORDER STATUS HISTORY ----------
-- Append-only log. Never updated or deleted - the single source of truth for the tracking timeline.
CREATE TABLE IF NOT EXISTS order_status_history (
  id           TEXT PRIMARY KEY,                     -- uuid
  order_id     TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status       TEXT NOT NULL,
  note         TEXT,
  actor_id     TEXT REFERENCES users(id),             -- who made the change
  actor_role   TEXT NOT NULL,                          -- customer / agent / admin / system
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_history_order ON order_status_history(order_id, created_at);

-- ---------- RESCHEDULE REQUESTS ----------
CREATE TABLE IF NOT EXISTS reschedule_requests (
  id               TEXT PRIMARY KEY,                  -- uuid
  order_id         TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  requested_date   TEXT NOT NULL,
  previous_agent_id TEXT REFERENCES delivery_agents(id),
  new_agent_id      TEXT REFERENCES delivery_agents(id),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- NOTIFICATIONS LOG ----------
CREATE TABLE IF NOT EXISTS notifications (
  id          TEXT PRIMARY KEY,                       -- uuid
  order_id    TEXT REFERENCES orders(id) ON DELETE CASCADE,
  user_id     TEXT REFERENCES users(id),
  channel     TEXT NOT NULL DEFAULT 'email',
  subject     TEXT,
  body        TEXT,
  status      TEXT NOT NULL DEFAULT 'sent',            -- sent / failed / logged
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
