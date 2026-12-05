import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, AlertCircle, X, Pencil, ChevronLeft, ChevronRight } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import adminApi from '@/services/adminApi';
import { adminVendorEditPath } from '@/config/adminNavigation';
import { useTranslation } from 'react-i18next';

type SubStatus = 'active' | 'trial' | 'past_due' | 'cancelled' | 'suspended' | 'expired';

interface SubscriptionRow {
    id: string;
    vendor: { id: string; name: string; slug: string } | null;
    plan: { id: string; name: string; price: number } | null;
    status: SubStatus;
    starts_at: string | null;
    expires_at: string | null;
    notes: string | null;
    created_at: string;
}

interface PlanOption {
    id: string;
    name: string;
    slug: string;
    price: number;
    is_active: boolean;
}

interface SubscriptionsResponse {
    data: SubscriptionRow[];
    meta: { current_page: number; last_page: number; per_page: number; total: number };
}

function parseError(err: unknown): string {
    const resp = (err as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } })?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? 'Something went wrong.';
}

function fmtDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

const STATUS_CLASS: Record<string, string> = {
    active: 'bg-primary-bg text-primary border border-primary-border',
    trial: 'bg-muted text-primary border border-primary-border',
    past_due: 'bg-muted text-destructive border border-destructive',
    cancelled: 'bg-muted text-muted-foreground border border-primary-border',
    suspended: 'bg-muted text-destructive border border-destructive',
    expired: 'bg-primary-bg text-primary border border-primary-border',
};

interface EditModalProps {
    open: boolean;
    sub: SubscriptionRow | null;
    plans: PlanOption[];
    onClose: () => void;
    onSaved: () => void;
}

