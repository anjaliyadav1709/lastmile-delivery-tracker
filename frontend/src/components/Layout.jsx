import { Outlet, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div>
      <div className="topbar">
        <div className="flex">
          <h1>📦 Last-Mile Tracker</h1>
          {user?.role === 'customer' && (
            <>
              <Link to="/orders">My Orders</Link>
              <Link to="/orders/new">New Order</Link>
            </>
          )}
          {user?.role === 'agent' && <Link to="/agent">My Deliveries</Link>}
          {user?.role === 'admin' && <Link to="/admin">Admin Console</Link>}
        </div>
        <div className="flex">
          <span className="user-badge">
            {user?.name} · {user?.role}
          </span>
          <button className="secondary" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </div>
      <div className="main">
        <Outlet />
      </div>
    </div>
  );
}
