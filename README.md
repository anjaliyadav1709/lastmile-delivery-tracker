# Last-Mile Delivery Tracker
<<<<<<< HEAD
## 🔗 Live Demo
=======
 ## 🔗 Live Demo
>>>>>>> 3659bbbea08e3a94cc5635e65119f0efcecf5691
   - **Hosted App:** https://lastmile-frontend-bo8b.onrender.com
   - **Demo Logins:**
     - Admin: `admin@lastmile.test` / `Admin@123`
     - Agent: `agent1@lastmile.test` / `Agent@123`
     - Customer: `customer@lastmile.test` / `Customer@123`
<<<<<<< HEAD
     
=======

>>>>>>> 3659bbbea08e3a94cc5635e65119f0efcecf5691
A full-stack delivery management platform: customers and admins create orders with
auto-calculated charges, agents get assigned intelligently (auto or manual), and
customers are notified by email at every status change.

**Stack:** Node.js/Express + SQLite (`better-sqlite3`) on the backend, React (Vite) on the
frontend, JWT-based role auth (`customer` / `agent` / `admin`).

---

## 1. Project Structure

```
lastmile-delivery-tracker/
├── backend/
│   ├── src/
│   │   ├── db/            # schema.sql, db.js (connection + auto-migrate), seed.js
│   │   ├── middleware/     # auth.js (JWT verify + role guard)
│   │   ├── utils/          # rateEngine.js, zoneDetection.js, autoAssign.js, notify.js
│   │   ├── routes/         # auth, zones, rateCards, agents, orders, admin
│   │   └── server.js
│   ├── package.json
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── pages/          # Login, Register, CustomerDashboard, NewOrder, OrderDetail,
│   │   │                    # AgentDashboard, AdminDashboard
│   │   ├── components/     # Layout, StatusBadge
│   │   ├── api.js          # fetch wrapper for the backend API
│   │   └── App.jsx
│   ├── package.json
│   └── .env.example
└── SYSTEM_DESIGN.md
```

---

## 2. Local Setup

### Prerequisites
- Node.js 18+ and npm

### Backend

```bash
cd backend
cp .env.example .env      # edit JWT_SECRET and (optionally) SMTP_* values
npm install
npm run seed               # creates zones, rate cards, agents, admin & demo customer
npm run dev                 # starts API on http://localhost:4000
```

