import { useState, useEffect, useCallback } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { Link } from 'react-router-dom';
import {
    Search, X, ChevronLeft, ChevronRight, AlertCircle,
    Building2, Loader2, Users, Package, ShoppingBag,
    TrendingUp, DollarSign, Receipt,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import adminApi from '@/services/adminApi';
import { ADMIN_NAV_ROUTES, adminVendorEditPath } from '@/config/adminNavigation';
import { useTranslation } from 'react-i18next';

// ── Types ─────────────────────────────────────────────────────────────────────

type SubscriptionStatus = 'active' | 'trial' | 'past_due' | 'cancelled' | 'suspended';

/** Effective status for badges (includes time-based `expired`). */
type SubscriptionDisplayStatus = SubscriptionStatus | 'expired';

interface SubscriptionDisplay {
    status: string;
    expiring_soon: boolean;
    expires_at: string | null;
}

interface VendorPlanRef {
    id: string;
    name: string;
    slug: string;
}

type VendorAccountStatus = 'active' | 'suspended' | 'inactive';

interface VendorFinancials {
    billing_collected: number;
    billing_pending: number;
    invoices_outstanding: number;
    sales_gross: number;
    sales_refunds: number;
    sales_net: number;
    paid_orders_count: number;
    invoices_paid?: number;
    recent_payments?: {
        id: string;
        amount: number;
        method: string;
        status: string;
        paid_at: string | null;
        created_at: string;
    }[];
    recent_invoices?: {
        id: string;
        amount: number;
        status: string;
        due_date: string;
        paid_at: string | null;
        created_at: string;
    }[];
}

interface VendorListItem {
    id: string;
    name: string;
    slug: string;
    plan: VendorPlanRef | null;
    /** Tenant account lifecycle (vendors.status). */
    status: VendorAccountStatus;
    phone: string | null;
    country: string | null;
    /** Raw field for filters and edit form */
    subscription_status: SubscriptionStatus;
    /** Computed: expiry + stored status */
    subscription_display: SubscriptionDisplay;
    is_active: boolean;
    users_count: number;
    branches_count: number;
    products_count: number;
    orders_count: number;
    orders_total: number;
    financials: VendorFinancials;
    created_at: string;
}

interface CurrentSubscription {
    id: string;
    plan: { id: string; name: string; price: number } | null;
    status: string;
    display_status: string;
    expiring_soon: boolean;
    starts_at: string | null;
    expires_at: string | null;
}

interface VendorDetail extends VendorListItem {
    /** Feature keys assigned to this vendor (admin GET detail / PUT response). */
    assigned_feature_keys?: string[];
    timezone: string;
    currency: string;
    plan_expires_at: string | null;
    trial_ends_at: string | null;
    max_branches: number | null;
    max_users: number | null;
    max_products: number | null;
    billing_email: string | null;
    notes: string | null;
    updated_at: string;
    financials: VendorFinancials;
    current_subscription: CurrentSubscription | null;
}

interface CatalogPlan {
    id: string;
    name: string;
    slug: string;
    price: number;
    max_products: number | null;
    max_users: number | null;
    max_branches: number | null;
    is_active: boolean;
}

interface Summary {
    total: number;
    active: number;
    inactive: number;
    trial: number;
    past_due: number;
    account_active?: number;
    account_suspended?: number;
    account_inactive?: number;
    billing_collected?: number;
    billing_pending?: number;
    invoices_outstanding?: number;
    sales_net?: number;
}

interface VendorsResponse {
    data: VendorListItem[];
    meta: { current_page: number; last_page: number; per_page: number; total: number };
    summary: Summary;
}

// ── Helpers ───────────────────────────────────────────────────────────────────


function parseError(err: unknown): string {
    const resp = (err as any)?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors as Record<string, string[]>)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? 'Something went wrong.';
}

function fmtDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function fmtCurrency(n: number): string {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

// ── Badges ────────────────────────────────────────────────────────────────────

const ACCOUNT_META: Record<VendorAccountStatus, { labelKey: string; dot: string; className: string }> = {
    active: { labelKey: 'admin.vendors.accountActive', dot: 'bg-primary', className: 'bg-primary-bg text-primary border border-primary-border' },
    suspended: { labelKey: 'admin.vendors.accountSuspended', dot: 'bg-destructive', className: 'bg-muted text-destructive border border-destructive' },
    inactive: { labelKey: 'admin.vendors.accountInactive', dot: 'bg-muted-foreground', className: 'bg-muted text-muted-foreground border border-primary-border' },
};

function AccountStatusBadge({ status, t }: { status: string; t: (k: string) => string }) {
    const key = (['active', 'suspended', 'inactive'].includes(status) ? status : 'inactive') as VendorAccountStatus;
    const m = ACCOUNT_META[key];
    return (
        <span className={cn('inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium', m.className)}>
            <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', m.dot)} />
            {t(m.labelKey)}
        </span>
    );
}

const STATUS_META: Record<SubscriptionDisplayStatus, { label: string; dot: string; className: string }> = {
    active:    { label: 'Active',    dot: 'bg-primary', className: 'bg-primary-bg text-primary border border-primary-border' },
    trial:     { label: 'Trial',     dot: 'bg-primary-light', className: 'bg-muted text-primary border border-primary-border' },
    past_due:  { label: 'Past Due',  dot: 'bg-destructive', className: 'bg-muted text-destructive border border-destructive' },
    cancelled: { label: 'Cancelled', dot: 'bg-muted-foreground', className: 'bg-muted text-muted-foreground border border-primary-border' },
    suspended: { label: 'Suspended', dot: 'bg-destructive', className: 'bg-muted text-destructive border border-destructive' },
    expired:   { label: 'Expired',   dot: 'bg-primary', className: 'bg-primary-bg text-primary border border-primary-border' },
};

function PlanBadge({ plan, t }: { plan: VendorPlanRef | null; t: (k: string) => string }) {
    if (!plan) {
        return (
            <span className="inline-flex text-xs px-2 py-0.5 rounded-full font-medium bg-muted text-muted-foreground">
                {t('admin.vendors.noPlan')}
            </span>
        );
    }
    return (
        <span className="inline-flex text-xs px-2 py-0.5 rounded-full font-medium bg-primary-bg text-primary">
            {plan.name}
        </span>
    );
}

/** Stored status only (edit form / filters) — no time-based expiry. */
function StatusBadge({ status }: { status: SubscriptionStatus }) {
    const m = STATUS_META[status] ?? STATUS_META.cancelled;
    return (
        <span className={cn('inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium', m.className)}>
            <span className={cn('w-1.5 h-1.5 rounded-full', m.dot)} />
            {m.label}
        </span>
    );
}

/** Effective subscription state for list + detail (expiry-aware). */
function SubscriptionDisplayBadge({ display, t }: { display: SubscriptionDisplay; t: (k: string, o?: object) => string }) {
    const key = display.status as SubscriptionDisplayStatus;
    const m = STATUS_META[key] ?? STATUS_META.cancelled;
    return (
        <span className="inline-flex items-center gap-1.5 flex-wrap">
            <span className={cn('inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium', m.className)}>
                <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', m.dot)} />
                {t(`admin.vendors.subscriptionLabels.${key}`, { defaultValue: m.label })}
            </span>
            {display.expiring_soon && display.status !== 'expired' && (
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-primary-bg text-primary border border-primary-border">
                    {t('admin.vendors.endsSoon')}
                </span>
            )}
        </span>
    );
}

// ── Summary cards ─────────────────────────────────────────────────────────────

function SummaryCards({ summary, isLoading }: { summary?: Summary; isLoading: boolean }) {
    const { t } = useTranslation();
    const cards = [
        { label: t('admin.vendors.summaryTotal'), value: summary?.total, color: 'text-text' },
        { label: t('admin.vendors.summaryAccountActive'), value: summary?.account_active ?? summary?.active, color: 'text-primary' },
        { label: t('admin.vendors.summaryBillingCollected'), value: summary?.billing_collected != null ? fmtCurrency(summary.billing_collected) : '—', color: 'text-primary' },
        { label: t('admin.vendors.summaryBillingPending'), value: summary?.billing_pending != null ? fmtCurrency(summary.billing_pending) : '—', color: 'text-destructive' },
        { label: t('admin.vendors.summarySalesNet'), value: summary?.sales_net != null ? fmtCurrency(summary.sales_net) : '—', color: 'text-text' },
        { label: t('admin.vendors.summaryTrial'), value: summary?.trial, color: 'text-primary' },
        { label: t('admin.vendors.summaryPastDue'), value: summary?.past_due, color: 'text-destructive' },
        { label: t('admin.vendors.summaryInvoicesOutstanding'), value: summary?.invoices_outstanding != null ? fmtCurrency(summary.invoices_outstanding) : '—', color: 'text-destructive' },
    ];

    return (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8 gap-3">
            {cards.map(c => (
                <div key={c.label} className="bg-bg border border-primary-border rounded-xl px-4 py-3">
                    <p className="text-xs text-muted-foreground">{c.label}</p>
                    {isLoading
                        ? <div className="h-6 w-8 rounded shimmer mt-1" />
                        : <p className={cn('text-2xl font-semibold mt-0.5', c.color)}>{c.value ?? 0}</p>
                    }
                </div>
            ))}
        </div>
    );
}

// ── Assign Subscription Panel ─────────────────────────────────────────────────

interface AssignSubPanelProps {
    vendorId: string;
    onClose: () => void;
    onSaved: () => void;
}

function AssignSubscriptionPanel({ vendorId, onClose, onSaved }: AssignSubPanelProps) {
    const { t } = useTranslation();
    const [form, setForm] = useState({
        plan_id:    '',
        status:     'active' as string,
        starts_at:  new Date().toISOString().slice(0, 10),
        expires_at: '',
        notes:      '',
    });
    const [error, setError] = useState<string | null>(null);

    const { data: plansData, isLoading: plansLoading } = useQuery({
        queryKey: ['admin-catalog-plans'],
        queryFn: () => adminApi.get('/plans', { params: { per_page: 100 } }).then(r => r.data.data as CatalogPlan[]),
        staleTime: 120_000,
    });

    const activePlans = plansData?.filter(p => p.is_active) ?? [];

    const mutation = useMutation({
        mutationFn: () => adminApi.post(`/vendors/${vendorId}/subscriptions`, {
            plan_id:    form.plan_id,
            status:     form.status,
            starts_at:  form.starts_at,
            expires_at: form.expires_at || null,
            notes:      form.notes || null,
        }).then(r => r.data),
        onSuccess: () => { onSaved(); onClose(); },
        onError:   (err) => setError(parseError(err)),
    });

    const set = (patch: Partial<typeof form>) => setForm(f => ({ ...f, ...patch }));
    const selected = activePlans.find(p => p.id === form.plan_id);

    return (
        <div className="space-y-5 py-5">
            {error && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0 mt-px" />
                    {error}
                </div>
            )}

            <div className="form-field">
                <label className="form-section-title">{t('admin.subscriptions.colPlan')}</label>
                {plansLoading ? (
                    <div className="h-9 rounded-lg shimmer" />
                ) : (
                    <select value={form.plan_id} onChange={e => set({ plan_id: e.target.value })} className="w-full">
                        <option value="">{t('admin.subscriptions.selectPlan')}</option>
                        {activePlans.map(p => (
                            <option key={p.id} value={p.id}>
                                {p.name} — ${p.price}/mo
                            </option>
                        ))}
                    </select>
                )}
                {selected && (
                    <p className="form-hint">
                        {t('admin.subscriptions.limitsHint', {
                            products: selected.max_products ?? '∞',
                            users: selected.max_users ?? '∞',
                            branches: selected.max_branches ?? '∞',
                        })}
                    </p>
                )}
            </div>

            <div className="form-field">
                <label className="form-section-title">{t('admin.vendors.subscriptionStatus')}</label>
                <select value={form.status} onChange={e => set({ status: e.target.value })} className="w-full">
                    <option value="active">{t('admin.vendors.subscriptionLabels.active')}</option>
                    <option value="trial">{t('admin.vendors.subscriptionLabels.trial')}</option>
                    <option value="past_due">{t('admin.vendors.subscriptionLabels.past_due')}</option>
                </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div className="form-field">
                    <label className="form-section-title">{t('admin.subscriptions.startsAt')}</label>
                    <input type="date" value={form.starts_at} onChange={e => set({ starts_at: e.target.value })} className="w-full" />
                </div>
                <div className="form-field">
                    <label className="form-section-title">{t('admin.subscriptions.expiresAt')}</label>
                    <input type="date" value={form.expires_at} onChange={e => set({ expires_at: e.target.value })} className="w-full" />
                </div>
            </div>

            <div className="form-field">
                <label className="form-section-title">{t('admin.subscriptions.notes')}</label>
                <textarea value={form.notes} onChange={e => set({ notes: e.target.value })} rows={2}
                    placeholder={t('admin.vendors.edit.notesPlaceholder')}
                    className="w-full resize-none" />
            </div>

            <div className="flex items-center gap-2 pt-1">
                <button onClick={onClose}
                    className="flex-1 h-9 rounded-lg text-sm border border-primary-border bg-bg hover:bg-muted transition-colors">
                    {t('common.cancel')}
                </button>
                <button onClick={() => mutation.mutate()} disabled={mutation.isPending || !form.plan_id}
                    className="flex-1 h-9 rounded-lg text-sm bg-primary text-primary-foreground hover:bg-primary-hover disabled:opacity-50 transition-colors flex items-center justify-center gap-2">
                    {mutation.isPending && <Loader2 size={13} className="animate-spin" />}
                    {t('admin.subscriptions.assignSubmit')}
                </button>
            </div>
        </div>
    );
}

