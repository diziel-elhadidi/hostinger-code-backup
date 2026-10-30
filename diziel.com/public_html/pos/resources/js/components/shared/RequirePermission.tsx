import { Navigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';

interface Props {
    /** Single permission (legacy). Ignored when `anyOf` is set. */
    permission?: string;
    /** User needs at least one of these (OR) — matches Laravel `permission:a,b` middleware. */
    anyOf?: string[];
    redirectTo?: string;
    children: React.ReactNode;
}

export default function RequirePermission({ permission, anyOf, redirectTo = '/dashboard', children }: Props) {
    const can    = useAuthStore((s) => s.can);
    const canAny = useAuthStore((s) => s.canAny);

    const allowed =
        anyOf != null && anyOf.length > 0
            ? canAny(anyOf)
            : permission != null
              ? can(permission)
              : false;

    if (!allowed) {
        return <Navigate to={redirectTo} replace />;
    }

    return <>{children}</>;
}
