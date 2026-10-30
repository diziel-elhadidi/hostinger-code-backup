import { useState, useEffect, useMemo } from 'react';
import {
    Plus, Pencil, Loader2, AlertCircle, X, TrendingUp, TrendingDown,
    DollarSign, Layers, Ban, Search, Lock,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import adminApi from '@/services/adminApi';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

type EntryType = 'revenue' | 'expense';
type EntryStatus = 'confirmed' | 'pending' | 'void';
type TabKey = 'all' | 'revenue' | 'expense' | 'categories';

interface FinanceCategory {
    id: string;
    type: EntryType;
    name: string;
    slug: string;
    description: string | null;
    color: string | null;
    is_system: boolean;
    is_active: boolean;
    sort_order: number;
}

interface FinanceEntry {
    id: string;
    type: EntryType;
    category: { id: string; type: EntryType; name: string; slug: string; color: string | null } | null;
    amount: number;
    currency: string;
    title: string;
    description: string | null;
    entry_date: string;
    status: EntryStatus;
    vendor: { id: string; name: string; slug: string } | null;
    billing_payment_id: string | null;
    reference: string | null;
    payment_method: string | null;
    recurring: string;
    notes: string | null;
    created_at: string;
}

interface FinanceSummary {
    revenue_total: number;
    expense_total: number;
    net_profit: number;
    pending_revenue: number;
    pending_expense: number;
    revenue_by_category: { category_id: string; name: string; slug: string; total: number }[];
    expense_by_category: { category_id: string; name: string; slug: string; total: number }[];
    monthly: { month: string; revenue: number; expense: number; net: number }[];
    period: { from: string; to: string };
}

interface VendorOption { id: string; name: string; slug: string }

interface EntryForm {
    type: EntryType;
    category_id: string;
    amount: string;
    title: string;
    description: string;
    entry_date: string;
    status: EntryStatus;
    vendor_id: string;
    reference: string;
    payment_method: string;
    recurring: string;
    notes: string;
}

const PAYMENT_METHODS = ['cash', 'card', 'bank_transfer', 'online', 'stripe', 'other'] as const;
const RECURRING_OPTS = ['none', 'monthly', 'yearly'] as const;

const EMPTY_ENTRY: EntryForm = {
    type: 'revenue',
    category_id: '',
    amount: '',
    title: '',
    description: '',
    entry_date: new Date().toISOString().slice(0, 10),
    status: 'confirmed',
    vendor_id: '',
    reference: '',
    payment_method: '',
    recurring: 'none',
    notes: '',
};

const STATUS_CLS: Record<EntryStatus, string> = {
    confirmed: 'bg-primary-bg text-primary border border-primary-border',
    pending: 'bg-muted text-primary border border-primary-border',
    void: 'bg-muted text-muted-foreground border border-primary-border',
};

function parseError(err: unknown): string {
    const resp = (err as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } })?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? 'Something went wrong.';
}

function fmtCurrency(n: number, currency = 'USD'): string {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(n);
}

function fmtDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function financeCategoryLabel(t: TFunction, cat: { slug: string; name: string }): string {
    return t(`admin.finance.categories.${cat.slug}`, { defaultValue: cat.name });
}

function financePaymentMethodLabel(t: TFunction, method: string): string {
    return t(`admin.finance.paymentMethod.${method}`, { defaultValue: method });
}

function fmtMonth(key: string): string {
    const [year, month] = key.split('-');
    const d = new Date(Number(year), Number(month) - 1, 1);
    return d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
}

function StatusBadge({ status }: { status: EntryStatus }) {
    const { t } = useTranslation();
    const labels: Record<EntryStatus, string> = {
        confirmed: t('admin.finance.statusConfirmed'),
        pending: t('admin.finance.statusPending'),
        void: t('admin.finance.statusVoid'),
    };
    return (
        <span className={cn('inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium', STATUS_CLS[status])}>
            {labels[status]}
        </span>
    );
}

function TypeBadge({ type }: { type: EntryType }) {
    const { t } = useTranslation();
    return (
        <span className={cn(
            'inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium border',
            type === 'revenue'
                ? 'bg-primary-bg text-primary border-primary-border'
                : 'bg-muted text-destructive border-destructive/30',
        )}>
            {type === 'revenue' ? t('admin.finance.tabRevenue') : t('admin.finance.tabExpense')}
        </span>
    );
}

