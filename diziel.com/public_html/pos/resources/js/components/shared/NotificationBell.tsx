import { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, Package, CreditCard, UserPlus, AlertTriangle, Info, ChevronRight, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '@/services/api';
import { cn } from '@/lib/utils';
import { playNewOrderSoundThrottled } from '@/lib/playNewOrderSound';
import { queueOrderHighlights } from '@/lib/orderHighlightBridge';
import { useNotifyToastStore } from '@/stores/notifyToastStore';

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
    order_created: {
        icon:  Package,
        color: 'text-primary',
        bg:    'bg-primary-bg',
        labelKey: 'notifications.orderCreatedLabel',
        bodyKey:  'notifications.orderCreatedBody',
    },
    order_status_updated: {
        icon:  RefreshCw,
        color: 'text-primary',
        bg:    'bg-muted',
        labelKey: 'notifications.orderStatusLabel',
        bodyKey:  'notifications.orderStatusBody',
    },
    low_stock: {
        icon:  Package,
        color: 'text-primary',
        bg:    'bg-primary-bg',
        labelKey: 'notifications.lowStockLabel',
        bodyKey:  'notifications.lowStockBody',
    },
    refund_completed: {
        icon:  CreditCard,
        color: 'text-destructive',
        bg:    'bg-muted',
        labelKey: 'notifications.refundLabel',
        bodyKey:  'notifications.refundBody',
    },
    new_order: {
        icon:  Info,
        color: 'text-primary',
        bg:    'bg-primary-bg',
        labelKey: 'notifications.newOrderLabel',
        bodyKey:  'notifications.newOrderBody',
    },
    employee_created: {
        icon:  UserPlus,
        color: 'text-text',
        bg:    'bg-muted',
        labelKey: 'notifications.employeeCreatedLabel',
        bodyKey:  'notifications.employeeCreatedBody',
    },
    subscription_expiring: {
        icon:  AlertTriangle,
        color: 'text-destructive',
        bg:    'bg-muted',
        labelKey: 'notifications.subscriptionExpiringLabel',
        bodyKey:  'notifications.subscriptionExpiringBody',
    },
    subscription_expired: {
        icon:  AlertTriangle,
        color: 'text-destructive',
        bg:    'bg-muted',
        labelKey: 'notifications.subscriptionExpiredLabel',
        bodyKey:  'notifications.subscriptionExpiredBody',
    },
};

const FALLBACK_META: TypeMetaEntry = {
    icon:  Info,
    color: 'text-muted-foreground',
    bg:    'bg-muted',
    labelKey: 'notifications.fallbackLabel',
    bodyKey:  'notifications.fallbackBody',
};

function getMeta(type: string | null) {
    return type ? (TYPE_META[type] ?? FALLBACK_META) : FALLBACK_META;
}

function getLabel(t: (key: string, options?: Record<string, unknown>) => string, meta: TypeMetaEntry, n: NotificationItem): string {
    if (!n.type || !TYPE_META[n.type]) return n.title?.trim() || t('notifications.fallbackLabel');
    const d = n.data;
    return t(meta.labelKey, {
        name: d.product_name,
        reference: d.reference,
        defaultValue: t('notifications.fallbackLabel'),
    });
}

