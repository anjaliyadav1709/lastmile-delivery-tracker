import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import StatusBadge from '../components/StatusBadge.jsx';

export default function AgentDashboard() {
  const [orders, setOrders] = useState([]);
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    api.listOrders().then((d) => setOrders(d.orders)).catch((err) => setError(err.message));
    api.myAgentProfile().then((d) => setProfile(d.agent)).catch(() => {});
  };

  useEffect(load, []);

  const toggleAvailability = async () => {
    setBusy(true);
    try {
      await api.updateAgent(profile.id, { is_available: !profile.is_available });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const active = orders.filter((o) => !['Delivered', 'Failed', 'Cancelled'].includes(o.status));
  const past = orders.filter((o) => ['Delivered', 'Failed', 'Cancelled'].includes(o.status));

  return (
    <div>
      <div className="flex-between" style={{ marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>My Deliveries</h2>
        {profile && (
          <div className="flex">
            <span className="muted">
              Active orders: {profile.active_orders_count} · Status:{' '}
              <strong style={{ color: profile.is_available ? '#166534' : '#991b1b' }}>
                {profile.is_available ? 'Available' : 'Unavailable'}
              </strong>
            </span>
            <button className="secondary" disabled={busy} onClick={toggleAvailability}>
              {profile.is_available ? 'Go Offline' : 'Go Online'}
            </button>
          </div>
        )}
      </div>

      {error && <div className="error-box">{error}</div>}

      <div className="card">
        <h4 style={{ marginTop: 0 }}>Active ({active.length})</h4>
        {active.length === 0 ? (
          <p className="muted">No active deliveries assigned.</p>
        ) : (
          <OrderTable orders={active} />
        )}
      </div>

      <div className="card">
        <h4 style={{ marginTop: 0 }}>History ({past.length})</h4>
        {past.length === 0 ? <p className="muted">No completed deliveries yet.</p> : <OrderTable orders={past} />}
      </div>
    </div>
  );
}

function OrderTable({ orders }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Order #</th>
          <th>Route</th>
          <th>Status</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {orders.map((o) => (
          <tr key={o.id}>
            <td>{o.order_number}</td>
            <td>{o.pickup_zone_name} → {o.drop_zone_name}</td>
            <td><StatusBadge status={o.status} /></td>
            <td><Link to={`/orders/${o.id}`}>View</Link></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
