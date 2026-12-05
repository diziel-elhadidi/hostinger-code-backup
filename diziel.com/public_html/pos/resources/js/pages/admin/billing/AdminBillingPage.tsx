import { useState } from 'react';
import {
    AlertCircle, CheckCircle2, XCircle, Loader2, Plus,
    CreditCard, FileText, DollarSign, Clock, X,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import adminApi from '@/services/adminApi';
import { useTranslation } from 'react-i18next';

// ── Types ─────────────────────────────────────────────────────────────────────

type PaymentStatus  = 'pending' | 'paid' | 'failed';
type PaymentMethod  = 'card' | 'cash' | 'online' | 'stripe';
type InvoiceStatus  = 'open' | 'paid' | 'void' | 'overdue';

interface VendorRef { id: string; name: string; slug: string }

interface BillingPayment {
    id: string;
    vendor: VendorRef | null;
    subscription_id: string | null;
    invoice_id: string | null;
    amount: number;
    method: PaymentMethod;
    status: PaymentStatus;
    paid_at: string | null;
    notes: string | null;
    created_at: string;
}

interface Invoice {
    id: string;
    vendor: VendorRef | null;
    subscription_id: string | null;
    amount: number;
    due_date: string;
    paid_at: string | null;
    status: InvoiceStatus;
    notes: string | null;
    created_at: string;
}

interface PaymentSummary {
    collected: number;
    pending: number;
    failed: number;
    pending_count: number;
    failed_count: number;
}

interface InvoiceSummary {
    open_count: number;
    overdue_count: number;
    paid_count: number;
    outstanding: number;
    collected: number;
}

interface PagedResponse<T> {
    data: T[];
    meta: { current_page: number; last_page: number; per_page: number; total: number };
    summary: PaymentSummary | InvoiceSummary;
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
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(n);
}

// ── Badges ────────────────────────────────────────────────────────────────────

const PAY_STATUS: Record<PaymentStatus, { label: string; dot: string; cls: string }> = {
    pending: { label: 'Pending', dot: 'bg-primary-light', cls: 'bg-muted text-primary border border-primary-border' },
    paid:    { label: 'Paid',    dot: 'bg-primary', cls: 'bg-primary-bg text-primary border border-primary-border' },
    failed:  { label: 'Failed',  dot: 'bg-destructive', cls: 'bg-muted text-destructive border border-destructive' },
};

const INV_STATUS: Record<InvoiceStatus, { label: string; dot: string; cls: string }> = {
    open:    { label: 'Open',    dot: 'bg-primary-light', cls: 'bg-muted text-primary border border-primary-border' },
    paid:    { label: 'Paid',    dot: 'bg-primary', cls: 'bg-primary-bg text-primary border border-primary-border' },
    void:    { label: 'Void',    dot: 'bg-muted-foreground', cls: 'bg-muted text-muted-foreground border border-primary-border' },
    overdue: { label: 'Overdue', dot: 'bg-destructive', cls: 'bg-muted text-destructive border border-destructive' },
};

const METHOD_LABEL: Record<PaymentMethod, string> = {
    card:   'Card',
    cash:   'Cash',
    online: 'Online',
    stripe: 'Stripe',
};

function PayStatusBadge({ status }: { status: PaymentStatus }) {
    const m = PAY_STATUS[status] ?? PAY_STATUS.pending;
    return (
        <span className={cn('inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium', m.cls)}>
            <span className={cn('w-1.5 h-1.5 rounded-full', m.dot)} />{m.label}
        </span>
    );
}

function InvStatusBadge({ status }: { status: InvoiceStatus }) {
    const m = INV_STATUS[status] ?? INV_STATUS.open;
    return (
        <span className={cn('inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium', m.cls)}>
            <span className={cn('w-1.5 h-1.5 rounded-full', m.dot)} />{m.label}
        </span>
    );
}

// ── Create Payment Modal ───────────────────────────────────────────────────────

interface CreatePaymentModalProps { onClose: () => void; onCreated: () => void }

function CreatePaymentModal({ onClose, onCreated }: CreatePaymentModalProps) {
    const [form, setForm] = useState({ vendor_id: '', subscription_id: '', amount: '', method: 'cash' as PaymentMethod, notes: '' });
    const [error, setError] = useState<string | null>(null);
    const set = (patch: Partial<typeof form>) => setForm(f => ({ ...f, ...patch }));

    const { data: vendorsData } = useQuery({
        queryKey: ['admin-vendors-minimal'],
        queryFn: () => adminApi.get('/vendors', { params: { per_page: 200 } }).then(r => r.data.data as VendorRef[]),
        staleTime: 10 * 60_000,
    });

    const mutation = useMutation({
        mutationFn: () => adminApi.post('/billing/payments', {
            vendor_id:       form.vendor_id,
            subscription_id: form.subscription_id || null,
            amount:          parseFloat(form.amount),
            method:          form.method,
            notes:           form.notes || null,
        }).then(r => r.data),
        onSuccess: () => { onCreated(); onClose(); },
        onError:   (err) => setError(parseError(err)),
    });

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel">
                <div className="modal-header">
                    <h2 className="modal-title">New Payment</h2>
                    <button onClick={onClose} className="modal-close"><X size={15} /></button>
                </div>
                <div className="modal-body">
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0" />{error}
                        </div>
                    )}
                    <div className="form-field">
                        <label className="form-label">Vendor</label>
                        <select value={form.vendor_id} onChange={e => set({ vendor_id: e.target.value })} className="w-full">
                            <option value="">— select vendor —</option>
                            {(vendorsData ?? []).map((v: VendorRef) => (
                                <option key={v.id} value={v.id}>{v.name}</option>
                            ))}
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="form-field">
                            <label className="form-label">Amount ($)</label>
                            <input type="number" min="0.01" step="0.01" value={form.amount}
                                onChange={e => set({ amount: e.target.value })} placeholder="0.00" className="w-full" />
                        </div>
                        <div className="form-field">
                            <label className="form-label">Method</label>
                            <select value={form.method} onChange={e => set({ method: e.target.value as PaymentMethod })} className="w-full">
                                <option value="cash">Cash</option>
                                <option value="card">Card</option>
                                <option value="online">Online</option>
                                <option value="stripe">Stripe</option>
                            </select>
                        </div>
                    </div>
                    <div className="form-field">
                        <label className="form-label">Subscription ID <span className="text-muted-foreground font-normal text-xs">(optional)</span></label>
                        <input type="text" value={form.subscription_id} onChange={e => set({ subscription_id: e.target.value })}
                            placeholder="Leave blank if not linked" className="w-full" />
                    </div>
                    <div className="form-field">
                        <label className="form-label">Notes</label>
                        <textarea value={form.notes} onChange={e => set({ notes: e.target.value })} rows={2}
                            placeholder="Optional…" className="w-full resize-none" />
                    </div>
                </div>
                <div className="modal-footer">
                    <button onClick={onClose} className="btn btn-ghost">Cancel</button>
                    <button onClick={() => mutation.mutate()} disabled={mutation.isPending || !form.vendor_id || !form.amount}
                        className="btn btn-primary">
                        {mutation.isPending && <Loader2 size={13} className="animate-spin" />}
                        Create Payment
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Create Invoice Modal ───────────────────────────────────────────────────────

