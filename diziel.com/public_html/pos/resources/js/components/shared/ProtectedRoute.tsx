import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';

interface Props {
    permission?: string;
}

export default function ProtectedRoute({ permission }: Props) {
    const token = useAuthStore((s) => s.token);
    const can   = useAuthStore((s) => s.can);
    const location = useLocation();

    if (!token) {
        return <Navigate to="/login" replace state={{ from: location }} />;
    }

    if (permission && !can(permission)) {
        return <Navigate to="/dashboard" replace />;
    }

    return <Outlet />;
}
