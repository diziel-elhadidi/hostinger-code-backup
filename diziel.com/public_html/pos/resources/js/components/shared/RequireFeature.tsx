import { Navigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';

interface Props {
    feature: string;
    redirectTo?: string;
    children: React.ReactNode;
}

export default function RequireFeature({ feature, redirectTo = '/dashboard', children }: Props) {
    const hasFeature = useAuthStore((s) => s.hasFeature);

    if (!hasFeature(feature)) {
        return <Navigate to={redirectTo} replace />;
    }

    return <>{children}</>;
}