interface CreateInvoiceModalProps { onClose: () => void; onCreated: () => void }

function CreateInvoiceModal({ onClose, onCreated }: CreateInvoiceModalProps) {
    const [form, setForm] = useState({ vendor_id: '', subscription_id: '', amount: '', due_date: '', notes: '' });
    const [error, setError] = useState<string | null>(null);
    const set = (patch: Partial<typeof form>) => setForm(f => ({ ...f, ...patch }));

    const { data: vendorsData } = useQuery({
        queryKey: ['admin-vendors-minimal'],
        queryFn: () => adminApi.get('/vendors', { params: { per_page: 200 } }).then(r => r.data.data as VendorRef[]),
        staleTime: 10 * 60_000,
    });

    const mutation = useMutation({
        mutationFn: () => adminApi.post('/billing/invoices', {
            vendor_id:       form.vendor_id,
            subscription_id: form.subscription_id || null,
            amount:          parseFloat(form.amount),
            due_date:        form.due_date,
            notes:           form.notes || null,
        }).then(r => r.data),
        onSuccess: () => { onCreated(); onClose(); },
        onError:   (err) => setError(parseError(err)),
    });

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel">
                <div className="modal-header">
                    <h2 className="modal-title">New Invoice</h2>
                    <button onClick={onClose} className="modal-close"><X size={15} /></button>
                </div>
                <div className="modal-body">
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0" />{error}
                        </div>
                    )}
                    <div className="form-field">
                        <label className="form-label">Vendor</label>
                        <select value={form.vendor_id} onChange={e => set({ vendor_id: e.target.value })} className="w-full">
                            <option value="">— select vendor —</option>
                            {(vendorsData ?? []).map((v: VendorRef) => (
                                <option key={v.id} value={v.id}>{v.name}</option>
                            ))}
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="form-field">
                            <label className="form-label">Amount ($)</label>
                            <input type="number" min="0.01" step="0.01" value={form.amount}
                                onChange={e => set({ amount: e.target.value })} placeholder="0.00" className="w-full" />
                        </div>
                        <div className="form-field">
                            <label className="form-label">Due Date</label>
                            <input type="date" value={form.due_date} onChange={e => set({ due_date: e.target.value })} className="w-full" />
                        </div>
                    </div>
                    <div className="form-field">
                        <label className="form-label">Subscription ID <span className="text-muted-foreground font-normal text-xs">(optional)</span></label>
                        <input type="text" value={form.subscription_id} onChange={e => set({ subscription_id: e.target.value })}
                            placeholder="Leave blank if not linked" className="w-full" />
                    </div>
                    <div className="form-field">
                        <label className="form-label">Notes</label>
                        <textarea value={form.notes} onChange={e => set({ notes: e.target.value })} rows={2}
                            placeholder="Optional…" className="w-full resize-none" />
                    </div>
                </div>
                <div className="modal-footer">
                    <button onClick={onClose} className="btn btn-ghost">Cancel</button>
                    <button onClick={() => mutation.mutate()} disabled={mutation.isPending || !form.vendor_id || !form.amount || !form.due_date}
                        className="btn btn-primary">
                        {mutation.isPending && <Loader2 size={13} className="animate-spin" />}
                        Create Invoice
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Payments Tab ──────────────────────────────────────────────────────────────

