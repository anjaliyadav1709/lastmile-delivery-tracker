import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import StatusBadge from '../components/StatusBadge.jsx';

export default function CustomerDashboard() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .listOrders()
      .then((d) => setOrders(d.orders))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <div className="flex-between" style={{ marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>My Orders</h2>
        <Link to="/orders/new">
          <button>+ New Order</button>
        </Link>
      </div>

      {error && <div className="error-box">{error}</div>}
      {loading ? (
        <p className="muted">Loading…</p>
      ) : orders.length === 0 ? (
        <div className="card">
          <p className="muted">No orders yet. Create your first delivery order.</p>
        </div>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Order #</th>
                <th>Route</th>
                <th>Type</th>
                <th>Charge</th>
                <th>Status</th>
                <th>Agent</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>{o.order_number}</td>
                  <td>
                    {o.pickup_zone_name} → {o.drop_zone_name}
                  </td>
                  <td>
                    {o.order_type} / {o.payment_type}
                  </td>
                  <td>₹{o.total_charge.toFixed(2)}</td>
                  <td>
                    <StatusBadge status={o.status} />
                  </td>
                  <td>{o.agent_name || '—'}</td>
                  <td>
                    <Link to={`/orders/${o.id}`}>View</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