function SummaryCards({ summary, isLoading }: { summary?: FinanceSummary; isLoading: boolean }) {
    const { t } = useTranslation();
    const cards = [
        { label: t('admin.finance.summaryRevenue'), value: summary ? fmtCurrency(summary.revenue_total) : '—', icon: TrendingUp, color: 'text-primary' },
        { label: t('admin.finance.summaryExpense'), value: summary ? fmtCurrency(summary.expense_total) : '—', icon: TrendingDown, color: 'text-destructive' },
        { label: t('admin.finance.summaryNet'), value: summary ? fmtCurrency(summary.net_profit) : '—', icon: DollarSign, color: summary && summary.net_profit >= 0 ? 'text-primary' : 'text-destructive' },
        { label: t('admin.finance.summaryPendingRevenue'), value: summary ? fmtCurrency(summary.pending_revenue) : '—', icon: DollarSign, color: 'text-muted-foreground' },
    ];

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {cards.map((c, i) => {
                const Icon = c.icon;
                return (
                    <div key={c.label} className="bg-bg border border-primary-border rounded-xl px-4 py-3 flex items-center gap-3">
                        <Icon size={18} className={c.color} />
                        <div className="min-w-0 flex-1">
                            <p className="text-xs text-muted-foreground">{c.label}</p>
                            {isLoading ? (
                                <div className="shimmer h-6 w-24 rounded mt-1" style={{ animationDelay: `${i * 55}ms` }} />
                            ) : (
                                <p className={cn('text-lg font-semibold', c.color)}>{c.value}</p>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function MonthlyTrend({ monthly }: { monthly: FinanceSummary['monthly'] }) {
    const { t } = useTranslation();
    if (!monthly.length) return null;
    const max = Math.max(...monthly.map((m) => Math.max(m.revenue, m.expense)), 1);

    return (
        <div className="rounded-xl border border-primary-border bg-bg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-sm font-medium">{t('admin.finance.monthlyTrend')}</h3>
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-primary" />
                        {t('admin.finance.tabRevenue')}
                    </span>
                    <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-destructive" />
                        {t('admin.finance.tabExpense')}
                    </span>
                </div>
            </div>
            <div className="flex items-end gap-1 sm:gap-2 overflow-x-auto pb-1" style={{ minHeight: 160 }}>
                {monthly.map((m) => (
                    <div key={m.month} className="flex flex-col items-center gap-1 min-w-[44px] flex-1">
                        <div className="flex items-end gap-0.5 h-32 w-full justify-center">
                            <div
                                className="w-3 bg-primary rounded-t transition-all"
                                style={{ height: `${(m.revenue / max) * 100}%`, minHeight: m.revenue > 0 ? 4 : 0 }}
                                title={`${t('admin.finance.tabRevenue')}: ${fmtCurrency(m.revenue)}`}
                            />
                            <div
                                className="w-3 bg-destructive rounded-t transition-all"
                                style={{ height: `${(m.expense / max) * 100}%`, minHeight: m.expense > 0 ? 4 : 0 }}
                                title={`${t('admin.finance.tabExpense')}: ${fmtCurrency(m.expense)}`}
                            />
                        </div>
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap">{fmtMonth(m.month)}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

function EntryModal({
    open, editing, defaultType, categories, vendors, onClose, onSaved,
}: {
    open: boolean;
    editing: FinanceEntry | null;
    defaultType: EntryType;
    categories: FinanceCategory[];
    vendors: VendorOption[];
    onClose: () => void;
    onSaved: () => void;
}) {
    const { t } = useTranslation();
    const [form, setForm] = useState<EntryForm>(EMPTY_ENTRY);
    const [error, setError] = useState<string | null>(null);
    const locked = Boolean(editing?.billing_payment_id);

    useEffect(() => {
        if (!open) return;
        setError(null);
        if (editing) {
            setForm({
                type: editing.type,
                category_id: editing.category?.id ?? '',
                amount: String(editing.amount),
                title: editing.title,
                description: editing.description ?? '',
                entry_date: editing.entry_date,
                status: editing.status === 'void' ? 'confirmed' : editing.status,
                vendor_id: editing.vendor?.id ?? '',
                reference: editing.reference ?? '',
                payment_method: editing.payment_method ?? '',
                recurring: editing.recurring ?? 'none',
                notes: editing.notes ?? '',
            });
        } else {
            setForm({ ...EMPTY_ENTRY, type: defaultType, entry_date: new Date().toISOString().slice(0, 10) });
        }
    }, [open, editing, defaultType]);

    const filteredCategories = useMemo(
        () => categories.filter((c) => c.is_active && c.type === form.type),
        [categories, form.type],
    );

    const mutation = useMutation({
        mutationFn: () => {
            const payload = {
                type: form.type,
                category_id: form.category_id,
                amount: parseFloat(form.amount),
                title: form.title.trim(),
                description: form.description.trim() || null,
                entry_date: form.entry_date,
                status: form.status === 'void' ? 'confirmed' : form.status,
                vendor_id: form.vendor_id || null,
                reference: form.reference.trim() || null,
                payment_method: form.payment_method || null,
                recurring: form.recurring || 'none',
                notes: form.notes.trim() || null,
            };
            return editing
                ? adminApi.put(`/finance/entries/${editing.id}`, payload)
                : adminApi.post('/finance/entries', payload);
        },
        onSuccess: () => { onSaved(); onClose(); },
        onError: (err) => setError(parseError(err)),
    });

    if (!open) return null;

    const set = (patch: Partial<EntryForm>) => setForm((f) => ({ ...f, ...patch }));
    const disabled = locked;
    const canSave = !locked && form.category_id && form.title.trim() && form.amount && parseFloat(form.amount) > 0;

    const title = editing ? t('admin.finance.editEntry') : t('admin.finance.createEntry');

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel max-w-lg">
                <div className="modal-header">
                    <h2 className="modal-title">{title}</h2>
                    <button type="button" onClick={onClose} className="modal-close"><X size={15} /></button>
                </div>
                <div className="modal-body space-y-3 max-h-[70vh] overflow-y-auto">
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0" />{error}
                        </div>
                    )}
                    {locked && (
                        <div className="flex items-start gap-2 rounded-lg border border-primary-border bg-muted px-3 py-2 text-sm text-muted-foreground">
                            <Lock size={14} className="shrink-0 mt-0.5" />
                            <span>{t('admin.finance.billingLocked')}</span>
                        </div>
                    )}
                    {!editing && (
                        <div className="form-field">
                            <label className="form-label">{t('admin.finance.typeLabel')}</label>
                            <select value={form.type} disabled={disabled} onChange={(e) => set({ type: e.target.value as EntryType, category_id: '' })} className="w-full">
                                <option value="revenue">{t('admin.finance.tabRevenue')}</option>
                                <option value="expense">{t('admin.finance.tabExpense')}</option>
                            </select>
                        </div>
                    )}
                    <div className="form-field">
                        <label className="form-label">{t('admin.finance.categoryLabel')}</label>
                        <select value={form.category_id} disabled={disabled} onChange={(e) => set({ category_id: e.target.value })} className="w-full">
                            <option value="">{t('admin.finance.selectCategory')}</option>
                            {filteredCategories.map((c) => (
                                <option key={c.id} value={c.id}>{financeCategoryLabel(t, c)}</option>
                            ))}
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="form-field">
                            <label className="form-label">{t('admin.finance.amountLabel')}</label>
                            <input type="number" min="0.01" step="0.01" value={form.amount} disabled={disabled}
                                onChange={(e) => set({ amount: e.target.value })} placeholder="0.00" className="w-full" />
                        </div>
                        <div className="form-field">
                            <label className="form-label">{t('admin.finance.dateLabel')}</label>
                            <input type="date" value={form.entry_date} disabled={disabled}
                                onChange={(e) => set({ entry_date: e.target.value })} className="w-full" />
                        </div>
                    </div>
                    <div className="form-field">
                        <label className="form-label">{t('admin.finance.titleLabel')}</label>
                        <input type="text" value={form.title} disabled={disabled} onChange={(e) => set({ title: e.target.value })}
                            className="w-full" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="form-field">
                            <label className="form-label">{t('admin.finance.statusLabel')}</label>
                            <select value={form.status} disabled={disabled || editing?.status === 'void'}
                                onChange={(e) => set({ status: e.target.value as EntryStatus })} className="w-full">
                                <option value="confirmed">{t('admin.finance.statusConfirmed')}</option>
                                <option value="pending">{t('admin.finance.statusPending')}</option>
                            </select>
                        </div>
                        <div className="form-field">
                            <label className="form-label">{t('admin.finance.paymentMethodLabel')}</label>
                            <select value={form.payment_method} disabled={disabled}
                                onChange={(e) => set({ payment_method: e.target.value })} className="w-full">
                                <option value="">{t('admin.finance.none')}</option>
                                {PAYMENT_METHODS.map((m) => (
                                    <option key={m} value={m}>{financePaymentMethodLabel(t, m)}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div className="form-field">
                        <label className="form-label">{t('admin.finance.vendorLabel')} <span className="text-muted-foreground font-normal text-xs">({t('common.optional', 'optional')})</span></label>
                        <select value={form.vendor_id} disabled={disabled} onChange={(e) => set({ vendor_id: e.target.value })} className="w-full">
                            <option value="">{t('admin.finance.selectVendor')}</option>
                            {vendors.map((v) => (
                                <option key={v.id} value={v.id}>{v.name}</option>
                            ))}
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="form-field">
                            <label className="form-label">{t('admin.finance.referenceLabel')}</label>
                            <input type="text" value={form.reference} disabled={disabled} onChange={(e) => set({ reference: e.target.value })}
                                className="w-full" />
                        </div>
                        <div className="form-field">
                            <label className="form-label">{t('admin.finance.recurringLabel')}</label>
                            <select value={form.recurring} disabled={disabled} onChange={(e) => set({ recurring: e.target.value })} className="w-full">
                                {RECURRING_OPTS.map((r) => (
                                    <option key={r} value={r}>{t(`admin.finance.recurring.${r}`)}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div className="form-field">
                        <label className="form-label">{t('admin.finance.descriptionLabel')}</label>
                        <textarea value={form.description} disabled={disabled} onChange={(e) => set({ description: e.target.value })}
                            rows={2} className="w-full resize-none" />
                    </div>
                    <div className="form-field">
                        <label className="form-label">{t('admin.finance.notesLabel')}</label>
                        <textarea value={form.notes} disabled={disabled} onChange={(e) => set({ notes: e.target.value })}
                            rows={2} className="w-full resize-none" />
                    </div>
                </div>
                <div className="modal-footer">
                    <button type="button" onClick={onClose} className="btn btn-ghost">{t('common.cancel')}</button>
                    {!locked && (
                        <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending || !canSave}
                            className="btn btn-primary">
                            {mutation.isPending && <Loader2 size={13} className="animate-spin" />}
                            {t('common.save')}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

function CategoryModal({
    open, editing, onClose, onSaved,
}: {
    open: boolean;
    editing: FinanceCategory | null;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { t } = useTranslation();
    const [type, setType] = useState<EntryType>('revenue');
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [color, setColor] = useState('');
    const [isActive, setIsActive] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        setError(null);
        if (editing) {
            setType(editing.type);
            setName(editing.name);
            setDescription(editing.description ?? '');
            setColor(editing.color ?? '');
            setIsActive(editing.is_active);
        } else {
            setType('revenue');
            setName('');
            setDescription('');
            setColor('');
            setIsActive(true);
        }
    }, [open, editing]);

    const mutation = useMutation({
        mutationFn: () => {
            const payload = editing
                ? { name: name.trim(), description: description.trim() || null, color: color.trim() || null, is_active: isActive }
                : { type, name: name.trim(), description: description.trim() || null, color: color.trim() || null, is_active: isActive };
            return editing
                ? adminApi.put(`/finance/categories/${editing.id}`, payload)
                : adminApi.post('/finance/categories', payload);
        },
        onSuccess: () => { onSaved(); onClose(); },
        onError: (err) => setError(parseError(err)),
    });

    if (!open) return null;

    const title = editing ? t('admin.finance.editCategory') : t('admin.finance.createCategory');

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel">
                <div className="modal-header">
                    <h2 className="modal-title">{title}</h2>
                    <button type="button" onClick={onClose} className="modal-close"><X size={15} /></button>
                </div>
                <div className="modal-body">
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0" />{error}
                        </div>
                    )}
                    {!editing && (
                        <div className="form-field">
                            <label className="form-label">{t('admin.finance.typeLabel')}</label>
                            <select value={type} onChange={(e) => setType(e.target.value as EntryType)} className="w-full">
                                <option value="revenue">{t('admin.finance.tabRevenue')}</option>
                                <option value="expense">{t('admin.finance.tabExpense')}</option>
                            </select>
                        </div>
                    )}
                    <div className="form-field">
                        <label className="form-label">{t('admin.finance.categoryName')}</label>
                        <input type="text" value={name} disabled={editing?.is_system}
                            onChange={(e) => setName(e.target.value)} className="w-full" />
                    </div>
                    <div className="form-field">
                        <label className="form-label">{t('admin.finance.descriptionLabel')}</label>
                        <textarea value={description} onChange={(e) => setDescription(e.target.value)}
                            rows={2} className="w-full resize-none" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="form-field">
                            <label className="form-label">{t('admin.finance.colorLabel')}</label>
                            <input type="text" value={color} onChange={(e) => setColor(e.target.value)}
                                placeholder="#3b82f6" className="w-full" />
                        </div>
                        <div className="form-field flex items-end">
                            <label className="flex items-center gap-2 text-sm cursor-pointer pb-2">
                                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                                {t('common.active')}
                            </label>
                        </div>
                    </div>
                </div>
                <div className="modal-footer">
                    <button type="button" onClick={onClose} className="btn btn-ghost">{t('common.cancel')}</button>
                    <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending || !name.trim()}
                        className="btn btn-primary">
                        {mutation.isPending && <Loader2 size={13} className="animate-spin" />}
                        {t('common.save')}
                    </button>
                </div>
            </div>
        </div>
    );
}

function EntriesTab({
    tab, dateFrom, dateTo, categoryFilter, statusFilter, search, categories,
    onEdit, onVoid,
}: {
    tab: 'all' | 'revenue' | 'expense';
    dateFrom: string;
    dateTo: string;
    categoryFilter: string;
    statusFilter: string;
    search: string;
    categories: FinanceCategory[];
    onEdit: (e: FinanceEntry) => void;
    onVoid: (id: string) => void;
}) {
    const { t } = useTranslation();
    const typeParam = tab === 'all' ? undefined : tab;

    const { data, isLoading, isError } = useQuery({
        queryKey: ['admin-finance-entries', tab, dateFrom, dateTo, categoryFilter, statusFilter, search],
        queryFn: () => adminApi.get('/finance/entries', {
            params: {
                type: typeParam,
                from: dateFrom || undefined,
                to: dateTo || undefined,
                category_id: categoryFilter || undefined,
                status: statusFilter || undefined,
                search: search || undefined,
                per_page: 50,
            },
        }).then((r) => r.data as { data: FinanceEntry[]; meta: { total: number } }),
        staleTime: 30_000,
        placeholderData: (prev) => prev,
    });

    const entries = data?.data ?? [];
    const showType = tab === 'all';

    return (
        <div className="space-y-4">
            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0" />{t('admin.finance.loadFailed')}
                </div>
            )}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.finance.titleLabel')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden sm:table-cell">{t('admin.finance.categoryLabel')}</th>
                            {showType && (
                                <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">{t('admin.finance.typeLabel')}</th>
                            )}
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.finance.amountLabel')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">{t('admin.finance.dateLabel')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.finance.statusLabel')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading && Array.from({ length: 5 }).map((_, i) => (
                            <tr key={i} className="border-b border-primary-border/40 last:border-0">
                                <td className="py-3 px-4"><div className="shimmer h-4 w-32 rounded" style={{ animationDelay: `${i * 55}ms` }} /></td>
                                <td className="py-3 px-4 hidden sm:table-cell"><div className="shimmer h-4 w-20 rounded" style={{ animationDelay: `${i * 55 + 10}ms` }} /></td>
                                {showType && <td className="py-3 px-4 hidden md:table-cell"><div className="shimmer h-5 w-14 rounded-full" style={{ animationDelay: `${i * 55 + 20}ms` }} /></td>}
                                <td className="py-3 px-4"><div className="shimmer h-4 w-16 rounded" style={{ animationDelay: `${i * 55 + 30}ms` }} /></td>
                                <td className="py-3 px-4 hidden md:table-cell"><div className="shimmer h-4 w-20 rounded" style={{ animationDelay: `${i * 55 + 40}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-5 w-16 rounded-full" style={{ animationDelay: `${i * 55 + 50}ms` }} /></td>
                                <td className="py-3 px-4" />
                            </tr>
                        ))}
                        {!isLoading && entries.length === 0 && (
                            <tr>
                                <td colSpan={showType ? 7 : 6}>
                                    <div className="empty-state py-16">
                                        <DollarSign size={28} className="empty-state-icon" />
                                        <p className="empty-state-title">{t('admin.finance.noEntries')}</p>
                                    </div>
                                </td>
                            </tr>
                        )}
                        {entries.map((e) => {
                            const voidDisabled = Boolean(e.billing_payment_id) || e.status === 'void';
                            return (
                                <tr key={e.id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                                    <td className="py-3 px-4">
                                        <p className="text-sm font-medium">{e.title}</p>
                                        {e.vendor && <p className="text-xs text-muted-foreground">{e.vendor.name}</p>}
                                    </td>
                                    <td className="py-3 px-4 text-sm text-muted-foreground hidden sm:table-cell">
                                        {e.category ? financeCategoryLabel(t, e.category) : '—'}
                                    </td>
                                    {showType && (
                                        <td className="py-3 px-4 hidden md:table-cell">
                                            <TypeBadge type={e.type} />
                                        </td>
                                    )}
                                    <td className={cn('py-3 px-4 text-sm font-semibold', e.type === 'expense' ? 'text-destructive' : 'text-primary')}>
                                        {e.type === 'expense' ? '−' : '+'}{fmtCurrency(e.amount, e.currency)}
                                    </td>
                                    <td className="py-3 px-4 text-sm text-muted-foreground hidden md:table-cell">{fmtDate(e.entry_date)}</td>
                                    <td className="py-3 px-4"><StatusBadge status={e.status} /></td>
                                    <td className="py-3 px-4 text-end">
                                        <div className="flex items-center justify-end gap-1">
                                            <button type="button" onClick={() => onEdit(e)}
                                                className="flex items-center gap-1 h-7 px-2.5 rounded-lg text-xs border border-primary-border bg-bg hover:bg-muted transition-colors">
                                                <Pencil size={12} />{t('common.edit')}
                                            </button>
                                            {e.status !== 'void' && (
                                                <button type="button" onClick={() => onVoid(e.id)} disabled={voidDisabled}
                                                    title={e.billing_payment_id ? t('admin.finance.billingLocked') : undefined}
                                                    className="flex items-center gap-1 h-7 px-2.5 rounded-lg text-xs border border-destructive/40 bg-bg text-destructive hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                                                    <Ban size={12} />{t('admin.finance.void')}
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function CategoriesTab() {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const [showModal, setShowModal] = useState(false);
    const [editing, setEditing] = useState<FinanceCategory | null>(null);
    const [typeFilter, setTypeFilter] = useState<'' | EntryType>('');

    const { data, isLoading, isError } = useQuery({
        queryKey: ['admin-finance-categories', typeFilter],
        queryFn: () => adminApi.get('/finance/categories', { params: { type: typeFilter || undefined } })
            .then((r) => r.data.data as FinanceCategory[]),
        staleTime: 60_000,
    });

    const categories = data ?? [];
    const invalidate = () => {
        qc.invalidateQueries({ queryKey: ['admin-finance-categories'] });
        qc.invalidateQueries({ queryKey: ['admin-finance-categories-all'] });
    };

    return (
        <div className="space-y-4">
            {showModal && (
                <CategoryModal
                    open={showModal}
                    editing={editing}
                    onClose={() => { setShowModal(false); setEditing(null); }}
                    onSaved={invalidate}
                />
            )}

            <div className="flex flex-wrap items-center gap-2">
                <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as '' | EntryType)}>
                    <option value="">{t('admin.finance.allTypes')}</option>
                    <option value="revenue">{t('admin.finance.tabRevenue')}</option>
                    <option value="expense">{t('admin.finance.tabExpense')}</option>
                </select>
                <div className="flex-1" />
                <button type="button" onClick={() => { setEditing(null); setShowModal(true); }} className="btn btn-primary">
                    <Plus size={14} />
                    {t('admin.finance.addCategory')}
                </button>
            </div>

            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0" />{t('admin.finance.loadFailed')}
                </div>
            )}

            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.finance.categoryName')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.finance.typeLabel')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden sm:table-cell">{t('admin.finance.descriptionLabel')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('admin.finance.statusLabel')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading && Array.from({ length: 4 }).map((_, i) => (
                            <tr key={i} className="border-b border-primary-border/40 last:border-0">
                                <td className="py-3 px-4"><div className="shimmer h-4 w-24 rounded" style={{ animationDelay: `${i * 55}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-5 w-14 rounded-full" style={{ animationDelay: `${i * 55 + 10}ms` }} /></td>
                                <td className="py-3 px-4 hidden sm:table-cell"><div className="shimmer h-4 w-32 rounded" style={{ animationDelay: `${i * 55 + 20}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-5 w-12 rounded-full" style={{ animationDelay: `${i * 55 + 30}ms` }} /></td>
                                <td className="py-3 px-4" />
                            </tr>
                        ))}
                        {!isLoading && categories.length === 0 && (
                            <tr>
                                <td colSpan={5}>
                                    <div className="empty-state py-16">
                                        <Layers size={28} className="empty-state-icon" />
                                        <p className="empty-state-title">{t('admin.finance.noCategories')}</p>
                                    </div>
                                </td>
                            </tr>
                        )}
                        {categories.map((c) => (
                            <tr key={c.id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                                <td className="py-3 px-4">
                                    <div className="flex items-center gap-2">
                                        {c.color && (
                                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                                        )}
                                        <span className="text-sm font-medium">{financeCategoryLabel(t, c)}</span>
                                        {c.is_system && (
                                            <span className="text-[10px] uppercase tracking-wide text-muted-foreground border border-primary-border px-1 rounded">
                                                {t('admin.finance.systemBadge')}
                                            </span>
                                        )}
                                    </div>
                                </td>
                                <td className="py-3 px-4"><TypeBadge type={c.type} /></td>
                                <td className="py-3 px-4 text-sm text-muted-foreground hidden sm:table-cell max-w-xs truncate">
                                    {c.description ?? '—'}
                                </td>
                                <td className="py-3 px-4">
                                    <span className={cn('text-xs px-2 py-0.5 rounded-full border', c.is_active ? 'bg-primary-bg text-primary border-primary-border' : 'bg-muted text-muted-foreground border-primary-border')}>
                                        {c.is_active ? t('common.active') : t('common.inactive')}
                                    </span>
                                </td>
                                <td className="py-3 px-4 text-end">
                                    <button type="button" onClick={() => { setEditing(c); setShowModal(true); }}
                                        className="flex items-center gap-1 h-7 px-2.5 rounded-lg text-xs border border-primary-border bg-bg hover:bg-muted transition-colors ms-auto">
                                        <Pencil size={12} />{t('common.edit')}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

export default function AdminFinancePage() {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const [tab, setTab] = useState<TabKey>('all');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [search, setSearch] = useState('');
    const [entryModal, setEntryModal] = useState<{ open: boolean; editing: FinanceEntry | null; defaultType: EntryType }>({
        open: false, editing: null, defaultType: 'revenue',
    });

    const { data: summaryData, isLoading: summaryLoading } = useQuery({
        queryKey: ['admin-finance-summary', dateFrom, dateTo],
        queryFn: () => adminApi.get('/finance/summary', {
            params: { from: dateFrom || undefined, to: dateTo || undefined },
        }).then((r) => r.data.data as FinanceSummary),
        staleTime: 30_000,
    });

    const { data: categories = [] } = useQuery({
        queryKey: ['admin-finance-categories-all'],
        queryFn: () => adminApi.get('/finance/categories').then((r) => r.data.data as FinanceCategory[]),
        staleTime: 60_000,
    });

    const { data: vendors = [] } = useQuery({
        queryKey: ['admin-vendors-minimal'],
        queryFn: () => adminApi.get('/vendors', { params: { per_page: 200 } }).then((r) => r.data.data as VendorOption[]),
        staleTime: 10 * 60_000,
    });

    const voidMutation = useMutation({
        mutationFn: (id: string) => adminApi.post(`/finance/entries/${id}/void`),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['admin-finance-entries'] });
            qc.invalidateQueries({ queryKey: ['admin-finance-summary'] });
        },
    });

    const invalidateEntries = () => {
        qc.invalidateQueries({ queryKey: ['admin-finance-entries'] });
        qc.invalidateQueries({ queryKey: ['admin-finance-summary'] });
    };

    const openNewEntry = (type: EntryType) => {
        setEntryModal({ open: true, editing: null, defaultType: type });
    };

    const tabs: { id: TabKey; label: string; icon: typeof DollarSign }[] = [
        { id: 'all', label: t('admin.finance.tabAll'), icon: DollarSign },
        { id: 'revenue', label: t('admin.finance.tabRevenue'), icon: TrendingUp },
        { id: 'expense', label: t('admin.finance.tabExpense'), icon: TrendingDown },
        { id: 'categories', label: t('admin.finance.tabCategories'), icon: Layers },
    ];

    return (
        <section className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{t('admin.finance.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('admin.finance.subtitle')}</p>
                </div>
                {tab !== 'categories' && (
                    <div className="flex gap-2">
                        <button type="button" onClick={() => openNewEntry('revenue')} className="btn btn-primary">
                            <Plus size={14} />
                            {t('admin.finance.addRevenue')}
                        </button>
                        <button type="button" onClick={() => openNewEntry('expense')} className="btn btn-ghost border border-primary-border">
                            <Plus size={14} />
                            {t('admin.finance.addExpense')}
                        </button>
                    </div>
                )}
            </div>

            <SummaryCards summary={summaryData} isLoading={summaryLoading} />

            {summaryData?.monthly?.length ? (
                <MonthlyTrend monthly={summaryData.monthly} />
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
                <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="text-sm" />
                <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="text-sm" />
                {tab !== 'categories' && (
                    <>
                        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                            <option value="">{t('admin.finance.allCategories')}</option>
                            {categories
                                .filter((c) => tab === 'all' || c.type === tab)
                                .map((c) => (
                                    <option key={c.id} value={c.id}>{financeCategoryLabel(t, c)}</option>
                                ))}
                        </select>
                        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                            <option value="">{t('admin.finance.allStatuses')}</option>
                            <option value="confirmed">{t('admin.finance.statusConfirmed')}</option>
                            <option value="pending">{t('admin.finance.statusPending')}</option>
                            <option value="void">{t('admin.finance.statusVoid')}</option>
                        </select>
                        <div className="relative flex-1 min-w-[180px] max-w-xs">
                            <Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder={t('admin.finance.searchPlaceholder')}
                                className="w-full ps-8 text-sm"
                            />
                        </div>
                    </>
                )}
            </div>

            <div className="flex items-center gap-1 border-b border-primary-border/40">
                {tabs.map((item) => {
                    const Icon = item.icon;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setTab(item.id)}
                            className={cn(
                                'flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors',
                                tab === item.id
                                    ? 'border-primary text-text'
                                    : 'border-transparent text-muted-foreground hover:text-text',
                            )}
                        >
                            <Icon size={14} />
                            {item.label}
                        </button>
                    );
                })}
            </div>

            {tab === 'categories' ? (
                <CategoriesTab />
            ) : (
                <EntriesTab
                    tab={tab}
                    dateFrom={dateFrom}
                    dateTo={dateTo}
                    categoryFilter={categoryFilter}
                    statusFilter={statusFilter}
                    search={search}
                    categories={categories}
                    onEdit={(e) => setEntryModal({ open: true, editing: e, defaultType: e.type })}
                    onVoid={(id) => voidMutation.mutate(id)}
                />
            )}

            {entryModal.open && (
                <EntryModal
                    open={entryModal.open}
                    editing={entryModal.editing}
                    defaultType={entryModal.defaultType}
                    categories={categories}
                    vendors={vendors}
                    onClose={() => setEntryModal({ open: false, editing: null, defaultType: 'revenue' })}
                    onSaved={invalidateEntries}
                />
            )}
        </section>
    );
}
