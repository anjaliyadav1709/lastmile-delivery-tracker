# System Design Write-Up — Last-Mile Delivery Tracker

*(~780 words)*

## Rate Calculation Engine

The rate engine (`backend/src/utils/rateEngine.js`) is a pure, side-effect-light function,
`calculateOrderCharge()`, called identically from the price-preview endpoint and the
order-creation endpoint — guaranteeing the customer is never charged something different from
what they previewed. It takes pickup/drop pincodes, package dimensions, actual weight, order
type, and payment type, and returns a full breakdown.

The calculation pipeline is: (1) resolve pickup and drop pincodes to zones via a `zone_areas`
lookup table; (2) classify the shipment as `intra` (same zone) or `inter` (different zones);
(3) compute volumetric weight as `L×B×H / 5000`; (4) take the chargeable weight as the higher of
actual vs. volumetric, floored to the rate card's configured minimum billable weight; (5) fetch
the currently *active* rate card row for the `(order_type, relation)` pair — four independent
cards exist (B2B-intra, B2B-inter, B2C-intra, B2C-inter), all admin-editable with zero hardcoded
numbers in application code; (6) compute `base_price + chargeable_weight × price_per_kg`; (7) if
payment type is COD, add a surcharge computed as `max(flat_fee + declared_value × percent/100,
min_fee)` from a per-order-type COD config table. Every order stores the resolved
`rate_card_id` and the full charge breakdown at creation time, so later rate-card edits never
retroactively change a historical order's price — rate cards are versioned by deactivating the
old row and inserting a new one rather than mutating in place.

## Zone Detection Approach

Zones are admin-defined logical groupings (e.g. "Zone A — South"), and coverage is expressed as
a many-to-one mapping from pincode to zone in `zone_areas`. Detection at order time is a single
indexed lookup (`pincode` is a unique key) — deliberately simple and fast rather than
geo-polygon based, since last-mile pricing in this domain is conventionally zone-tiered by
serviceable pincode, not by continuous geography. If a pincode has no zone mapping, order
creation fails fast with an explicit error rather than guessing a default zone or silently
mispricing the shipment; this pushes admins to keep zone coverage complete as they onboard new
serviceable areas, and gives customers/agents an actionable message ("pincode not yet
serviceable") instead of a wrong price. The same lookup drives both pricing (intra vs. inter)
and, indirectly, agent assignment (agents have a home zone).

## Auto-Assignment Logic

`findBestAgent()` in `autoAssign.js` implements a two-stage ranking rather than a naive
"first available" pick. Stage one filters to agents currently marked `is_available`, then
prefers the subset whose home `zone_id` matches the order's pickup zone — reflecting how
last-mile fleets are actually staffed, with agents servicing a fixed patch rather than roaming
citywide. Stage two ranks that pool by `active_orders_count` ascending (a denormalized counter
on `delivery_agents`, incremented on assignment and decremented on delivery/failure/cancellation
inside the same DB transaction as the status change, so it never drifts out of sync with the
orders table), then breaks ties by Haversine distance from the agent's last-known lat/lng to the
pickup point if coordinates are available. If literally no agent is available in the pickup
zone, the algorithm falls back to the nearest available agent from *any* zone rather than
leaving the order unassignable — availability trumps zone purity, since a slightly
out-of-zone agent is strictly better than no agent. Admins can also bypass this entirely and
manually pick a specific agent, which the API accepts as long as that agent is currently
available.

## Failed Delivery Handling

Status transitions are constrained by an explicit state machine
(`Created → Assigned → Picked Up → In Transit → Out for Delivery → Delivered`, with `Failed`
reachable from any in-transit state and `Rescheduled → Assigned` closing the loop). Agents are
restricted to the legal next states from the order's current status; admins can override to any
status at any time, satisfying the "override any order status" requirement, with every override
explicitly tagged in the audit log as a manual admin action rather than a normal agent
transition. On failure, the order is flagged `Failed` with a stored `failure_reason`, the
customer is emailed, and the *previously assigned* agent's active-order count is decremented so
they immediately become eligible for new work. The customer then submits a reschedule date via
`POST /orders/:id/reschedule`; this atomically moves the order to `Rescheduled`, clears the old
agent assignment, logs a `reschedule_requests` row linking the previous agent and the requested
date, and by default immediately re-invokes the same auto-assignment logic used at order
creation to pick a new agent for the new attempt — closing the loop back to `Assigned` without
manual admin intervention, though an admin can still step in and manually reassign if the
auto-picked agent isn't suitable. Every step in this flow — failure, reschedule, reassignment —
is appended to the single immutable `order_status_history` table, which is the sole source of
truth rendered as the customer-facing tracking timeline.
