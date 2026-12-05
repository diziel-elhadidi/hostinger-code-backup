import { Outlet } from 'react-router-dom';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';

const BLOCKED_STATUSES = ['expired', 'past_due', 'suspended', 'cancelled'];

const STATUS_COPY: Record<string, { title: string; message: string }> = {
    expired:   {
        title:   'Subscription Expired',
        message: 'Your subscription has expired. Please renew to continue using the system.',
    },
    past_due:  {
        title:   'Payment Overdue',
        message: 'Your subscription payment is overdue. Please complete payment to restore access.',
    },
    suspended: {
        title:   'Account Suspended',
        message: 'Your account has been suspended. Please contact support to restore access.',
    },
    cancelled: {
        title:   'Subscription Cancelled',
        message: 'Your subscription has been cancelled. Please contact your administrator.',
    },
};

function BlockScreen({ status }: { status: string }) {
    const copy = STATUS_COPY[status] ?? {
        title:   'Access Restricted',
        message: 'Your subscription is inactive. Please contact your administrator.',
    };

    return (
        <div className="flex flex-col items-center justify-center h-full min-h-[60vh] px-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-muted border border-destructive flex items-center justify-center mb-5">
                <AlertTriangle size={28} className="text-destructive" />
            </div>

            <h2 className="text-xl font-semibold text-text mb-2">{copy.title}</h2>
            <p className="text-sm text-muted-foreground max-w-sm leading-relaxed mb-6">
                {copy.message}
            </p>

            <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted border border-primary-border rounded-lg px-4 py-2.5">
                <RefreshCw size={12} />
                Contact your administrator or refresh after renewal.
            </div>
        </div>
    );
}

export default function SubscriptionGuard() {
    const status = useAuthStore((s) => s.user?.subscription_status);

    if (status && BLOCKED_STATUSES.includes(status)) {
        return <BlockScreen status={status} />;
    }

    return <Outlet />;
}
