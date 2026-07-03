import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import StatusBadge from '../components/StatusBadge.jsx';

const TABS = ['Overview', 'Orders', 'Zones', 'Rate Cards', 'Agents'];

export default function AdminDashboard() {
  const [tab, setTab] = useState('Overview');

  return (
    <div>
      <h2>Admin Console</h2>
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'Overview' && <Overview />}
      {tab === 'Orders' && <OrdersTab />}
      {tab === 'Zones' && <ZonesTab />}
      {tab === 'Rate Cards' && <RateCardsTab />}
      {tab === 'Agents' && <AgentsTab />}
    </div>
  );
}

function Overview() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.dashboardSummary().then(setSummary).catch((err) => setError(err.message));
  }, []);

  if (error) return <div className="error-box">{error}</div>;
  if (!summary) return <p className="muted">Loading…</p>;

  return (
    <div>
      <div className="grid grid-3">
        <div className="card"><div className="muted">Total Orders</div><h2 style={{ margin: '6px 0' }}>{summary.totalOrders}</h2></div>
        <div className="card"><div className="muted">Agents (available)</div><h2 style={{ margin: '6px 0' }}>{summary.totalAgents} ({summary.availableAgents})</h2></div>
        <div className="card"><div className="muted">Customers</div><h2 style={{ margin: '6px 0' }}>{summary.totalCustomers}</h2></div>
      </div>
      <div className="card">
        <h4 style={{ marginTop: 0 }}>Orders by Status</h4>
        <table>
          <thead><tr><th>Status</th><th>Count</th></tr></thead>
          <tbody>
            {summary.byStatus.map((s) => (
              <tr key={s.status}><td><StatusBadge status={s.status} /></td><td>{s.count}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <Link to="/orders/new"><button>+ Create Order on Behalf of Customer</button></Link>
    </div>
  );
}

function OrdersTab() {
  const [orders, setOrders] = useState([]);
  const [zones, setZones] = useState([]);
  const [agents, setAgents] = useState([]);
  const [filters, setFilters] = useState({ status: '', zoneId: '', agentId: '' });
  const [error, setError] = useState('');

  const load = () => {
    const params = {};
    Object.entries(filters).forEach(([k, v]) => { if (v) params[k] = v; });
    api.listOrders(params).then((d) => setOrders(d.orders)).catch((err) => setError(err.message));
  };

  useEffect(load, [filters]);
  useEffect(() => {
    api.listZones().then((d) => setZones(d.zones)).catch(() => {});
    api.listAgents().then((d) => setAgents(d.agents)).catch(() => {});
  }, []);

  return (
    <div>
      <div className="card">
        <div className="grid grid-3">
          <div>
            <label>Status</label>
            <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
              <option value="">All</option>
              {['Created','Assigned','Picked Up','In Transit','Out for Delivery','Delivered','Failed','Rescheduled','Cancelled'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label>Zone</label>
            <select value={filters.zoneId} onChange={(e) => setFilters({ ...filters, zoneId: e.target.value })}>
              <option value="">All</option>
              {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
            </select>
          </div>
          <div>
            <label>Agent</label>
            <select value={filters.agentId} onChange={(e) => setFilters({ ...filters, agentId: e.target.value })}>
              <option value="">All</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        </div>
      </div>

      {error && <div className="error-box">{error}</div>}

      <div className="card">
        <table>
          <thead>
            <tr><th>Order #</th><th>Customer</th><th>Route</th><th>Status</th><th>Agent</th><th></th></tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>{o.order_number}</td>
                <td>{o.customer_name}</td>
                <td>{o.pickup_zone_name} → {o.drop_zone_name}</td>
                <td><StatusBadge status={o.status} /></td>
                <td>{o.agent_name || '—'}</td>
                <td><Link to={`/orders/${o.id}`}>View</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
        {orders.length === 0 && <p className="muted">No orders match these filters.</p>}
      </div>
    </div>
  );
}

function ZonesTab() {
  const [zones, setZones] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [newZone, setNewZone] = useState({ name: '', description: '' });
  const [areaForm, setAreaForm] = useState({});

  const load = () => api.listZones().then((d) => setZones(d.zones)).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);

  const createZone = async (e) => {
    e.preventDefault();
    setError(''); setSuccess('');
    try {
      await api.createZone(newZone);
      setNewZone({ name: '', description: '' });
      setSuccess('Zone created.');
      load();
    } catch (err) { setError(err.message); }
  };

  const addArea = async (zoneId) => {
    const data = areaForm[zoneId] || {};
    if (!data.pincode) return;
    setError(''); setSuccess('');
    try {
      await api.addArea(zoneId, data);
      setAreaForm({ ...areaForm, [zoneId]: { pincode: '', area_name: '', city: '' } });
      setSuccess('Pincode mapped.');
      load();
    } catch (err) { setError(err.message); }
  };

  const removeArea = async (areaId) => {
    try { await api.deleteArea(areaId); load(); } catch (err) { setError(err.message); }
  };

  return (
    <div>
      {error && <div className="error-box">{error}</div>}
      {success && <div className="success-box">{success}</div>}

      <div className="card">
        <h4 style={{ marginTop: 0 }}>Create Zone</h4>
        <form onSubmit={createZone} className="grid grid-2">
          <input placeholder="Zone name" value={newZone.name} onChange={(e) => setNewZone({ ...newZone, name: e.target.value })} required />
          <input placeholder="Description" value={newZone.description} onChange={(e) => setNewZone({ ...newZone, description: e.target.value })} />
          <button type="submit">Create Zone</button>
        </form>
      </div>

      {zones.map((z) => (
        <div className="card" key={z.id}>
          <h4 style={{ marginTop: 0 }}>{z.name}</h4>
          <p className="muted">{z.description}</p>
          <table>
            <thead><tr><th>Pincode</th><th>Area</th><th>City</th><th></th></tr></thead>
            <tbody>
              {z.areas.map((a) => (
                <tr key={a.id}>
                  <td>{a.pincode}</td><td>{a.area_name}</td><td>{a.city}</td>
                  <td><button className="danger" onClick={() => removeArea(a.id)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex" style={{ marginTop: 10, flexWrap: 'wrap' }}>
            <input
              placeholder="Pincode"
              style={{ width: 120, marginBottom: 0 }}
              value={areaForm[z.id]?.pincode || ''}
              onChange={(e) => setAreaForm({ ...areaForm, [z.id]: { ...areaForm[z.id], pincode: e.target.value } })}
            />
            <input
              placeholder="Area name"
              style={{ width: 160, marginBottom: 0 }}
              value={areaForm[z.id]?.area_name || ''}
              onChange={(e) => setAreaForm({ ...areaForm, [z.id]: { ...areaForm[z.id], area_name: e.target.value } })}
            />
            <input
              placeholder="City"
              style={{ width: 140, marginBottom: 0 }}
              value={areaForm[z.id]?.city || ''}
              onChange={(e) => setAreaForm({ ...areaForm, [z.id]: { ...areaForm[z.id], city: e.target.value } })}
            />
            <button className="secondary" onClick={() => addArea(z.id)}>Map Pincode</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function RateCardsTab() {
  const [rateCards, setRateCards] = useState([]);
  const [codConfig, setCodConfig] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState({ order_type: 'B2C', relation: 'intra', base_price: '', price_per_kg: '', min_chargeable_kg: '0.5' });
  const [codForm, setCodForm] = useState({ B2B: {}, B2C: {} });

  const load = () => api.listRateCards().then((d) => { setRateCards(d.rateCards); setCodConfig(d.codConfig); }).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);

  const submitRateCard = async (e) => {
    e.preventDefault();
    setError(''); setSuccess('');
    try {
      await api.createRateCard(form);
      setSuccess('Rate card saved (previous version deactivated).');
      load();
    } catch (err) { setError(err.message); }
  };

  const submitCod = async (orderType) => {
    setError(''); setSuccess('');
    const existing = codConfig.find((c) => c.order_type === orderType) || {};
    const payload = { ...existing, ...codForm[orderType] };
    try {
      await api.updateCodConfig(orderType, payload);
      setSuccess(`COD config updated for ${orderType}.`);
      load();
    } catch (err) { setError(err.message); }
  };

  return (
    <div>
      {error && <div className="error-box">{error}</div>}
      {success && <div className="success-box">{success}</div>}

      <div className="card">
        <h4 style={{ marginTop: 0 }}>Active Rate Cards</h4>
        <table>
          <thead><tr><th>Order Type</th><th>Relation</th><th>Base Price</th><th>Price/kg</th><th>Min kg</th></tr></thead>
          <tbody>
            {rateCards.map((r) => (
              <tr key={r.id}>
                <td>{r.order_type}</td><td>{r.relation}</td><td>₹{r.base_price}</td><td>₹{r.price_per_kg}</td><td>{r.min_chargeable_kg}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h4 style={{ marginTop: 0 }}>Add / Update Rate Card</h4>
        <form onSubmit={submitRateCard} className="grid grid-3">
          <div>
            <label>Order Type</label>
            <select value={form.order_type} onChange={(e) => setForm({ ...form, order_type: e.target.value })}>
              <option value="B2C">B2C</option><option value="B2B">B2B</option>
            </select>
          </div>
          <div>
            <label>Relation</label>
            <select value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })}>
              <option value="intra">Intra-zone</option><option value="inter">Inter-zone</option>
            </select>
          </div>
          <div>
            <label>Min Chargeable (kg)</label>
            <input type="number" step="0.1" value={form.min_chargeable_kg} onChange={(e) => setForm({ ...form, min_chargeable_kg: e.target.value })} />
          </div>
          <div>
            <label>Base Price (₹)</label>
            <input type="number" step="0.01" value={form.base_price} onChange={(e) => setForm({ ...form, base_price: e.target.value })} required />
          </div>
          <div>
            <label>Price per kg (₹)</label>
            <input type="number" step="0.01" value={form.price_per_kg} onChange={(e) => setForm({ ...form, price_per_kg: e.target.value })} required />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit">Save Rate Card</button>
          </div>
        </form>
      </div>

      <div className="card">
        <h4 style={{ marginTop: 0 }}>COD Surcharge Config</h4>
        <table>
          <thead><tr><th>Order Type</th><th>Flat Fee</th><th>% of Value</th><th>Min Fee</th></tr></thead>
          <tbody>
            {codConfig.map((c) => (
              <tr key={c.id}><td>{c.order_type}</td><td>₹{c.flat_fee}</td><td>{c.percent_of_value}%</td><td>₹{c.min_fee}</td></tr>
            ))}
          </tbody>
        </table>

        {['B2B', 'B2C'].map((ot) => (
          <div key={ot} className="flex" style={{ marginTop: 12, flexWrap: 'wrap' }}>
            <strong style={{ width: 40 }}>{ot}</strong>
            <input placeholder="Flat fee" type="number" step="0.01" style={{ width: 120, marginBottom: 0 }}
              onChange={(e) => setCodForm({ ...codForm, [ot]: { ...codForm[ot], flat_fee: e.target.value } })} />
            <input placeholder="% of value" type="number" step="0.01" style={{ width: 120, marginBottom: 0 }}
              onChange={(e) => setCodForm({ ...codForm, [ot]: { ...codForm[ot], percent_of_value: e.target.value } })} />
            <input placeholder="Min fee" type="number" step="0.01" style={{ width: 120, marginBottom: 0 }}
              onChange={(e) => setCodForm({ ...codForm, [ot]: { ...codForm[ot], min_fee: e.target.value } })} />
            <button className="secondary" onClick={() => submitCod(ot)}>Update {ot} COD Config</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function AgentsTab() {
  const [agents, setAgents] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [zones, setZones] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', zone_id: '', current_lat: '', current_lng: '' });

  const load = () => api.listAgents().then((d) => setAgents(d.agents)).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);
  useEffect(() => { api.listZones().then((d) => setZones(d.zones)).catch(() => {}); }, []);

  const createAgent = async (e) => {
    e.preventDefault();
    setError(''); setSuccess('');
    try {
      await api.createAgent(form);
      setForm({ name: '', email: '', phone: '', password: '', zone_id: '', current_lat: '', current_lng: '' });
      setSuccess('Agent created.');
      load();
    } catch (err) { setError(err.message); }
  };

  const toggleAvailability = async (agent) => {
    try { await api.updateAgent(agent.id, { is_available: !agent.is_available }); load(); } catch (err) { setError(err.message); }
  };

  return (
    <div>
      {error && <div className="error-box">{error}</div>}
      {success && <div className="success-box">{success}</div>}

      <div className="card">
        <h4 style={{ marginTop: 0 }}>Delivery Agents</h4>
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Zone</th><th>Active Orders</th><th>Available</th><th></th></tr></thead>
          <tbody>
            {agents.map((a) => (
              <tr key={a.id}>
                <td>{a.name}</td><td>{a.email}</td><td>{a.zone_name || '—'}</td>
                <td>{a.active_orders_count}</td>
                <td>{a.is_available ? 'Yes' : 'No'}</td>
                <td><button className="secondary" onClick={() => toggleAvailability(a)}>Toggle</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h4 style={{ marginTop: 0 }}>Add Delivery Agent</h4>
        <form onSubmit={createAgent} className="grid grid-3">
          <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input placeholder="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <input placeholder="Password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          <select value={form.zone_id} onChange={(e) => setForm({ ...form, zone_id: e.target.value })}>
            <option value="">Home zone…</option>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
          <div />
          <input placeholder="Current Lat (optional)" value={form.current_lat} onChange={(e) => setForm({ ...form, current_lat: e.target.value })} />
          <input placeholder="Current Lng (optional)" value={form.current_lng} onChange={(e) => setForm({ ...form, current_lng: e.target.value })} />
          <button type="submit">Create Agent</button>
        </form>
      </div>
    </div>
  );
}