function PaymentsTab() {
    const qc = useQueryClient();
    const [statusFilter, setStatusFilter] = useState('');
    const [methodFilter, setMethodFilter] = useState('');
    const [showCreate, setShowCreate]     = useState(false);

    const { data, isLoading, isError } = useQuery({
        queryKey: ['admin-billing-payments', statusFilter, methodFilter],
        queryFn: () => adminApi.get('/billing/payments', {
            params: {
                status: statusFilter || undefined,
                method: methodFilter || undefined,
                per_page: 50,
            },
        }).then(r => r.data as PagedResponse<BillingPayment> & { summary: PaymentSummary }),
        staleTime: 30_000,
        placeholderData: (prev) => prev,
    });

    const actionMutation = useMutation({
        mutationFn: ({ id, action }: { id: string; action: string }) =>
            adminApi.put(`/billing/payments/${id}`, { action }).then(r => r.data),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-billing-payments'] }),
    });

    const summary = data?.summary as PaymentSummary | undefined;
    const payments = data?.data ?? [];

    const summaryCards = [
        { label: 'Collected', value: fmtCurrency(summary?.collected ?? 0), icon: DollarSign, color: 'text-primary' },
        { label: 'Pending',   value: fmtCurrency(summary?.pending ?? 0),   icon: Clock,       color: 'text-primary', sub: `${summary?.pending_count ?? 0} payments` },
        { label: 'Failed',    value: fmtCurrency(summary?.failed ?? 0),    icon: XCircle,     color: 'text-destructive',   sub: `${summary?.failed_count ?? 0} payments` },
    ];

    return (
        <div className="space-y-5">
            {showCreate && (
                <CreatePaymentModal
                    onClose={() => setShowCreate(false)}
                    onCreated={() => qc.invalidateQueries({ queryKey: ['admin-billing-payments'] })}
                />
            )}

            {/* Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {summaryCards.map(c => (
                    <div key={c.label} className="bg-bg border border-primary-border rounded-xl px-4 py-3 flex items-center gap-3">
                        <c.icon size={18} className={c.color} />
                        <div>
                            <p className="text-xs text-muted-foreground">{c.label}</p>
                            <p className={cn('text-lg font-semibold', c.color)}>{c.value}</p>
                            {c.sub && <p className="text-xs text-muted-foreground">{c.sub}</p>}
                        </div>
                    </div>
                ))}
            </div>

            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                    <option value="">All Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="paid">Paid</option>
                    <option value="failed">Failed</option>
                </select>
                <select value={methodFilter} onChange={e => setMethodFilter(e.target.value)}>
                    <option value="">All Methods</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="online">Online</option>
                    <option value="stripe">Stripe</option>
                </select>
                <div className="flex-1" />
                <button onClick={() => setShowCreate(true)} className="btn btn-primary">
                    <Plus size={14} />
                    New Payment
                </button>
            </div>

            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0" />Failed to load payments.
                </div>
            )}

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">Vendor</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">Amount</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden sm:table-cell">Method</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">Date</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading && Array.from({ length: 5 }).map((_, i) => (
                            <tr key={i} className="border-b border-primary-border/40 last:border-0">
                                <td className="py-3 px-4"><div className="shimmer h-4 w-28 rounded" style={{ animationDelay: `${i * 55}ms` }} /><div className="shimmer h-3 w-20 rounded mt-1" style={{ animationDelay: `${i * 55 + 10}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-4 w-16 rounded" style={{ animationDelay: `${i * 55 + 15}ms` }} /></td>
                                <td className="py-3 px-4 hidden sm:table-cell"><div className="shimmer h-4 w-12 rounded" style={{ animationDelay: `${i * 55 + 25}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-5 w-16 rounded-full" style={{ animationDelay: `${i * 55 + 35}ms` }} /></td>
                                <td className="py-3 px-4 hidden md:table-cell"><div className="shimmer h-4 w-20 rounded" style={{ animationDelay: `${i * 55 + 45}ms` }} /></td>
                                <td className="py-3 px-4" />
                            </tr>
                        ))}
                        {!isLoading && payments.length === 0 && (
                            <tr><td colSpan={6}>
                                <div className="empty-state py-16">
                                    <CreditCard size={28} className="empty-state-icon" />
                                    <p className="empty-state-title">No payments yet.</p>
                                </div>
                            </td></tr>
                        )}
                        {payments.map(p => (
                            <tr key={p.id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                                <td className="py-3 px-4">
                                    <p className="text-sm font-medium">{p.vendor?.name ?? '—'}</p>
                                    <p className="text-xs text-muted-foreground font-mono">{p.vendor?.slug}</p>
                                </td>
                                <td className="py-3 px-4 text-sm font-semibold">{fmtCurrency(p.amount)}</td>
                                <td className="py-3 px-4 text-sm text-muted-foreground hidden sm:table-cell">{METHOD_LABEL[p.method]}</td>
                                <td className="py-3 px-4"><PayStatusBadge status={p.status} /></td>
                                <td className="py-3 px-4 text-sm text-muted-foreground hidden md:table-cell">
                                    {p.paid_at ? fmtDate(p.paid_at) : fmtDate(p.created_at)}
                                </td>
                                <td className="py-3 px-4 text-end">
                                    {p.status === 'pending' && (
                                        <div className="flex items-center justify-end gap-1">
                                            <button
                                                onClick={() => actionMutation.mutate({ id: p.id, action: 'mark_paid' })}
                                                disabled={actionMutation.isPending}
                                                className="flex items-center gap-1 h-7 px-2.5 rounded-lg text-xs bg-primary-bg text-primary border border-primary-border hover:bg-muted transition-colors disabled:opacity-50">
                                                <CheckCircle2 size={12} />Paid
                                            </button>
                                            <button
                                                onClick={() => actionMutation.mutate({ id: p.id, action: 'mark_failed' })}
                                                disabled={actionMutation.isPending}
                                                className="flex items-center gap-1 h-7 px-2.5 rounded-lg text-xs bg-muted text-destructive border border-destructive hover:bg-muted transition-colors disabled:opacity-50">
                                                <XCircle size={12} />Failed
                                            </button>
                                        </div>
                                    )}
                                    {p.status !== 'pending' && (
                                        <span className="text-xs text-muted-foreground">—</span>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Invoices Tab ──────────────────────────────────────────────────────────────

function InvoicesTab() {
    const qc = useQueryClient();
    const [statusFilter, setStatusFilter] = useState('');
    const [showCreate, setShowCreate]     = useState(false);

    const { data, isLoading, isError } = useQuery({
        queryKey: ['admin-billing-invoices', statusFilter],
        queryFn: () => adminApi.get('/billing/invoices', {
            params: { status: statusFilter || undefined, per_page: 50 },
        }).then(r => r.data as PagedResponse<Invoice> & { summary: InvoiceSummary }),
        staleTime: 30_000,
        placeholderData: (prev) => prev,
    });

    const voidMutation = useMutation({
        mutationFn: (id: string) => adminApi.put(`/billing/invoices/${id}`, { status: 'void' }).then(r => r.data),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-billing-invoices'] }),
    });

    const summary = data?.summary as InvoiceSummary | undefined;
    const invoices = data?.data ?? [];

    const summaryCards = [
        { label: 'Outstanding', value: fmtCurrency(summary?.outstanding ?? 0), color: 'text-primary', sub: `${(summary?.open_count ?? 0) + (summary?.overdue_count ?? 0)} invoices` },
        { label: 'Overdue',     value: summary?.overdue_count ?? 0,             color: 'text-destructive' },
        { label: 'Collected',   value: fmtCurrency(summary?.collected ?? 0),    color: 'text-primary', sub: `${summary?.paid_count ?? 0} invoices` },
    ];

    return (
        <div className="space-y-5">
            {showCreate && (
                <CreateInvoiceModal
                    onClose={() => setShowCreate(false)}
                    onCreated={() => qc.invalidateQueries({ queryKey: ['admin-billing-invoices'] })}
                />
            )}

            {/* Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {summaryCards.map(c => (
                    <div key={c.label} className="bg-bg border border-primary-border rounded-xl px-4 py-3">
                        <p className="text-xs text-muted-foreground">{c.label}</p>
                        <p className={cn('text-xl font-semibold mt-0.5', c.color)}>{c.value}</p>
                        {c.sub && <p className="text-xs text-muted-foreground">{c.sub}</p>}
                    </div>
                ))}
            </div>

            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                    <option value="">All Statuses</option>
                    <option value="open">Open</option>
                    <option value="overdue">Overdue</option>
                    <option value="paid">Paid</option>
                    <option value="void">Void</option>
                </select>
                <div className="flex-1" />
                <button onClick={() => setShowCreate(true)} className="btn btn-primary">
                    <Plus size={14} />
                    New Invoice
                </button>
            </div>

            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0" />Failed to load invoices.
                </div>
            )}

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">Vendor</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">Amount</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden sm:table-cell">Due Date</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading && Array.from({ length: 5 }).map((_, i) => (
                            <tr key={i} className="border-b border-primary-border/40 last:border-0">
                                <td className="py-3 px-4"><div className="shimmer h-4 w-28 rounded" style={{ animationDelay: `${i * 55}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-4 w-16 rounded" style={{ animationDelay: `${i * 55 + 15}ms` }} /></td>
                                <td className="py-3 px-4 hidden sm:table-cell"><div className="shimmer h-4 w-20 rounded" style={{ animationDelay: `${i * 55 + 25}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-5 w-16 rounded-full" style={{ animationDelay: `${i * 55 + 35}ms` }} /></td>
                                <td className="py-3 px-4" />
                            </tr>
                        ))}
                        {!isLoading && invoices.length === 0 && (
                            <tr><td colSpan={5}>
                                <div className="empty-state py-16">
                                    <FileText size={28} className="empty-state-icon" />
                                    <p className="empty-state-title">No invoices yet.</p>
                                </div>
                            </td></tr>
                        )}
                        {invoices.map(inv => (
                            <tr key={inv.id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                                <td className="py-3 px-4">
                                    <p className="text-sm font-medium">{inv.vendor?.name ?? '—'}</p>
                                    <p className="text-xs text-muted-foreground font-mono">{inv.vendor?.slug}</p>
                                </td>
                                <td className="py-3 px-4 text-sm font-semibold">{fmtCurrency(inv.amount)}</td>
                                <td className="py-3 px-4 text-sm text-muted-foreground hidden sm:table-cell">{fmtDate(inv.due_date)}</td>
                                <td className="py-3 px-4"><InvStatusBadge status={inv.status} /></td>
                                <td className="py-3 px-4 text-end">
                                    {(inv.status === 'open' || inv.status === 'overdue') && (
                                        <button
                                            onClick={() => voidMutation.mutate(inv.id)}
                                            disabled={voidMutation.isPending}
                                            className="h-7 px-2.5 rounded-lg text-xs border border-primary-border bg-bg hover:bg-muted transition-colors disabled:opacity-50">
                                            Void
                                        </button>
                                    )}
                                    {inv.status === 'paid' && (
                                        <span className="text-xs text-primary flex items-center justify-end gap-1">
                                            <CheckCircle2 size={12} />Paid {inv.paid_at ? fmtDate(inv.paid_at) : ''}
                                        </span>
                                    )}
                                    {inv.status === 'void' && (
                                        <span className="text-xs text-muted-foreground">—</span>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

type Tab = 'payments' | 'invoices';

export default function AdminBillingPage() {
    const { t } = useTranslation();
    const [tab, setTab] = useState<Tab>('payments');

    return (
        <section className="space-y-6">
            <div>
                <h1 className="text-2xl font-semibold tracking-tight">{t('admin.billing.title')}</h1>
                <p className="text-sm text-muted-foreground mt-0.5">
                    {t('admin.billing.subtitle')}
                </p>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-1 border-b border-primary-border/40">
                {([
                    { id: 'payments', label: t('admin.billing.paymentsTab'), icon: CreditCard },
                    { id: 'invoices', label: t('admin.billing.invoicesTab'), icon: FileText },
                ] as const).map(t => (
                    <button key={t.id} onClick={() => setTab(t.id)}
                        className={cn(
                            'flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors',
                            tab === t.id
                                ? 'border-primary text-text'
                                : 'border-transparent text-muted-foreground hover:text-text'
                        )}>
                        <t.icon size={14} />
                        {t.label}
                    </button>
                ))}
            </div>

            {tab === 'payments' && <PaymentsTab />}
            {tab === 'invoices' && <InvoicesTab />}
        </section>
    );
}
