import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
    Bell, Check, CheckCheck, Package, CreditCard,
    UserPlus, AlertTriangle, Info, Loader2, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { useTranslation, type TFunction } from 'react-i18next';
import api from '@/services/api';
import { cn } from '@/lib/utils';

// ── Types ─────────────────────────────────────────────────────────────────────

interface NotificationItem {
    id: string;
    type: string | null;
    title?: string;
    message?: string | null;
    data: Record<string, unknown>;
    read: boolean;
    created_at: string;
}

interface NotificationsResponse {
    data: NotificationItem[];
    unread_count: number;
    meta: { current_page: number; last_page: number; per_page: number; total: number };
}

// ── Notification meta ─────────────────────────────────────────────────────────

type TypeMetaEntry = {
    icon: React.ElementType;
    color: string;
    bg: string;
    labelKey: string;
    bodyKey: string;
};

const TYPE_META: Record<string, TypeMetaEntry> = {
    low_stock: {
        icon:     Package,
        color:    'text-primary',
        bg:       'bg-primary-bg',
        labelKey: 'notifications.lowStockLabel',
        bodyKey:  'notifications.lowStockBody',
    },
    refund_completed: {
        icon:     CreditCard,
        color:    'text-destructive',
        bg:       'bg-muted',
        labelKey: 'notifications.refundLabel',
        bodyKey:  'notifications.refundBody',
    },
    new_order: {
        icon:     Info,
        color:    'text-primary',
        bg:       'bg-primary-bg',
        labelKey: 'notifications.newOrderLabel',
        bodyKey:  'notifications.newOrderBody',
    },
    order_created: {
        icon:     Info,
        color:    'text-primary',
        bg:       'bg-primary-bg',
        labelKey: 'notifications.orderCreatedLabel',
        bodyKey:  'notifications.orderCreatedBody',
    },
    order_status_updated: {
        icon:     Info,
        color:    'text-primary',
        bg:       'bg-muted',
        labelKey: 'notifications.orderStatusLabel',
        bodyKey:  'notifications.orderStatusBody',
    },
    employee_created: {
        icon:     UserPlus,
        color:    'text-text',
        bg:       'bg-muted',
        labelKey: 'notifications.employeeCreatedLabel',
        bodyKey:  'notifications.employeeCreatedBody',
    },
    subscription_expiring: {
        icon:     AlertTriangle,
        color:    'text-destructive',
        bg:       'bg-muted',
        labelKey: 'notifications.subscriptionExpiringLabel',
        bodyKey:  'notifications.subscriptionExpiringBody',
    },
    subscription_expired: {
        icon:     AlertTriangle,
        color:    'text-destructive',
        bg:       'bg-muted',
        labelKey: 'notifications.subscriptionExpiredLabel',
        bodyKey:  'notifications.subscriptionExpiredBody',
    },
};

const FALLBACK_META: TypeMetaEntry = {
    icon:     Info,
    color:    'text-muted-foreground',
    bg:       'bg-muted',
    labelKey: 'notifications.fallbackLabel',
    bodyKey:  'notifications.fallbackBody',
};

const TYPE_TAG_KEYS: Record<string, string> = {
    low_stock:              'notifications.tagLowStock',
    refund_completed:       'notifications.tagRefund',
    new_order:              'notifications.tagNewOrder',
    order_created:          'notifications.tagNewOrder',
    order_status_updated:   'notifications.tagOrderUpdate',
    employee_created:       'notifications.tagEmployee',
    subscription_expiring:  'notifications.tagSubscription',
    subscription_expired:   'notifications.tagSubscription',
};

function getMeta(type: string | null) {
    return type ? (TYPE_META[type] ?? FALLBACK_META) : FALLBACK_META;
}

function getLabel(t: TFunction, meta: TypeMetaEntry, n: NotificationItem): string {
    // Prefer localized template for known notification types.
    if (!n.type || !TYPE_META[n.type]) return n.title?.trim() || t('notifications.fallbackLabel');
    const d = n.data;
    return t(meta.labelKey, {
        name: d.product_name,
        reference: d.reference,
        defaultValue: t('notifications.fallbackLabel'),
    });
}

function getBody(t: TFunction, meta: TypeMetaEntry, n: NotificationItem): string {
    // Prefer localized template for known notification types.
    if (!n.type || !TYPE_META[n.type]) return n.message?.trim() || t('notifications.fallbackBody');
    const d = n.data;
    return t(meta.bodyKey, {
        count: d.current_stock,
        threshold: d.low_stock_threshold,
        total: d.total,
        cashier: d.cashier ?? t('common.system'),
        name: d.user_name,
        role: d.role_name,
        by: d.created_by_name,
        plan: d.plan_name,
        days: d.days_left,
        reference: d.reference,
        status: d.fulfillment_status,
        defaultValue: t('notifications.fallbackBody'),
    });
}

