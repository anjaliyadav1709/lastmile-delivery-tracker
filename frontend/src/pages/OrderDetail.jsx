import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

const AGENT_TRANSITIONS = {
  Assigned: ['Picked Up'],
  'Picked Up': ['In Transit', 'Failed'],
  'In Transit': ['Out for Delivery', 'Failed'],
  'Out for Delivery': ['Delivered', 'Failed'],
};

const ALL_STATUSES = [
  'Created', 'Assigned', 'Picked Up', 'In Transit', 'Out for Delivery',
  'Delivered', 'Failed', 'Rescheduled', 'Cancelled',
];

export default function OrderDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [order, setOrder] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [agents, setAgents] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const d = await api.getOrder(id);
      setOrder(d.order);
      setTimeline(d.timeline);
    } catch (err) {
      setError(err.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (user.role === 'admin') {
      api.listAgents().then((d) => setAgents(d.agents)).catch(() => {});
    }
  }, [user.role]);

  const withBusy = async (fn) => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await fn();
      setSuccess('Updated successfully.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!order) {
    return error ? <div className="error-box">{error}</div> : <p className="muted">Loading…</p>;
  }

  const agentNextOptions = AGENT_TRANSITIONS[order.status] || [];

  return (
    <div>
      <div className="flex-between">
        <h2 style={{ margin: 0 }}>
          Order {order.order_number} <StatusBadge status={order.status} />
        </h2>
      </div>

      {error && <div className="error-box">{error}</div>}
      {success && <div className="success-box">{success}</div>}

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h4 style={{ marginTop: 0 }}>Shipment Details</h4>
          <table>
            <tbody>
              <tr><td>Customer</td><td>{order.customer_name}</td></tr>
              <tr><td>Pickup</td><td>{order.pickup_address} ({order.pickup_pincode}) — {order.pickup_zone_name}</td></tr>
              <tr><td>Drop</td><td>{order.drop_address} ({order.drop_pincode}) — {order.drop_zone_name}</td></tr>
              <tr><td>Dimensions</td><td>{order.length_cm} × {order.breadth_cm} × {order.height_cm} cm</td></tr>
              <tr><td>Actual / Volumetric / Chargeable</td><td>{order.actual_weight_kg} / {order.volumetric_weight_kg} / {order.chargeable_weight_kg} kg</td></tr>
              <tr><td>Order type / Payment</td><td>{order.order_type} / {order.payment_type}</td></tr>
              <tr><td>Total Charge</td><td>₹{order.total_charge.toFixed(2)}</td></tr>
              <tr><td>Assigned Agent</td><td>{order.agent_name ? `${order.agent_name} (${order.agent_phone || 'n/a'})` : 'Not assigned'}</td></tr>
              {order.status === 'Failed' && order.failure_reason && (
                <tr><td>Failure reason</td><td>{order.failure_reason}</td></tr>
              )}
              {order.scheduled_date && (
                <tr><td>Rescheduled for</td><td>{order.scheduled_date}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="card">
          <h4 style={{ marginTop: 0 }}>Tracking Timeline</h4>
          <ul className="timeline">
            {timeline.map((t) => (
              <li key={t.id}>
                <strong>{t.status}</strong> <span className="muted">— {new Date(t.created_at).toLocaleString()}</span>
                <br />
                <span className="muted">by {t.actor_role}{t.note ? `: ${t.note}` : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* ADMIN ACTIONS */}
      {user.role === 'admin' && (
        <div className="card">
          <h4 style={{ marginTop: 0 }}>Admin Actions</h4>

          {['Created', 'Rescheduled'].includes(order.status) && (
            <div className="flex" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
              <select id="agentSelect" style={{ width: 260, marginBottom: 0 }} defaultValue="">
                <option value="">Manually pick agent…</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id} disabled={!a.is_available}>
                    {a.name} — {a.zone_name || 'no zone'} {a.is_available ? '' : '(unavailable)'}
                  </option>
                ))}
              </select>
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  withBusy(() =>
                    api.assignOrder(order.id, {
                      agentId: document.getElementById('agentSelect').value || null,
                    })
                  )
                }
              >
                Assign Selected Agent
              </button>
              <button
                disabled={busy}
                onClick={() => withBusy(() => api.assignOrder(order.id, { auto: true }))}
              >
                Auto-Assign Nearest Agent
              </button>
            </div>
          )}

          <label>Override status to:</label>
          <div className="flex" style={{ flexWrap: 'wrap' }}>
            <select id="overrideStatus" style={{ width: 220, marginBottom: 0 }}>
              {ALL_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <button
              className="danger"
              disabled={busy}
              onClick={() =>
                withBusy(() =>
                  api.updateOrderStatus(order.id, {
                    status: document.getElementById('overrideStatus').value,
                    note: 'Manual override by admin',
                  })
                )
              }
            >
              Override Status
            </button>
          </div>
        </div>
      )}

      {/* AGENT ACTIONS */}
      {user.role === 'agent' && agentNextOptions.length > 0 && (
        <div className="card">
          <h4 style={{ marginTop: 0 }}>Update Delivery Status</h4>
          <div className="flex" style={{ flexWrap: 'wrap' }}>
            {agentNextOptions.map((s) => (
              <button
                key={s}
                disabled={busy}
                className={s === 'Failed' ? 'danger' : ''}
                onClick={() => {
                  let note = '';
                  if (s === 'Failed') {
                    note = window.prompt('Reason for failed delivery attempt?') || 'Delivery attempt failed';
                  }
                  withBusy(() => api.updateOrderStatus(order.id, { status: s, note, failureReason: note }));
                }}
              >
                Mark {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CUSTOMER RESCHEDULE */}
      {user.role === 'customer' && order.status === 'Failed' && (
        <RescheduleBox orderId={order.id} busy={busy} withBusy={withBusy} />
      )}
    </div>
  );
}

function RescheduleBox({ orderId, busy, withBusy }) {
  const [date, setDate] = useState('');
  return (
    <div className="card">
      <h4 style={{ marginTop: 0 }}>Delivery Failed — Reschedule</h4>
      <p className="muted">Choose a new delivery date. A new agent will be automatically assigned.</p>
      <div className="flex">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 220, marginBottom: 0 }} />
        <button
          disabled={busy || !date}
          onClick={() => withBusy(() => api.rescheduleOrder(orderId, { newDate: date }))}
        >
          Reschedule Delivery
        </button>
      </div>
    </div>
  );
}
