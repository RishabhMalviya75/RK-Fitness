import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import Loader from './Loader.jsx';

// Server-side role enforcement is authoritative; this only avoids a pointless render.
function AdminRoute({ children }) {
  const { user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) return <Loader label="Verifying admin access..." fullScreen />;
  if (!user) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  if (user.role !== 'admin') {
    return (
      <Navigate
        to="/dashboard"
        replace
        state={{ notice: 'Admin access is required for that page.' }}
      />
    );
  }
  return children;
}

export default AdminRoute;
