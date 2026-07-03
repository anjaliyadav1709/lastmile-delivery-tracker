const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

function getToken() {
  return localStorage.getItem('lm_token');
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  // auth
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  register: (payload) => request('/auth/register', { method: 'POST', body: payload, auth: false }),
  me: () => request('/auth/me'),

  // zones
  listZones: () => request('/zones'),
  createZone: (payload) => request('/zones', { method: 'POST', body: payload }),
  addArea: (zoneId, payload) => request(`/zones/${zoneId}/areas`, { method: 'POST', body: payload }),
  deleteArea: (areaId) => request(`/zones/areas/${areaId}`, { method: 'DELETE' }),

  // rate cards
  listRateCards: () => request('/rate-cards'),
  createRateCard: (payload) => request('/rate-cards', { method: 'POST', body: payload }),
  updateCodConfig: (orderType, payload) =>
    request(`/rate-cards/cod-config/${orderType}`, { method: 'PUT', body: payload }),

  // agents
  listAgents: () => request('/agents'),
  createAgent: (payload) => request('/agents', { method: 'POST', body: payload }),
  updateAgent: (id, payload) => request(`/agents/${id}`, { method: 'PATCH', body: payload }),
  myAgentProfile: () => request('/agents/me/profile'),

  // orders
  quote: (payload) => request('/orders/quote', { method: 'POST', body: payload }),
  createOrder: (payload) => request('/orders', { method: 'POST', body: payload }),
  listOrders: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/orders${qs ? `?${qs}` : ''}`);
  },
  getOrder: (id) => request(`/orders/${id}`),
  assignOrder: (id, payload) => request(`/orders/${id}/assign`, { method: 'POST', body: payload }),
  updateOrderStatus: (id, payload) => request(`/orders/${id}/status`, { method: 'POST', body: payload }),
  rescheduleOrder: (id, payload) => request(`/orders/${id}/reschedule`, { method: 'POST', body: payload }),

  // admin
  listCustomers: () => request('/admin/customers'),
  dashboardSummary: () => request('/admin/dashboard-summary'),
  createUser: (payload) => request('/admin/users', { method: 'POST', body: payload }),
};

export function saveSession(token, user) {
  localStorage.setItem('lm_token', token);
  localStorage.setItem('lm_user', JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem('lm_token');
  localStorage.removeItem('lm_user');
}

export function getSessionUser() {
  const raw = localStorage.getItem('lm_user');
  return raw ? JSON.parse(raw) : null;
}