// ── Vendor Slide-over ─────────────────────────────────────────────────────────

interface VendorSlideOverProps {
    vendorId: string | null;
    onClose: () => void;
    onUpdated: () => void;
}

function VendorSlideOver({ vendorId, onClose, onUpdated }: VendorSlideOverProps) {
    const { t, i18n } = useTranslation();
    const isRtl = i18n.dir() === 'rtl';
    const [assigning, setAssigning] = useState(false);

    useEffect(() => {
        setAssigning(false);
    }, [vendorId]);

    useEffect(() => {
        if (!vendorId) return;
        const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    }, [vendorId, onClose]);

    const { data, isLoading, isError } = useQuery({
        queryKey: ['admin-vendor', vendorId],
        queryFn: () => adminApi.get(`/vendors/${vendorId}`).then(r => r.data.data as VendorDetail),
        enabled: !!vendorId,
        staleTime: 30_000,
    });

    const show = !!vendorId;

    const Stat = ({ icon: Icon, label, value, sub }: { icon: any; label: string; value: number | string; sub?: string }) => (
        <div className="bg-muted rounded-lg p-3 flex flex-col gap-1">
            <div className="flex items-center gap-1.5 text-muted-foreground">
                <Icon size={13} />
                <span className="text-xs">{label}</span>
            </div>
            <p className="text-xl font-semibold leading-none">{value}</p>
            {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
    );

    const LimitRow = ({ label, used, max }: { label: string; used: number; max: number | null }) => {
        const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
        return (
            <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-medium">{used}{max != null ? ` / ${max}` : ''}</span>
                </div>
                {max != null && (
                    <div className="h-1 rounded-full bg-muted overflow-hidden">
                        <div className={cn('h-full rounded-full transition-all', pct >= 90 ? 'bg-destructive' : pct >= 70 ? 'bg-primary-light' : 'bg-primary')}
                            style={{ width: `${pct}%` }} />
                    </div>
                )}
            </div>
        );
    };

    return (
        <>
            <div className={cn('fixed inset-0 z-40 bg-black/40 transition-opacity duration-300', show ? 'opacity-100' : 'opacity-0 pointer-events-none')}
                onClick={onClose} />
            <div className={cn('fixed inset-y-0 end-0 z-50 w-full max-w-lg bg-bg border-s border-primary-border shadow-2xl flex flex-col transition-transform duration-300',
                show ? 'translate-x-0' : isRtl ? '-translate-x-full' : 'translate-x-full')}>
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-primary-border/40 shrink-0">
                    <h2 className="text-base font-semibold">
                        {assigning ? t('admin.subscriptions.assignTitle') : t('admin.vendors.detailTitle')}
                    </h2>
                    <div className="flex items-center gap-2">
                        {!assigning && data && (
                            <>
                                <button onClick={() => setAssigning(true)}
                                    className="flex items-center gap-1.5 h-8 px-3 rounded-lg text-sm border border-primary-border hover:bg-muted transition-colors text-xs">
                                    + {t('admin.subscriptions.title')}
                                </button>
                                <Link
                                    to={adminVendorEditPath(data.id)}
                                    className="flex items-center gap-1.5 h-8 px-3 rounded-lg text-sm border border-primary-border hover:bg-muted transition-colors"
                                >
                                    {t('common.edit')}
                                </Link>
                            </>
                        )}
                        <button onClick={onClose} className="p-1 rounded-md text-muted-foreground hover:text-text hover:bg-muted transition-colors">
                            <X size={16} />
                        </button>
                    </div>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto px-6">
                    {isLoading && (
                        <div className="flex items-center justify-center h-40">
                            <Loader2 size={20} className="animate-spin text-muted-foreground" />
                        </div>
                    )}
                    {isError && (
                        <div className="mt-6 alert alert-danger">
                            <AlertCircle size={14} className="shrink-0 mt-px" />
                            {t('admin.vendors.detailLoadFailed')}
                        </div>
                    )}

                    {data && !assigning && (
                        <div className="divide-y divide-primary-border/50">
                            {/* Identity */}
                            <div className="py-5">
                                <div className="flex items-start gap-3">
                                    <div className="w-10 h-10 rounded-lg bg-primary-bg text-primary flex items-center justify-center text-base font-bold shrink-0">
                                        {data.name.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h3 className="text-base font-semibold">{data.name}</h3>
                                            <AccountStatusBadge status={data.status} t={t} />
                                            <PlanBadge plan={data.plan} t={t} />
                                            <SubscriptionDisplayBadge display={data.subscription_display} t={t} />
                                        </div>
                                        <p className="text-xs text-muted-foreground font-mono mt-0.5">{data.slug}</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">
                                            {data.timezone} · {data.currency} · Joined {fmtDate(data.created_at)}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Stats */}
                            <div className="py-5 grid grid-cols-2 gap-2">
                                <Stat icon={Users}       label={t('admin.vendors.colUsers')}    value={data.users_count}    />
                                <Stat icon={Building2}   label={t('admin.vendors.statsBranches')} value={data.branches_count} />
                                <Stat icon={Package}     label={t('admin.vendors.statsProducts')} value={data.products_count} />
                                <Stat icon={ShoppingBag} label={t('admin.vendors.colOrders')}   value={data.financials?.paid_orders_count ?? data.orders_count} sub={t('admin.vendors.statsPaidOrders')} />
                            </div>

                            {/* Financials */}
                            {data.financials && (
                                <div className="py-5 space-y-4">
                                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.vendors.financialsTitle')}</p>

                                    <div className="grid grid-cols-2 gap-2">
                                        <Stat icon={DollarSign} label={t('admin.vendors.billingCollected')} value={fmtCurrency(data.financials.billing_collected)} />
                                        <Stat icon={Receipt} label={t('admin.vendors.billingPending')} value={fmtCurrency(data.financials.billing_pending)} />
                                        <Stat icon={TrendingUp} label={t('admin.vendors.salesNet')} value={fmtCurrency(data.financials.sales_net)} sub={t('admin.vendors.salesGrossRefunds', { gross: fmtCurrency(data.financials.sales_gross), refunds: fmtCurrency(data.financials.sales_refunds) })} />
                                        <Stat icon={Receipt} label={t('admin.vendors.invoicesOutstanding')} value={fmtCurrency(data.financials.invoices_outstanding)} />
                                    </div>

                                    {(data.financials.recent_payments?.length ?? 0) > 0 && (
                                        <div className="space-y-2">
                                            <p className="text-xs font-medium text-muted-foreground">{t('admin.vendors.recentPayments')}</p>
                                            {data.financials.recent_payments!.map((p) => (
                                                <div key={p.id} className="flex items-center justify-between text-sm rounded-lg border border-primary-border/60 px-3 py-2">
                                                    <span className="text-muted-foreground capitalize">{p.method} · {p.status}</span>
                                                    <span className="font-medium tabular-nums">{fmtCurrency(p.amount)}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {(data.financials.recent_invoices?.length ?? 0) > 0 && (
                                        <div className="space-y-2">
                                            <p className="text-xs font-medium text-muted-foreground">{t('admin.vendors.recentInvoices')}</p>
                                            {data.financials.recent_invoices!.map((inv) => (
                                                <div key={inv.id} className="flex items-center justify-between text-sm rounded-lg border border-primary-border/60 px-3 py-2">
                                                    <span className="text-muted-foreground capitalize">{inv.status} · {fmtDate(inv.due_date)}</span>
                                                    <span className="font-medium tabular-nums">{fmtCurrency(inv.amount)}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Subscription */}
                            <div className="py-5 space-y-3">
                                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Subscription</p>
                                {data.current_subscription ? (
                                    <div className="space-y-2 text-sm">
                                        {data.current_subscription.plan && (
                                            <div className="flex justify-between">
                                                <span className="text-muted-foreground">Plan</span>
                                                <span className="font-medium">{data.current_subscription.plan.name} <span className="text-muted-foreground font-normal">(${data.current_subscription.plan.price}/mo)</span></span>
                                            </div>
                                        )}
                                        <div className="flex justify-between items-start gap-2">
                                            <span className="text-muted-foreground shrink-0">Status</span>
                                            <SubscriptionDisplayBadge
                                                display={{
                                                    status: data.current_subscription.display_status,
                                                    expiring_soon: data.current_subscription.expiring_soon,
                                                    expires_at: data.current_subscription.expires_at,
                                                }}
                                                t={t}
                                            />
                                        </div>
                                        {data.current_subscription.starts_at && (
                                            <div className="flex justify-between"><span className="text-muted-foreground">Started</span><span className="font-medium">{fmtDate(data.current_subscription.starts_at)}</span></div>
                                        )}
                                        {data.current_subscription.expires_at && (
                                            <div className="flex justify-between"><span className="text-muted-foreground">Expires</span><span className="font-medium">{fmtDate(data.current_subscription.expires_at)}</span></div>
                                        )}
                                        {data.billing_email && (
                                            <div className="flex justify-between gap-4"><span className="text-muted-foreground shrink-0">Billing email</span><span className="font-medium truncate">{data.billing_email}</span></div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="flex items-center justify-between rounded-lg border border-dashed border-primary-border px-3 py-3">
                                        <p className="text-sm text-muted-foreground">No subscription assigned.</p>
                                        <button onClick={() => setAssigning(true)}
                                            className="text-xs h-7 px-3 rounded-lg border border-primary-border bg-bg hover:bg-muted transition-colors">
                                            + Assign
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Feature limits */}
                            <div className="py-5 space-y-3">
                                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Feature Usage / Limits</p>
                                <div className="space-y-3">
                                    <LimitRow label="Branches" used={data.branches_count} max={data.max_branches} />
                                    <LimitRow label="Users"    used={data.users_count}    max={data.max_users} />
                                    <LimitRow label="Products" used={data.products_count} max={data.max_products} />
                                </div>
                            </div>

                            {/* Notes */}
                            {data.notes && (
                                <div className="py-5">
                                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Admin Notes</p>
                                    <p className="text-sm text-text whitespace-pre-wrap">{data.notes}</p>
                                </div>
                            )}
                        </div>
                    )}

                    {data && assigning && (
                        <AssignSubscriptionPanel
                            vendorId={data.id}
                            onClose={() => setAssigning(false)}
                            onSaved={() => { onUpdated(); setAssigning(false); }}
                        />
                    )}
                </div>
            </div>
        </>
    );
}

// ── Filter bar ────────────────────────────────────────────────────────────────

interface Filters { search: string; plan_id: string; subscription_status: string; account_status: string }

function FilterBar({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
    const { t } = useTranslation();
    const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
    const hasFilters = !!filters.plan_id || !!filters.subscription_status
        || filters.account_status === 'all'
        || filters.account_status === 'suspended'
        || filters.account_status === 'inactive';

    const { data: plansForFilter, isLoading: plansFilterLoading } = useQuery({
        queryKey: ['admin-catalog-plans'],
        queryFn: () => adminApi.get('/plans').then(r => r.data.data as CatalogPlan[]),
        staleTime: 120_000,
    });

    return (
        <div className="grid grid-cols-1 items-center gap-2 md:grid-cols-2 xl:grid-cols-5">
            <div className="search-field md:col-span-2 xl:col-span-2 w-full">
                <Search size={14} />
                <input value={filters.search} onChange={e => set({ search: e.target.value })}
                    placeholder="Search by name or slug…" className="w-full" />
                {filters.search && (
                    <button type="button" onClick={() => set({ search: '' })} className="search-clear">
                        <X size={13} />
                    </button>
                )}
            </div>

            <select
                value={filters.plan_id}
                onChange={e => set({ plan_id: e.target.value })}
                disabled={plansFilterLoading}
                className="w-full"
            >
                <option value="">All plans</option>
                {(plansForFilter ?? []).map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                ))}
            </select>

            <select value={filters.subscription_status} onChange={e => set({ subscription_status: e.target.value })}
                className="h-9 w-full px-3 rounded-lg border border-primary-border bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                <option value="">{t('admin.vendors.filterAllSubscriptions')}</option>
                <option value="active">Active</option>
                <option value="trial">Trial</option>
                <option value="past_due">Past Due</option>
                <option value="cancelled">Cancelled</option>
                <option value="suspended">Suspended</option>
            </select>

            <select value={filters.account_status} onChange={e => set({ account_status: e.target.value })}
                className="h-9 w-full px-3 rounded-lg border border-primary-border bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                <option value="">{t('admin.vendors.filterAccountDefault')}</option>
                <option value="all">{t('admin.vendors.filterAccountAll')}</option>
                <option value="active">{t('admin.vendors.filterAccountActiveOnly')}</option>
                <option value="suspended">{t('admin.vendors.filterAccountSuspended')}</option>
                <option value="inactive">{t('admin.vendors.filterAccountInactive')}</option>
            </select>

            {hasFilters && (
                <button onClick={() => onChange({ search: filters.search, plan_id: '', subscription_status: '', account_status: '' })}
                    className="h-9 w-full xl:w-auto px-3 rounded-lg text-sm border border-primary-border bg-bg text-muted-foreground hover:text-text hover:bg-muted transition-colors flex items-center justify-center gap-1.5">
                    <X size={13} />
                    Clear filters
                </button>
            )}
        </div>
    );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function AdminVendorsPage() {
    const { t } = useTranslation();
    const queryClient = useQueryClient();

    const [filters, setFilters] = useState<Filters>({ search: '', plan_id: '', subscription_status: '', account_status: '' });
    const [page, setPage]       = useState(1);
    const [slideId, setSlideId] = useState<string | null>(null);

    const debouncedSearch = useDebouncedValue(filters.search, 300);

    useEffect(() => { setPage(1); }, [debouncedSearch, filters.plan_id, filters.subscription_status, filters.account_status]);

    const { data, isLoading, isError } = useQuery({
        queryKey: ['admin-vendors', debouncedSearch, filters.plan_id, filters.subscription_status, filters.account_status, page],
        queryFn: () => adminApi.get('/vendors', {
            params: {
                search:   debouncedSearch || undefined,
                plan_id:  filters.plan_id || undefined,
                subscription_status: filters.subscription_status || undefined,
                account_status: filters.account_status === '' ? undefined : filters.account_status,
                page,
                per_page: 25,
            },
        }).then(r => r.data as VendorsResponse),
        staleTime: 60_000,
        placeholderData: prev => prev,
    });

    const vendors  = data?.data ?? [];
    const meta     = data?.meta;
    const summary  = data?.summary;

    const invalidate = useCallback(() => {
        queryClient.invalidateQueries({ queryKey: ['admin-vendors'] });
        if (slideId) queryClient.invalidateQueries({ queryKey: ['admin-vendor', slideId] });
    }, [queryClient, slideId]);

    const toggleStatusMutation = useMutation({
        mutationFn: (vendorId: string) => adminApi.post(`/vendors/${vendorId}/toggle-status`),
        onSuccess: (_d, vendorId) => {
            queryClient.invalidateQueries({ queryKey: ['admin-vendors'] });
            queryClient.invalidateQueries({ queryKey: ['admin-vendor', vendorId] });
        },
    });

    return (
        <section className="space-y-6">
            {/* Header */}
            <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight">{t('admin.vendors.title')}</h1>
                        <p className="text-sm text-muted-foreground mt-0.5">
                            {t('admin.vendors.subtitle')}
                        </p>
                    </div>
                    <Link
                        to={ADMIN_NAV_ROUTES.vendorCreate}
                        className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover flex items-center"
                    >
                        {t('admin.vendors.addVendor')}
                    </Link>
                </div>
            </div>

            <SummaryCards summary={summary} isLoading={isLoading && !data} />

            <FilterBar filters={filters} onChange={f => setFilters(f)} />

            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0 mt-px" />
                    {t('admin.vendors.loadFailed')}
                </div>
            )}

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full min-w-[1100px]">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.vendors.colVendor')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden sm:table-cell">{t('admin.vendors.colPlan')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.vendors.colAccount')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">{t('admin.vendors.colSubscription')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">{t('admin.vendors.colUsers')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden lg:table-cell">{t('admin.vendors.colOrders')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden lg:table-cell">{t('admin.vendors.colBillingCollected')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden xl:table-cell">{t('admin.vendors.colSalesNet')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden xl:table-cell">{t('admin.vendors.colJoined')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider whitespace-nowrap">{t('admin.vendors.colActions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading && !data && Array.from({ length: 6 }).map((_, i) => (
                            <tr key={i} className="border-b border-primary-border/40 last:border-0">
                                <td className="py-3 px-4"><div className="shimmer h-4 w-28 rounded" style={{ animationDelay: `${i * 50}ms` }} /><div className="shimmer h-3 w-20 rounded mt-1" style={{ animationDelay: `${i * 50 + 10}ms` }} /></td>
                                <td className="py-3 px-4 hidden md:table-cell"><div className="shimmer h-5 w-16 rounded-full" style={{ animationDelay: `${i * 50 + 15}ms` }} /></td>
                                <td className="py-3 px-4 hidden sm:table-cell"><div className="shimmer h-5 w-14 rounded-full" style={{ animationDelay: `${i * 50 + 20}ms` }} /></td>
                                <td className="py-3 px-4 hidden md:table-cell"><div className="shimmer h-4 w-20 rounded" style={{ animationDelay: `${i * 50 + 25}ms` }} /></td>
                                <td className="py-3 px-4 hidden lg:table-cell" />
                                <td className="py-3 px-4 hidden lg:table-cell" />
                                <td className="py-3 px-4 hidden xl:table-cell" />
                                <td className="py-3 px-4" />
                            </tr>
                        ))}

                        {!isLoading && !isError && vendors.length === 0 && (
                            <tr><td colSpan={10}>
                                <div className="empty-state py-16">
                                    <Building2 size={28} className="empty-state-icon" />
                                    <p className="empty-state-title">{t('admin.vendors.noVendors')}</p>
                                </div>
                            </td></tr>
                        )}

                        {vendors.map(v => (
                            <tr key={v.id}
                                onClick={() => setSlideId(v.id)}
                                className="clickable group border-b border-primary-border/40">
                                <td className="py-3 px-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-primary-bg text-primary flex items-center justify-center text-sm font-bold shrink-0">
                                            {v.name.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium truncate">{v.name}</p>
                                            <p className="text-xs text-muted-foreground font-mono truncate">{v.slug}</p>
                                        </div>
                                    </div>
                                </td>
                                <td className="py-3 px-4 hidden sm:table-cell">
                                    <PlanBadge plan={v.plan} t={t} />
                                </td>
                                <td className="py-3 px-4">
                                    <AccountStatusBadge status={v.status} t={t} />
                                </td>
                                <td className="py-3 px-4 hidden md:table-cell">
                                    <SubscriptionDisplayBadge display={v.subscription_display} t={t} />
                                </td>
                                <td className="py-3 px-4 text-sm text-end hidden md:table-cell">
                                    <span className={cn(v.users_count > 0 ? 'font-medium' : 'text-muted-foreground')}>
                                        {v.users_count}
                                    </span>
                                </td>
                                <td className="py-3 px-4 text-sm text-end hidden lg:table-cell">
                                    <span className={cn(v.orders_count > 0 ? 'font-medium' : 'text-muted-foreground')}>
                                        {v.orders_count > 0 ? v.orders_count.toLocaleString() : '—'}
                                    </span>
                                </td>
                                <td className="py-3 px-4 text-sm font-medium text-end hidden lg:table-cell text-primary">
                                    {(v.financials?.billing_collected ?? 0) > 0
                                        ? fmtCurrency(v.financials.billing_collected)
                                        : <span className="text-muted-foreground font-normal">—</span>}
                                </td>
                                <td className="py-3 px-4 text-sm font-medium text-end hidden xl:table-cell">
                                    {(v.financials?.sales_net ?? v.orders_total) > 0
                                        ? fmtCurrency(v.financials?.sales_net ?? v.orders_total)
                                        : <span className="text-muted-foreground">—</span>}
                                </td>
                                <td className="py-3 px-4 text-sm text-muted-foreground text-end hidden xl:table-cell">
                                    {fmtDate(v.created_at)}
                                </td>
                                <td className="py-3 px-4 text-end" onClick={(e) => e.stopPropagation()}>
                                    <div className="flex items-center justify-end gap-1">
                                        <Link
                                            to={adminVendorEditPath(v.id)}
                                            className="h-8 px-2.5 rounded-lg text-xs font-medium border border-primary-border bg-bg hover:bg-muted inline-flex items-center"
                                        >
                                            {t('common.edit')}
                                        </Link>
                                        <button
                                            type="button"
                                            disabled={toggleStatusMutation.isPending}
                                            onClick={() => toggleStatusMutation.mutate(v.id)}
                                            className={cn(
                                                'h-8 px-2.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50',
                                                v.status === 'active'
                                                    ? 'border-destructive text-destructive hover:bg-muted'
                                                    : 'border-primary-border text-primary hover:bg-primary-bg'
                                            )}
                                        >
                                            {v.status === 'active' ? t('admin.vendors.suspend') : t('admin.vendors.activate')}
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                </div>

                {/* Pagination */}
                {meta && meta.last_page > 1 && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-primary-border/40 bg-muted">
                        <p className="text-xs text-muted-foreground">
                            {t('admin.vendors.showing', { from: (meta.current_page - 1) * meta.per_page + 1, to: Math.min(meta.current_page * meta.per_page, meta.total), total: meta.total })}
                        </p>
                        <div className="flex items-center gap-1">
                            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={meta.current_page === 1}
                                className="p-1.5 rounded-md border border-primary-border bg-bg text-muted-foreground hover:text-text hover:bg-muted disabled:opacity-40 transition-colors">
                                <ChevronLeft size={14} className="rtl:rotate-180" />
                            </button>
                            <span className="px-3 text-xs text-muted-foreground">{meta.current_page} / {meta.last_page}</span>
                            <button onClick={() => setPage(p => Math.min(meta.last_page, p + 1))} disabled={meta.current_page === meta.last_page}
                                className="p-1.5 rounded-md border border-primary-border bg-bg text-muted-foreground hover:text-text hover:bg-muted disabled:opacity-40 transition-colors">
                                <ChevronRight size={14} className="rtl:rotate-180" />
                            </button>
                        </div>
                    </div>
                )}

                {meta && meta.last_page <= 1 && !isLoading && vendors.length > 0 && (
                    <div className="px-4 py-3 border-t border-primary-border/40 bg-muted text-xs text-muted-foreground">
                        {t('admin.vendors.totalCount', { count: meta.total })}
                    </div>
                )}
            </div>

            <VendorSlideOver
                vendorId={slideId}
                onClose={() => setSlideId(null)}
                onUpdated={invalidate}
            />
        </section>
    );
}
