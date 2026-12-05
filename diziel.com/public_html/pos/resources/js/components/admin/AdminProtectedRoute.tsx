import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';

export default function AdminProtectedRoute() {
    const adminToken = useAuthStore((s) => s.adminToken);
    const location = useLocation();

    if (!adminToken) {
        return <Navigate to="/admin/login" replace state={{ from: location }} />;
    }

    return <Outlet />;
}
