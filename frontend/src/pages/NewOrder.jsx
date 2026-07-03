import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext.jsx';

const emptyForm = {
  customerId: '',
  pickupAddress: '',
  pickupPincode: '',
  dropAddress: '',
  dropPincode: '',
  lengthCm: '',
  breadthCm: '',
  heightCm: '',
  actualWeightKg: '',
  orderType: 'B2C',
  paymentType: 'Prepaid',
  declaredValue: '',
  autoAssign: true,
};

export default function NewOrder() {
  const { user } = useAuth();
  const [form, setForm] = useState(emptyForm);
  const [customers, setCustomers] = useState([]);
  const [quote, setQuote] = useState(null);
  const [quoting, setQuoting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (user.role === 'admin') {
      api.listCustomers().then((d) => setCustomers(d.customers)).catch(() => {});
    }
  }, [user.role]);

  const update = (k) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm({ ...form, [k]: val });
    setQuote(null);
  };

  const getQuote = async () => {
    setError('');
    setQuoting(true);
    setQuote(null);
    try {
      const { quote } = await api.quote({
        pickupPincode: form.pickupPincode,
        dropPincode: form.dropPincode,
        lengthCm: form.lengthCm,
        breadthCm: form.breadthCm,
        heightCm: form.heightCm,
        actualWeightKg: form.actualWeightKg,
        orderType: form.orderType,
        paymentType: form.paymentType,
        declaredValue: form.declaredValue,
      });
      setQuote(quote);
    } catch (err) {
      setError(err.message);
    } finally {
      setQuoting(false);
    }
  };

  const confirmOrder = async () => {
    setSubmitting(true);
    setError('');
    try {
      const { order } = await api.createOrder(form);
      navigate(`/orders/${order.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <h2>Create New Order</h2>
      {error && <div className="error-box">{error}</div>}

      <div className="card">
        {user.role === 'admin' && (
          <>
            <label>Customer</label>
            <select value={form.customerId} onChange={update('customerId')} required>
              <option value="">Select customer…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email})
                </option>
              ))}
            </select>
          </>
        )}

        <div className="grid grid-2">
          <div>
            <label>Pickup Address</label>
            <input value={form.pickupAddress} onChange={update('pickupAddress')} required />
            <label>Pickup Pincode</label>
            <input value={form.pickupPincode} onChange={update('pickupPincode')} required />
          </div>
          <div>
            <label>Drop Address</label>
            <input value={form.dropAddress} onChange={update('dropAddress')} required />
            <label>Drop Pincode</label>
            <input value={form.dropPincode} onChange={update('dropPincode')} required />
          </div>
        </div>

        <div className="grid grid-3">
          <div>
            <label>Length (cm)</label>
            <input type="number" min="0" step="0.1" value={form.lengthCm} onChange={update('lengthCm')} required />
          </div>
          <div>
            <label>Breadth (cm)</label>
            <input type="number" min="0" step="0.1" value={form.breadthCm} onChange={update('breadthCm')} required />
          </div>
          <div>
            <label>Height (cm)</label>
            <input type="number" min="0" step="0.1" value={form.heightCm} onChange={update('heightCm')} required />
          </div>
        </div>

        <div className="grid grid-3">
          <div>
            <label>Actual Weight (kg)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.actualWeightKg}
              onChange={update('actualWeightKg')}
              required
            />
          </div>
          <div>
            <label>Order Type</label>
            <select value={form.orderType} onChange={update('orderType')}>
              <option value="B2C">B2C</option>
              <option value="B2B">B2B</option>
            </select>
          </div>
          <div>
            <label>Payment Type</label>
            <select value={form.paymentType} onChange={update('paymentType')}>
              <option value="Prepaid">Prepaid</option>
              <option value="COD">COD</option>
            </select>
          </div>
        </div>

        {form.paymentType === 'COD' && (
          <>
            <label>Declared Order Value (₹)</label>
            <input type="number" min="0" step="0.01" value={form.declaredValue} onChange={update('declaredValue')} />
          </>
        )}

        <label className="flex" style={{ marginTop: 4 }}>
          <input
            type="checkbox"
            style={{ width: 'auto', marginBottom: 0 }}
            checked={form.autoAssign}
            onChange={update('autoAssign')}
          />
          Auto-assign nearest available agent on creation
        </label>

        <div className="flex" style={{ marginTop: 10 }}>
          <button type="button" className="secondary" onClick={getQuote} disabled={quoting}>
            {quoting ? 'Calculating…' : 'Get Price Preview'}
          </button>
        </div>

        {quote && (
          <div className="card" style={{ background: '#f8fafc', marginTop: 16 }}>
            <h4 style={{ marginTop: 0 }}>Price Breakdown</h4>
            <table>
              <tbody>
                <tr>
                  <td>Pickup zone → Drop zone</td>
                  <td>
                    {quote.pickupZone.name} → {quote.dropZone.name} ({quote.relation}-zone)
                  </td>
                </tr>
                <tr>
                  <td>Volumetric weight</td>
                  <td>{quote.volumetricWeightKg} kg</td>
                </tr>
                <tr>
                  <td>Chargeable weight (higher of actual/volumetric)</td>
                  <td>{quote.chargeableWeightKg} kg</td>
                </tr>
                <tr>
                  <td>Base charge</td>
                  <td>₹{quote.baseCharge.toFixed(2)}</td>
                </tr>
                <tr>
                  <td>Weight charge</td>
                  <td>₹{quote.weightCharge.toFixed(2)}</td>
                </tr>
                <tr>
                  <td>COD surcharge</td>
                  <td>₹{quote.codSurcharge.toFixed(2)}</td>
                </tr>
                <tr>
                  <td>
                    <strong>Total</strong>
                  </td>
                  <td>
                    <strong>₹{quote.totalCharge.toFixed(2)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>
            <button style={{ marginTop: 12 }} onClick={confirmOrder} disabled={submitting}>
              {submitting ? 'Placing order…' : 'Confirm & Place Order'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