function fmtDateTime(s: string) {
    const d = new Date(s);
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
        + ' · ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function NotificationsPage() {
    const { t } = useTranslation();
    const [page, setPage]       = useState(1);
    const [filter, setFilter]   = useState<'all' | 'unread'>('all');
    const queryClient           = useQueryClient();

    const qKey = ['notifications-page', page, filter];

    const { data, isLoading } = useQuery<NotificationsResponse>({
        queryKey: qKey,
        queryFn:  () => api.get('/notifications', { params: { per_page: 20, page } }).then(r => r.data),
        staleTime: 15_000,
        placeholderData: (prev) => prev,
    });

    const markRead = useMutation({
        mutationFn: (id: string) => api.post(`/notifications/${id}/read`),
        onSuccess:  () => {
            queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
            queryClient.invalidateQueries({ queryKey: ['notifications-bell'] });
        },
    });

    const markAll = useMutation({
        mutationFn: () => api.post('/notifications/read-all'),
        onSuccess:  () => {
            queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
            queryClient.invalidateQueries({ queryKey: ['notifications-bell'] });
        },
    });

    const unreadCount   = data?.unread_count ?? 0;
    const notifications = data?.data ?? [];
    const meta          = data?.meta;

    const displayed = filter === 'unread' ? notifications.filter(n => !n.read) : notifications;

    return (
        <div className="flex flex-col h-full overflow-auto">
            {/* Header */}
            <div className="px-6 py-5 border-b border-primary-border/40 shrink-0 flex items-center justify-between gap-4">
                <div>
                    <h1 className="text-lg font-semibold">{t('notifications.title')}</h1>
                    <p className="text-sm text-muted-foreground">
                        {unreadCount > 0
                            ? (unreadCount === 1 ? t('notifications.unreadOne', { count: unreadCount }) : t('notifications.unreadPlural', { count: unreadCount }))
                            : t('notifications.allCaughtUp')}
                    </p>
                </div>
                {unreadCount > 0 && (
                    <button
                        onClick={() => markAll.mutate()}
                        disabled={markAll.isPending}
                        className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-primary-border text-sm font-medium hover:bg-accent transition-colors disabled:opacity-50"
                    >
                        <CheckCheck size={14} />
                        {t('notifications.markAllRead')}
                    </button>
                )}
            </div>

            {/* Filter tabs */}
            <div className="px-6 pt-4 pb-0 shrink-0 flex items-center gap-1">
                {(['all', 'unread'] as const).map(f => (
                    <button
                        key={f}
                        onClick={() => { setFilter(f); setPage(1); }}
                        className={cn(
                            'h-8 px-3.5 rounded-lg text-sm font-medium transition-colors',
                            filter === f
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:bg-accent hover:text-text'
                        )}
                    >
                        {f === 'all' ? t('notifications.filterAll') : (unreadCount > 0 ? t('notifications.filterUnreadCount', { count: unreadCount }) : t('notifications.filterUnread'))}
                    </button>
                ))}
            </div>

            {/* List */}
            <div className="flex-1 px-6 py-4 space-y-2">
                {isLoading ? (
                    <div className="flex items-center justify-center py-20">
                        <Loader2 size={20} className="animate-spin text-muted-foreground" />
                    </div>
                ) : displayed.length === 0 ? (
                    <div className="flex flex-col items-center py-20 text-center">
                        <Bell size={32} className="text-muted-foreground mb-3" />
                        <p className="text-sm font-medium text-muted-foreground">
                            {filter === 'unread' ? t('notifications.noUnread') : t('notifications.noNotifications')}
                        </p>
                    </div>
                ) : (
                    displayed.map(n => {
                        const m    = getMeta(n.type);
                        const Icon = m.icon;
                        return (
                            <div
                                key={n.id}
                                className={cn(
                                    'flex items-start gap-4 p-4 rounded-xl border transition-colors',
                                    n.read
                                        ? 'bg-bg border-primary-border'
                                        : 'bg-primary-bg border-primary-border'
                                )}
                            >
                                {/* Icon */}
                                <div className={cn('w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5', m.bg)}>
                                    <Icon size={16} className={m.color} />
                                </div>

                                {/* Content */}
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <p className={cn('text-sm font-medium', n.read && 'text-muted-foreground')}>
                                            {getLabel(t, m, n)}
                                        </p>
                                        {n.type && TYPE_TAG_KEYS[n.type] && (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">
                                                {t(TYPE_TAG_KEYS[n.type])}
                                            </span>
                                        )}
                                        {!n.read && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                                        )}
                                    </div>
                                    <p className="text-sm text-muted-foreground mt-0.5 leading-relaxed">
                                        {getBody(t, m, n)}
                                    </p>
                                    <p className="text-xs text-muted-foreground mt-1.5">
                                        {fmtDateTime(n.created_at)}
                                    </p>
                                </div>

                                {/* Mark read */}
                                {!n.read && (
                                    <button
                                        onClick={() => markRead.mutate(n.id)}
                                        disabled={markRead.isPending}
                                        className="flex items-center gap-1 h-7 px-2.5 rounded-lg border border-primary-border text-xs text-muted-foreground hover:text-text hover:bg-accent transition-colors shrink-0 disabled:opacity-50"
                                    >
                                        <Check size={11} />
                                        {t('notifications.markRead')}
                                    </button>
                                )}
                            </div>
                        );
                    })
                )}
            </div>

            {/* Pagination */}
            {meta && meta.last_page > 1 && (
                <div className="px-6 py-4 border-t border-primary-border/40 shrink-0 flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">
                        {t('notifications.pageOf', { page: meta.current_page, total: meta.last_page, total_events: meta.total })}
                    </span>
                    <div className="flex gap-1.5">
                        <button
                            onClick={() => setPage(p => p - 1)}
                            disabled={meta.current_page === 1}
                            className="h-7 w-7 rounded border border-primary-border flex items-center justify-center hover:bg-accent disabled:opacity-40 transition-colors"
                        >
                            <ChevronLeft size={13} className="rtl:rotate-180" />
                        </button>
                        <button
                            onClick={() => setPage(p => p + 1)}
                            disabled={meta.current_page === meta.last_page}
                            className="h-7 w-7 rounded border border-primary-border flex items-center justify-center hover:bg-accent disabled:opacity-40 transition-colors"
                        >
                            <ChevronRight size={13} className="rtl:rotate-180" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
