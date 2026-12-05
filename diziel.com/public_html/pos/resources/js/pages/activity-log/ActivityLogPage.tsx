import { useState, useEffect } from 'react';
import {
    Search, X, Loader2, Activity, ShoppingCart,
    RotateCcw, Package, UserPlus, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import api from '@/services/api';

// ── Types ─────────────────────────────────────────────────────────────────────

interface LogUser {
    id: string;
    name: string;
    email: string;
}

interface LogEntry {
    id: string;
    action: string;
    entity: string;
    entity_id: string;
    new_values: Record<string, unknown> | null;
    old_values: Record<string, unknown> | null;
    ip_address: string | null;
    created_at: string;
    user: LogUser | null;
}

interface Paginated {
    data: LogEntry[];
    meta: { current_page: number; last_page: number; per_page: number; total: number };
}

// ── Constants ─────────────────────────────────────────────────────────────────

const ACTIONS = [
    { value: 'auth.login',      labelKey: 'activityLog.actionAuthLogin' },
    { value: 'auth.logout',     labelKey: 'activityLog.actionAuthLogout' },
    { value: 'auth.logout_all_devices', labelKey: 'activityLog.actionLogoutAllDevices' },
    { value: 'auth.logout_device', labelKey: 'activityLog.actionLogoutDevice' },
    { value: 'security.suspicious_login', labelKey: 'activityLog.actionSuspiciousLogin' },
    { value: 'user_device.blocked', labelKey: 'activityLog.actionDeviceBlocked' },
    { value: 'user_device.unblocked', labelKey: 'activityLog.actionDeviceUnblocked' },
    { value: 'orders.create',   labelKey: 'activityLog.actionOrderCreated' },
    { value: 'orders.refund',   labelKey: 'activityLog.actionOrderRefunded' },
    { value: 'products.update', labelKey: 'activityLog.actionProductUpdated' },
    { value: 'users.create',    labelKey: 'activityLog.actionUserCreated' },
];

const ACTION_META: Record<string, { icon: React.ElementType; color: string; labelKey: string }> = {
    'auth.login':     { icon: Activity,     color: 'text-primary bg-primary-bg',   labelKey: 'activityLog.actionAuthLogin' },
    'auth.logout':    { icon: Activity,     color: 'text-muted-foreground bg-muted',  labelKey: 'activityLog.actionAuthLogout' },
    'auth.logout_all_devices': { icon: Activity, color: 'text-muted-foreground bg-muted', labelKey: 'activityLog.actionLogoutAllDevices' },
    'auth.logout_device': { icon: Activity, color: 'text-muted-foreground bg-muted', labelKey: 'activityLog.actionLogoutDevice' },
    'security.suspicious_login': { icon: Activity, color: 'text-destructive bg-muted border border-destructive', labelKey: 'activityLog.actionSuspiciousLogin' },
    'user_device.blocked': { icon: Activity, color: 'text-destructive bg-muted border border-destructive', labelKey: 'activityLog.actionDeviceBlocked' },
    'user_device.unblocked': { icon: Activity, color: 'text-primary bg-primary-bg border border-primary-border', labelKey: 'activityLog.actionDeviceUnblocked' },
    'orders.create':  { icon: ShoppingCart, color: 'text-primary bg-primary-bg', labelKey: 'activityLog.actionOrderCreated' },
    'orders.refund':  { icon: RotateCcw,    color: 'text-primary bg-primary-bg border border-primary-border',   labelKey: 'activityLog.actionOrderRefunded' },
    'products.update':{ icon: Package,      color: 'text-primary bg-primary-bg',    labelKey: 'activityLog.actionProductUpdated' },
    'users.create':   { icon: UserPlus,     color: 'text-primary bg-primary-bg',  labelKey: 'activityLog.actionUserCreated' },
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDateTime(s: string): string {
    const d = new Date(s);
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
        + ' · '
        + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function ActionBadge({ action }: { action: string }) {
    const { t } = useTranslation();
    const meta = ACTION_META[action] ?? { icon: Activity, color: 'text-muted-foreground bg-muted', labelKey: null };
    const Icon = meta.icon;
    const label = meta.labelKey ? t(meta.labelKey) : action;
    return (
        <span className={cn('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium', meta.color)}>
            <Icon size={11} />
            {label}
        </span>
    );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function ActivityLogPage() {
    const { t } = useTranslation();
    const [page, setPage]         = useState(1);
    const [userId, setUserId]     = useState('');
    const [action, setAction]     = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo]     = useState('');

    // reset page when filters change
    useEffect(() => setPage(1), [userId, action, dateFrom, dateTo]);

    const { data: usersData } = useQuery<{ data: LogUser[] }>({
        queryKey: ['activity-log-users'],
        queryFn:  () => api.get('/activity-log/users').then(r => r.data),
        staleTime: 10 * 60_000,
    });

    const { data, isLoading } = useQuery<Paginated>({
        queryKey: ['activity-log', userId, action, dateFrom, dateTo, page],
        queryFn: () =>
            api.get('/activity-log', {
                params: {
                    user_id:   userId   || undefined,
                    action:    action   || undefined,
                    date_from: dateFrom || undefined,
                    date_to:   dateTo   || undefined,
                    page,
                    per_page:  25,
                },
            }).then(r => ({ data: r.data.data, meta: r.data.meta })),
        placeholderData: (prev) => prev,
    });

    const logs  = data?.data ?? [];
    const meta  = data?.meta;
    const users = usersData?.data ?? [];

    const hasFilters = userId || action || dateFrom || dateTo;
    const clearFilters = () => { setUserId(''); setAction(''); setDateFrom(''); setDateTo(''); };

    const selectCls = 'h-9 px-3 rounded-lg border border-primary-border bg-bg text-sm text-text focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer';

    return (
        <div className="flex flex-col h-full">
            {/* Header */}
            <div className="px-6 py-5 border-b border-primary-border/40 shrink-0">
                <div className="flex items-center justify-between">
                    <div>
                        <h1 className="text-lg font-semibold">{t('activityLog.title')}</h1>
                        <p className="text-sm text-muted-foreground">
                            {t('activityLog.subtitle')}
                            {meta && <span className="ms-1 text-text font-medium">{t('activityLog.events', { count: meta.total })}</span>}
                        </p>
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="px-6 py-3 border-b border-primary-border/40 shrink-0 flex flex-wrap items-center gap-3">
                {/* User filter */}
                <select value={userId} onChange={e => setUserId(e.target.value)} className={selectCls}>
                    <option value="">{t('activityLog.allEmployees')}</option>
                    {users.map(u => (
                        <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                </select>

                {/* Action filter */}
                <select value={action} onChange={e => setAction(e.target.value)} className={selectCls}>
                    <option value="">{t('activityLog.allActions')}</option>
                    {ACTIONS.map(a => (
                        <option key={a.value} value={a.value}>{t(a.labelKey)}</option>
                    ))}
                </select>

                {/* Date range */}
                <div className="flex items-center gap-2">
                    <input
                        type="date"
                        value={dateFrom}
                        onChange={e => setDateFrom(e.target.value)}
                        className={cn(selectCls, 'w-36')}
                    />
                    <span className="text-xs text-muted-foreground">{t('activityLog.dateTo')}</span>
                    <input
                        type="date"
                        value={dateTo}
                        onChange={e => setDateTo(e.target.value)}
                        className={cn(selectCls, 'w-36')}
                    />
                </div>

                {hasFilters && (
                    <button
                        onClick={clearFilters}
                        className="flex items-center gap-1.5 h-9 px-3 rounded-lg border border-primary-border text-sm text-muted-foreground hover:text-text hover:bg-accent transition-colors"
                    >
                        <X size={13} />
                        {t('common.clear')}
                    </button>
                )}
            </div>

            {/* Log list */}
            <div className="flex-1 overflow-auto">
                {isLoading ? (
                    <div className="flex items-center justify-center h-48">
                        <Loader2 size={20} className="animate-spin text-muted-foreground" />
                    </div>
                ) : logs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-center">
                        <Activity size={32} className="text-muted-foreground mb-3" />
                        <p className="text-sm font-medium text-muted-foreground">{t('activityLog.noActivity')}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                            {hasFilters ? t('activityLog.noActivityFilters') : t('activityLog.noActivityHint')}
                        </p>
                    </div>
                ) : (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-primary-border/40 bg-muted">
                                <th className="text-start px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('activityLog.colAction')}</th>
                                <th className="text-start px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('activityLog.colEntity')}</th>
                                <th className="text-start px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('activityLog.colEmployee')}</th>
                                <th className="text-start px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('activityLog.colWhen')}</th>
                                <th className="text-start px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden xl:table-cell">{t('activityLog.colIP')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-primary-border/50">
                            {logs.map(log => (
                                <tr key={log.id} className="hover:bg-primary-bg transition-colors">
                                    <td className="px-6 py-3.5">
                                        <ActionBadge action={log.action} />
                                    </td>
                                    <td className="px-4 py-3.5">
                                        <div>
                                            <p className="font-medium text-xs text-muted-foreground">{log.entity}</p>
                                            <p className="font-mono text-[11px] text-muted-foreground truncate max-w-[120px]">{log.entity_id}</p>
                                        </div>
                                    </td>
                                    <td className="px-4 py-3.5">
                                        {log.user ? (
                                            <div>
                                                <p className="font-medium leading-tight">{log.user.name}</p>
                                                <p className="text-xs text-muted-foreground">{log.user.email}</p>
                                            </div>
                                        ) : (
                                            <span className="text-muted-foreground text-xs">{t('activityLog.system')}</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3.5 text-xs text-muted-foreground whitespace-nowrap">
                                        {formatDateTime(log.created_at)}
                                    </td>
                                    <td className="px-4 py-3.5 text-xs text-muted-foreground font-mono hidden xl:table-cell">
                                        {log.ip_address ?? '—'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {/* Pagination */}
            {meta && meta.last_page > 1 && (
                <div className="px-6 py-3 border-t border-primary-border/40 flex items-center justify-between text-sm shrink-0">
                    <span className="text-xs text-muted-foreground">
                        {t('activityLog.pageOf', { page: meta.current_page, total: meta.last_page, events: meta.total })}
                    </span>
                    <div className="flex gap-2">
                        <button
                            onClick={() => setPage(p => p - 1)}
                            disabled={meta.current_page === 1}
                            className="h-8 w-8 rounded-lg border border-primary-border flex items-center justify-center hover:bg-accent disabled:opacity-40 transition-colors"
                        >
                            <ChevronLeft size={14} className="rtl:rotate-180" />
                        </button>
                        <button
                            onClick={() => setPage(p => p + 1)}
                            disabled={meta.current_page === meta.last_page}
                            className="h-8 w-8 rounded-lg border border-primary-border flex items-center justify-center hover:bg-accent disabled:opacity-40 transition-colors"
                        >
                            <ChevronRight size={14} className="rtl:rotate-180" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