function EditSubscriptionModal({ open, sub, plans, onClose, onSaved }: EditModalProps) {
    const { t } = useTranslation();
    const [form, setForm] = useState({
        plan_id: '',
        status: 'active' as SubStatus,
        starts_at: '',
        expires_at: '',
        notes: '',
    });
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (open && sub) {
            setError(null);
            setForm({
                plan_id: sub.plan?.id ?? '',
                status: sub.status,
                starts_at: sub.starts_at?.slice(0, 10) ?? '',
                expires_at: sub.expires_at?.slice(0, 10) ?? '',
                notes: sub.notes ?? '',
            });
        }
    }, [open, sub]);

    useEffect(() => {
        if (!open) return;
        const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    }, [open, onClose]);

    const mutation = useMutation({
        mutationFn: () =>
            adminApi.put(`/subscriptions/${sub!.id}`, {
                plan_id: form.plan_id || undefined,
                status: form.status,
                starts_at: form.starts_at || undefined,
                expires_at: form.expires_at || null,
                notes: form.notes.trim() || null,
            }),
        onSuccess: () => { onSaved(); onClose(); },
        onError: (err) => setError(parseError(err)),
    });

    if (!open || !sub) return null;

    const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
    const activePlans = plans.filter((p) => p.is_active);

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel modal-panel-lg">
                <div className="modal-header">
                    <h2 className="modal-title">{t('admin.subscriptions.editTitle')}</h2>
                    <button type="button" onClick={onClose} className="modal-close">
                        <X size={16} />
                    </button>
                </div>
                <div className="modal-body space-y-3">
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0" />
                            {error}
                        </div>
                    )}
                    <div className="form-field">
                        <label className="form-label">{t('admin.subscriptions.colPlan')}</label>
                        <select value={form.plan_id} onChange={(e) => set({ plan_id: e.target.value })} className="w-full">
                            <option value="">—</option>
                            {activePlans.map((p) => (
                                <option key={p.id} value={p.id}>{p.name} — ${p.price}/mo</option>
                            ))}
                        </select>
                    </div>
                    <div className="form-field">
                        <label className="form-label">{t('admin.vendors.subscriptionStatus')}</label>
                        <select value={form.status} onChange={(e) => set({ status: e.target.value as SubStatus })} className="w-full">
                            {(['active', 'trial', 'past_due', 'cancelled', 'suspended', 'expired'] as SubStatus[]).map((s) => (
                                <option key={s} value={s}>{t(`admin.vendors.subscriptionLabels.${s}`, { defaultValue: s })}</option>
                            ))}
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="form-field">
                            <label className="form-label">{t('admin.subscriptions.startsAt')}</label>
                            <input type="date" value={form.starts_at} onChange={(e) => set({ starts_at: e.target.value })} className="w-full" />
                        </div>
                        <div className="form-field">
                            <label className="form-label">{t('admin.subscriptions.expiresAt')}</label>
                            <input type="date" value={form.expires_at} onChange={(e) => set({ expires_at: e.target.value })} className="w-full" />
                        </div>
                    </div>
                    <div className="form-field">
                        <label className="form-label">{t('admin.subscriptions.notes')}</label>
                        <textarea value={form.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} className="w-full resize-none" />
                    </div>
                </div>
                <div className="modal-footer">
                    <button type="button" onClick={onClose} className="btn btn-ghost">{t('common.cancel')}</button>
                    <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className="btn btn-primary">
                        {mutation.isPending && <Loader2 size={13} className="animate-spin" />}
                        {t('admin.subscriptions.save')}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function AdminSubscriptionsPage() {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const [statusFilter, setStatusFilter] = useState('');
    const [vendorFilter, setVendorFilter] = useState('');
    const [page, setPage] = useState(1);
    const [editing, setEditing] = useState<SubscriptionRow | null>(null);

    useEffect(() => { setPage(1); }, [statusFilter, vendorFilter]);

    const { data, isLoading, isError } = useQuery({
        queryKey: ['admin-subscriptions', statusFilter, vendorFilter, page],
        queryFn: () =>
            adminApi.get('/subscriptions', {
                params: {
                    status: statusFilter || undefined,
                    vendor_id: vendorFilter || undefined,
                    page,
                    per_page: 25,
                },
            }).then((r) => r.data as SubscriptionsResponse),
        staleTime: 60_000,
        placeholderData: (prev) => prev,
    });

    const { data: plans = [] } = useQuery({
        queryKey: ['admin-catalog-plans'],
        queryFn: () => adminApi.get('/plans', { params: { per_page: 100 } }).then((r) => r.data.data as PlanOption[]),
        staleTime: 120_000,
    });

    const { data: vendors = [] } = useQuery({
        queryKey: ['admin-vendors-options'],
        queryFn: () =>
            adminApi.get('/vendors', { params: { account_status: 'all', per_page: 200 } }).then(
                (r) => r.data.data as { id: string; name: string; slug: string }[]
            ),
        staleTime: 120_000,
    });

    const subs = data?.data ?? [];
    const meta = data?.meta;

    const invalidate = () => {
        queryClient.invalidateQueries({ queryKey: ['admin-subscriptions'] });
        queryClient.invalidateQueries({ queryKey: ['admin-vendors'] });
    };

    return (
        <section className="space-y-6">
            <div>
                <h1 className="text-2xl font-semibold tracking-tight">{t('admin.subscriptions.title')}</h1>
                <p className="text-sm text-muted-foreground mt-0.5">{t('admin.subscriptions.subtitle')}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-2xl">
                <select value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} className="h-9 w-full px-3 rounded-lg border border-primary-border bg-bg text-sm">
                    <option value="">{t('admin.subscriptions.allVendors')}</option>
                    {vendors.map((v) => (
                        <option key={v.id} value={v.id}>{v.name}</option>
                    ))}
                </select>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 w-full px-3 rounded-lg border border-primary-border bg-bg text-sm">
                    <option value="">{t('admin.vendors.filterAllSubscriptions')}</option>
                    {(['active', 'trial', 'past_due', 'cancelled', 'suspended', 'expired'] as SubStatus[]).map((s) => (
                        <option key={s} value={s}>{t(`admin.vendors.subscriptionLabels.${s}`, { defaultValue: s })}</option>
                    ))}
                </select>
            </div>

            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0" />
                    {t('admin.subscriptions.loadFailed')}
                </div>
            )}

            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px]">
                        <thead>
                            <tr className="border-b border-primary-border/40 bg-muted">
                                <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.subscriptions.colVendor')}</th>
                                <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.subscriptions.colPlan')}</th>
                                <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.vendors.colSubscription')}</th>
                                <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">{t('admin.subscriptions.startsAt')}</th>
                                <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">{t('admin.subscriptions.expiresAt')}</th>
                                <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.vendors.colActions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading && !data && (
                                <tr>
                                    <td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                                        <Loader2 size={18} className="animate-spin inline-block" />
                                    </td>
                                </tr>
                            )}
                            {!isLoading && subs.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                                        {t('admin.subscriptions.empty')}
                                    </td>
                                </tr>
                            )}
                            {subs.map((row) => (
                                <tr key={row.id} className="border-b border-primary-border/40 last:border-0">
                                    <td className="py-3 px-4">
                                        {row.vendor ? (
                                            <Link to={adminVendorEditPath(row.vendor.id)} className="text-sm font-medium hover:underline">
                                                {row.vendor.name}
                                            </Link>
                                        ) : (
                                            <span className="text-sm text-muted-foreground">—</span>
                                        )}
                                    </td>
                                    <td className="py-3 px-4 text-sm">{row.plan?.name ?? '—'}</td>
                                    <td className="py-3 px-4">
                                        <span className={cn('inline-flex text-xs px-2 py-0.5 rounded-full font-medium', STATUS_CLASS[row.status] ?? STATUS_CLASS.cancelled)}>
                                            {t(`admin.vendors.subscriptionLabels.${row.status}`, { defaultValue: row.status })}
                                        </span>
                                    </td>
                                    <td className="py-3 px-4 text-sm text-muted-foreground hidden md:table-cell">{fmtDate(row.starts_at)}</td>
                                    <td className="py-3 px-4 text-sm text-muted-foreground hidden md:table-cell">{fmtDate(row.expires_at)}</td>
                                    <td className="py-3 px-4 text-end">
                                        <button
                                            type="button"
                                            onClick={() => setEditing(row)}
                                            className="h-8 px-2.5 rounded-lg text-xs font-medium border border-primary-border bg-bg hover:bg-muted inline-flex items-center gap-1"
                                        >
                                            <Pencil size={12} />
                                            {t('common.edit')}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {meta && meta.last_page > 1 && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-primary-border/40 bg-muted">
                        <p className="text-xs text-muted-foreground">
                            {t('admin.vendors.showing', {
                                from: (meta.current_page - 1) * meta.per_page + 1,
                                to: Math.min(meta.current_page * meta.per_page, meta.total),
                                total: meta.total,
                            })}
                        </p>
                        <div className="flex items-center gap-1">
                            <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={meta.current_page === 1}
                                className="p-1.5 rounded-md border border-primary-border bg-bg disabled:opacity-40">
                                <ChevronLeft size={14} className="rtl:rotate-180" />
                            </button>
                            <span className="px-3 text-xs text-muted-foreground">{meta.current_page} / {meta.last_page}</span>
                            <button type="button" onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))} disabled={meta.current_page === meta.last_page}
                                className="p-1.5 rounded-md border border-primary-border bg-bg disabled:opacity-40">
                                <ChevronRight size={14} className="rtl:rotate-180" />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <EditSubscriptionModal
                open={!!editing}
                sub={editing}
                plans={plans}
                onClose={() => setEditing(null)}
                onSaved={invalidate}
            />
        </section>
    );
}