The SQLite database file is created automatically at `backend/data/delivery.db` on first run
(schema is applied idempotently on every boot, so it's safe to restart).

**Seeded demo accounts** (see console output of `npm run seed` for the full list):

| Role     | Email                  | Password      |
|----------|-------------------------|---------------|
| Admin    | admin@lastmile.test     | Admin@123     |
| Agent    | agent1@lastmile.test    | Agent@123     |
| Agent    | agent2@lastmile.test    | Agent@123     |
| Customer | customer@lastmile.test  | Customer@123  |

Seeded pincodes: `110001`, `110016` → Zone A (South); `110034`, `110088` → Zone B (North).
Use these when testing order creation, or add your own via the Admin → Zones tab.

### Frontend

```bash
cd frontend
cp .env.example .env       # point VITE_API_BASE_URL at your backend
npm install
npm run dev                 # starts app on http://localhost:5173
```

Open http://localhost:5173 and log in with any of the seeded accounts above.

### Email notifications

Notifications are sent via SMTP (`nodemailer`) if `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS`
are set in `backend/.env`. Any free-tier provider works — e.g. an
[Ethereal](https://ethereal.email/) test inbox, Gmail with an App Password, or Brevo/Sendinblue's
free SMTP relay. If SMTP isn't configured, every notification is still recorded in the
`notifications` table and printed to the backend console, so the flow is fully testable without
setting up email.

---

## 3. Deployment

The backend is a stateless Express app that persists to a local SQLite file, so it deploys
cleanly to **Render** or **Railway** (both support persistent disks); Vercel's serverless
functions don't support a writable local file well, so Render/Railway is recommended for the
API. The frontend (static Vite build) deploys to **Vercel**, **Netlify**, or the same
Render/Railway project as a static site.

**Backend (Render/Railway):**
1. Push this repo to GitHub.
2. Create a new Web Service pointing at `backend/`.
3. Build command: `npm install`. Start command: `npm start`.
4. Add a persistent disk mounted at `backend/data` (so the SQLite file survives restarts).
5. Set environment variables from `.env.example` (`JWT_SECRET`, `SMTP_*`, `FRONTEND_ORIGIN`
   set to your deployed frontend URL).
6. After first deploy, run `npm run seed` once via the platform's shell/console to create the
   admin account and reference data.

**Frontend (Vercel/Netlify):**
1. Create a new project pointing at `frontend/`.
2. Build command: `npm run build`. Output directory: `dist`.
3. Set `VITE_API_BASE_URL` to your deployed backend's `/api` URL.

> Note: this sandboxed build environment has no outbound network access, so the app could not
> be deployed or `npm install`-tested from here. The steps above are everything needed to get
> it live once you run them from your own machine/CI.

---

## 4. Database Schema

See `backend/src/db/schema.sql` for the authoritative, commented DDL. Summary:

| Table | Purpose |
|---|---|
| `users` | All accounts (customer/agent/admin) with role flag and hashed password |
| `zones` | Named delivery zones configured by admin |
| `zone_areas` | Pincode → zone mapping used for zone detection |
| `rate_cards` | Versioned rate cards keyed by `(order_type, relation)`, `relation ∈ {intra, inter}`. Old rows are deactivated (`is_active=0`) rather than deleted when updated, preserving pricing history |
| `cod_surcharge_config` | Per-order-type COD surcharge rules (flat fee, % of value, minimum fee) |
| `delivery_agents` | Agent profile: home zone, current lat/lng, availability, denormalized `active_orders_count` for fast least-busy lookups |
| `orders` | The order record itself, including the full computed charge breakdown and current status |
| `order_status_history` | **Append-only, immutable** log of every status transition (status, actor, role, timestamp, note). Never updated or deleted — this is the source of truth for the tracking timeline and satisfies the "immutable tracking history" requirement |
| `reschedule_requests` | One row per failed-delivery reschedule, linking the previous and newly-assigned agent |
| `notifications` | Audit log of every notification attempt (sent/failed/logged) |

Role-based auth is enforced both at the DB level (a `CHECK` constraint on `users.role`) and at
the API level (`middleware/auth.js` → `authorize(...roles)` guards every route).

---

## 5. Rate Calculation Engine

Implemented in `backend/src/utils/rateEngine.js`, invoked both by `POST /api/orders/quote`
(preview) and `POST /api/orders` (order creation), so the customer always sees the exact price
they'll be charged before confirming.

**Steps, in order:**

1. **Zone detection** (`zoneDetection.js`): look up `pickup_pincode` and `drop_pincode` in
   `zone_areas` to resolve each to a `zone_id`. If a pincode isn't mapped, the request fails
   fast with a clear error rather than silently defaulting.
2. **Relation**: `intra` if pickup zone === drop zone, else `inter`.
3. **Volumetric weight**: `(L × B × H in cm) ÷ 5000`, per the spec.
4. **Chargeable weight**: `max(actual_weight_kg, volumetric_weight_kg)`, then floored up to the
   rate card's configured `min_chargeable_kg` (e.g. a minimum 0.5 kg billing floor).
5. **Rate card lookup**: the currently active row in `rate_cards` for
   `(order_type, relation)` — separate cards exist for B2B-intra, B2B-inter, B2C-intra,
   B2C-inter, all admin-configurable with no hardcoded values.
6. **Charge = base_price + (chargeable_weight_kg × price_per_kg)**.
7. **COD surcharge** (only if `payment_type = 'COD'`): `max(flat_fee + declared_value × percent_of_value / 100, min_fee)`,
   looked up per `order_type` from `cod_surcharge_config`.
8. **Total = base + weight charge + COD surcharge**, rounded to 2 decimals.

Updating a rate card doesn't overwrite history: the admin "Add / Update Rate Card" action
deactivates the previous active row for that `(order_type, relation)` pair and inserts a new
one, so past orders keep referencing the rate card that was active when they were priced
(`orders.rate_card_id`).

---

## 6. Auto-Assignment Logic

Implemented in `backend/src/utils/autoAssign.js` (`findBestAgent`), used on order creation
(if `autoAssign: true`), on manual "Auto-Assign" from the admin console, and automatically after
a customer reschedules a failed delivery.

1. Candidate pool = all agents with `is_available = 1`.
2. Prefer agents whose `zone_id` matches the order's pickup zone (agents primarily service a
   home zone in last-mile operations).
3. Rank the pool by `active_orders_count` ascending (least-busy agents first) — this is
   denormalized on `delivery_agents` and incremented/decremented transactionally on every
   assignment/completion so the lookup is O(available agents), not O(orders).
4. Tie-break by Haversine distance from the agent's `current_lat/lng` to the pickup location
   (if coordinates are available).
5. If no agent is available in the pickup zone, fall back to the nearest available agent
   from any zone, so an order is never stuck unassigned purely because of zone staffing gaps.
6. Returns `null` if literally no agent is available, which the API surfaces as a 409 so the
   admin can retry once an agent comes online.

Manual assignment (`admin` picks a specific agent) is also supported and simply skips this
ranking.

---

## 7. Order Status Lifecycle & Failed-Delivery Flow

```
Created → Assigned → Picked Up → In Transit → Out for Delivery → Delivered
                                     ↓               ↓
                                   Failed  ───────────┘
                                     ↓
                               Rescheduled → Assigned (new agent) → …
```

- Agents can only move an order along the **valid transitions** enforced in
  `orders.js` (`VALID_TRANSITIONS`); an out-of-order transition returns `400` with the list of
  allowed next statuses.
- **Admins can override to any status at any time** (per the spec's "override any order
  status"), bypassing the transition table — every override is still logged to
  `order_status_history` with `note: "Manual override by admin"`.
- On `Failed`, the failure reason is stored on the order (`failure_reason`) and the customer is
  emailed. The customer can then call `POST /orders/:id/reschedule` with a `newDate`; this:
  1. Sets status to `Rescheduled`, clears the previous agent assignment, and decrements that
     agent's `active_orders_count`.
  2. Records a `reschedule_requests` row (previous agent, requested date).
  3. Immediately re-runs auto-assignment for a new agent (unless `autoAssign: false` is passed),
     moving the order to `Assigned` again.
- Every single transition — including the initial `Created` and every admin override — is
  appended to `order_status_history` with `(status, actor_id, actor_role, note, timestamp)` and
  that table is never updated or deleted, giving a fully immutable audit trail that also powers
  the customer-facing tracking timeline.

---

## 8. API Documentation

Base URL: `http://localhost:4000/api`. All routes except `/auth/register` and `/auth/login`
require `Authorization: Bearer <token>`.

### Auth
| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/auth/register` | public | Customer self-registration |
| POST | `/auth/login` | public | Returns `{ user, token }` |
| GET | `/auth/me` | any | Current user profile |

### Zones
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/zones` | any | List zones with mapped pincodes |
| POST | `/zones` | admin | Create a zone |
| POST | `/zones/:zoneId/areas` | admin | Map a pincode to a zone |
| DELETE | `/zones/areas/:areaId` | admin | Remove a pincode mapping |

### Rate Cards
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/rate-cards` | any | Active rate cards + COD config |
| POST | `/rate-cards` | admin | Add/replace a rate card for `(order_type, relation)` |
| PUT | `/rate-cards/cod-config/:orderType` | admin | Upsert COD surcharge config |

### Agents
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/agents` | admin | List all agents |
| POST | `/agents` | admin | Create a new agent (user + profile) |
| PATCH | `/agents/:id` | admin, agent (self) | Update availability/location/zone |
| GET | `/agents/me/profile` | agent | The logged-in agent's own profile |

### Orders
| Method | Path | Role | Description |
|---|---|---|---|
| POST | `/orders/quote` | any | Price preview without creating an order |
| POST | `/orders` | customer, admin | Create an order (admin may set `customerId`) |
| GET | `/orders` | any (scoped) | List orders — customers see their own, agents see assigned, admins see all; supports `?status=&zoneId=&agentId=` |
| GET | `/orders/:id` | any (scoped) | Order + full immutable timeline |
| POST | `/orders/:id/assign` | admin | `{ agentId }` for manual, or `{ auto: true }` |
| POST | `/orders/:id/status` | agent, admin | `{ status, note }`; admin can override any status |
| POST | `/orders/:id/reschedule` | customer, admin | `{ newDate, autoAssign? }` — only valid on `Failed` orders |

### Admin
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/admin/customers` | admin | List customers (for "create on behalf of") |
| POST | `/admin/users` | admin | Create any-role user |
| GET | `/admin/dashboard-summary` | admin | Order counts by status, agent/customer totals |

---

## 9. What's Implemented vs. Deliberately Simplified

- **Implemented in full:** zone-based rate engine (volumetric weight, B2B/B2C, intra/inter,
  COD surcharge, all admin-configurable), auto + manual agent assignment with least-busy +
  distance ranking, immutable append-only status history, failed-delivery → reschedule → 
  re-assignment flow, role-based auth for customer/agent/admin, email notifications on every
  status change (with console fallback + audit log).
- **Simplified for scope:** agent location is a static lat/lng set by the agent or admin rather
  than live GPS tracking; SMS notifications are stubbed as a documented extension point (the
  `notify.js` module is structured so an SMS provider can be added alongside the existing email
  path without touching calling code).
   "Add live demo link"