function getBody(t: (key: string, options?: Record<string, unknown>) => string, meta: TypeMetaEntry, n: NotificationItem): string {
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

function timeAgoLocalized(dateStr: string, locale: string): string {
    const secondsDiff = Math.floor((new Date(dateStr).getTime() - Date.now()) / 1000);
    const absSeconds = Math.abs(secondsDiff);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

    if (absSeconds < 60) return rtf.format(secondsDiff, 'second');

    const absMinutes = Math.floor(absSeconds / 60);
    if (absMinutes < 60) return rtf.format(Math.trunc(secondsDiff / 60), 'minute');

    const absHours = Math.floor(absMinutes / 60);
    if (absHours < 24) return rtf.format(Math.trunc(secondsDiff / 3600), 'hour');

    const absDays = Math.floor(absHours / 24);
    if (absDays < 7) return rtf.format(Math.trunc(secondsDiff / 86400), 'day');

    const absWeeks = Math.floor(absDays / 7);
    if (absWeeks < 5) return rtf.format(Math.trunc(secondsDiff / 604800), 'week');

    const absMonths = Math.floor(absDays / 30);
    if (absMonths < 12) return rtf.format(Math.trunc(secondsDiff / 2592000), 'month');

    return rtf.format(Math.trunc(secondsDiff / 31536000), 'year');
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function NotificationBell() {
    const [open, setOpen]         = useState(false);
    const ref                     = useRef<HTMLDivElement>(null);
    const navigate                = useNavigate();
    const queryClient             = useQueryClient();
    const seenIdsRef              = useRef<Set<string> | null>(null);
    const pushToast               = useNotifyToastStore((s) => s.push);
    const { t, i18n }             = useTranslation();

    const { data } = useQuery<NotificationsResponse>({
        queryKey:        ['notifications-bell'],
        queryFn:         () => api.get('/notifications', { params: { per_page: 8 } }).then((r) => r.data),
        refetchInterval: 30_000,
        staleTime:       25_000,
    });

    const unreadCount   = data?.unread_count ?? 0;
    const notifications = data?.data ?? [];

    useEffect(() => {
        if (!data?.data) return;
        const seen = seenIdsRef.current;
        if (seen === null) {
            seenIdsRef.current = new Set(data.data.map((n) => n.id));
            return;
        }
        for (const n of data.data) {
            if (seen.has(n.id)) continue;
            seen.add(n.id);
            if (!n.read && n.type === 'order_created') {
                playNewOrderSoundThrottled();
                const oid = typeof n.data.order_id === 'string' ? n.data.order_id : undefined;
                if (oid) queueOrderHighlights([oid]);
                pushToast({
                    message: t('notifications.orderCreatedLabel', { reference: n.data.reference }),
                    orderId: oid,
                });
            }
        }
    }, [data, pushToast, t]);

    const markRead = useMutation({
        mutationFn: (id: string) => api.post(`/notifications/${id}/read`),
        onSuccess:  () => queryClient.invalidateQueries({ queryKey: ['notifications-bell'] }),
    });

    const markAll = useMutation({
        mutationFn: () => api.post('/notifications/read-all'),
        onSuccess:  () => queryClient.invalidateQueries({ queryKey: ['notifications-bell'] }),
    });

    useEffect(() => {
        if (!open) return;
        const h = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', h);
        return () => document.removeEventListener('mousedown', h);
    }, [open]);

    const handleRowActivate = (n: NotificationItem) => {
        if (!n.read) markRead.mutate(n.id);
    };

    return (
        <div ref={ref} className="relative">
            <button
                onClick={() => setOpen((v) => !v)}
                className={cn(
                    'relative rounded-md p-1.5 transition-colors',
                    open
                        ? 'bg-accent text-text'
                        : 'text-muted-foreground hover:text-text hover:bg-accent'
                )}
                aria-label={t('notifications.title')}
            >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -end-0.5 min-w-[16px] h-4 px-0.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center leading-none">
                        {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                )}
            </button>

            {open && (
                <div
                    className={cn(
                        'absolute top-full mt-2 w-80 bg-popover border border-primary-border rounded-xl shadow-xl z-50 overflow-hidden end-0',
                    )}
                >
                    <div className="flex items-center justify-between px-4 py-3 border-b border-primary-border/40">
                        <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold">{t('notifications.title')}</h3>
                            {unreadCount > 0 && (
                                <span className="text-[10px] font-semibold bg-muted text-destructive px-1.5 py-0.5 rounded-full border border-destructive">
                                    {t('notifications.newCount', { count: unreadCount })}
                                </span>
                            )}
                        </div>
                        {unreadCount > 0 && (
                            <button
                                onClick={() => markAll.mutate()}
                                disabled={markAll.isPending}
                                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-text transition-colors disabled:opacity-50"
                            >
                                <CheckCheck size={12} />
                                {t('notifications.markAllRead')}
                            </button>
                        )}
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-primary-border/50">
                        {notifications.length === 0 ? (
                            <div className="py-10 flex flex-col items-center text-center px-4">
                                <Bell size={24} className="text-muted-foreground mb-2" />
                                <p className="text-sm text-muted-foreground">{t('notifications.noNotifications')}</p>
                            </div>
                        ) : notifications.map((n) => {
                            const meta  = getMeta(n.type);
                            const Icon  = meta.icon;
                            const label = getLabel(t, meta, n);
                            const body  = getBody(t, meta, n);
                            return (
                                <div
                                    key={n.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => handleRowActivate(n)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            handleRowActivate(n);
                                        }
                                    }}
                                    className={cn(
                                        'flex items-start gap-3 px-4 py-3 hover:bg-muted transition-colors cursor-pointer text-start',
                                        !n.read && 'bg-primary-bg'
                                    )}
                                >
                                    <div className={cn('w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5', meta.bg)}>
                                        <Icon size={14} className={meta.color} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className={cn('text-xs font-medium leading-tight', !n.read && 'text-text', n.read && 'text-muted-foreground')}>
                                            {label}
                                        </p>
                                        {body ? (
                                            <p className="text-xs text-muted-foreground mt-0.5 leading-snug line-clamp-2">
                                                {body}
                                            </p>
                                        ) : null}
                                        <p className="text-[10px] text-muted-foreground mt-1">{timeAgoLocalized(n.created_at, i18n.resolvedLanguage || i18n.language || 'en')}</p>
                                        {n.type === 'order_created' && !n.read && (
                                            <span className="mt-1 inline-block text-[9px] font-bold uppercase tracking-wide text-primary">
                                                {t('notifications.tagNewOrder')}
                                            </span>
                                        )}
                                    </div>
                                    {!n.read && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                markRead.mutate(n.id);
                                            }}
                                            className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-text transition-colors shrink-0"
                                            title={t('notifications.markRead')}
                                        >
                                            <Check size={12} />
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    <div className="border-t border-primary-border/40">
                        <button
                            onClick={() => { setOpen(false); navigate('/notifications'); }}
                            className="w-full flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-muted-foreground hover:text-text hover:bg-accent transition-colors"
                        >
                            {t('notifications.viewAll')}
                            <ChevronRight size={12} />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
