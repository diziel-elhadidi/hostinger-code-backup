import { useState, useRef, useCallback, useEffect } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { useNavigate } from 'react-router-dom';
import {
    Plus, Search, X, ChevronLeft, ChevronRight,
    AlertCircle, Pencil, Trash2, Loader2, User,
    Phone, Mail, Star, ShoppingBag, StickyNote, Calendar,
    ExternalLink,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { invalidateResource } from '@/lib/invalidateResource';
import { useTenantMoney } from '@/contexts/TenantMoneyContext';
import { useTranslation } from 'react-i18next';

// ── Types ─────────────────────────────────────────────────────────────────────

interface RecentOrder {
    id: string;
    reference: string;
    total: number;
    status: 'paid' | 'refunded' | 'partial_refund' | 'cancelled';
    created_at: string;
}

interface Customer {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    loyalty_points: number;
    total_spent: number;
    notes: string | null;
    is_active: boolean;
    orders_count: number;
    last_order_date: string | null;
    recent_orders?: RecentOrder[];
    created_at: string;
}

interface PaginatedCustomers {
    data: Customer[];
    meta: {
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
    };
}

interface CustomerFormData {
    name: string;
    phone: string;
    email: string;
    notes: string;
    is_active: boolean;
}

const EMPTY_FORM: CustomerFormData = {
    name: '',
    phone: '',
    email: '',
    notes: '',
    is_active: true,
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseApiError(err: unknown, fallback = 'Something went wrong.'): string {
    const resp = (err as any)?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors as Record<string, string[]>)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? fallback;
}

function fmtDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

// ── Status badge ──────────────────────────────────────────────────────────────

const ORDER_STATUS_CLASS: Record<string, string> = {
    paid:           'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    refunded:       'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    partial_refund: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    cancelled:      'bg-muted text-muted-foreground',
};
const ORDER_STATUS_KEY: Record<string, string> = {
    paid: 'orders.statusPaid', refunded: 'orders.statusRefunded',
    partial_refund: 'orders.statusPartRefund', cancelled: 'orders.statusCancelled',
};

function OrderStatusBadge({ status }: { status: string }) {
    const { t } = useTranslation();
    const cls = ORDER_STATUS_CLASS[status] ?? ORDER_STATUS_CLASS.cancelled;
    return (
        <span className={cn('inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium', cls)}>
            {t(ORDER_STATUS_KEY[status] ?? 'orders.statusCancelled')}
        </span>
    );
}

// ── Customer Form Modal ───────────────────────────────────────────────────────

interface CustomerModalProps {
    open: boolean;
    editing: Customer | null;
    onClose: () => void;
    onSaved: () => void;
}

function CustomerModal({ open, editing, onClose, onSaved }: CustomerModalProps) {
    const { t } = useTranslation();
    const [form, setForm] = useState<CustomerFormData>(EMPTY_FORM);
    const [error, setError] = useState<string | null>(null);
    const nameRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (open) {
            setError(null);
            setForm(editing ? {
                name:      editing.name,
                phone:     editing.phone ?? '',
                email:     editing.email ?? '',
                notes:     editing.notes ?? '',
                is_active: editing.is_active,
            } : EMPTY_FORM);
            setTimeout(() => nameRef.current?.focus(), 50);
        }
    }, [open, editing]);

    useEffect(() => {
        if (!open) return;
        const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    }, [open, onClose]);

    const mutation = useMutation({
        mutationFn: () => {
            const payload = {
                name:      form.name,
                phone:     form.phone || null,
                email:     form.email || null,
                notes:     form.notes || null,
                is_active: form.is_active,
            };
            return editing
                ? api.put(`/customers/${editing.id}`, payload).then(r => r.data)
                : api.post('/customers', payload).then(r => r.data);
        },
        onSuccess: () => { onSaved(); onClose(); },
        onError:   (err) => setError(parseApiError(err, t('orders.somethingWrong'))),
    });

    const set = (patch: Partial<CustomerFormData>) => setForm(f => ({ ...f, ...patch }));

    if (!open) return null;

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel">
                <div className="modal-header">
                    <p className="modal-title">
                        {editing ? t('customers.editTitle') : t('customers.newTitle')}
                    </p>
                    <button onClick={onClose} className="modal-close">
                        <X size={15} />
                    </button>
                </div>

                <div className="modal-body">
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0 mt-px" />
                            {error}
                        </div>
                    )}

                    <div className="form-field">
                        <label className="form-label">{t('customers.labelName')} <span className="form-required">*</span></label>
                        <input
                            ref={nameRef}
                            value={form.name}
                            onChange={e => set({ name: e.target.value })}
                            placeholder={t('customers.namePlaceholder')}
                            className="w-full"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="form-field">
                            <label className="form-label">{t('customers.labelPhone')}</label>
                            <input
                                value={form.phone}
                                onChange={e => set({ phone: e.target.value })}
                                placeholder="+966 5x xxx xxxx"
                                type="tel"
                                className="w-full"
                            />
                        </div>
                        <div className="form-field">
                            <label className="form-label">{t('customers.labelEmail')}</label>
                            <input
                                value={form.email}
                                onChange={e => set({ email: e.target.value })}
                                placeholder="email@example.com"
                                type="email"
                                className="w-full"
                            />
                        </div>
                    </div>

                    <div className="form-field">
                        <label className="form-label">{t('customers.labelNotes')}</label>
                        <textarea
                            value={form.notes}
                            onChange={e => set({ notes: e.target.value })}
                            placeholder={t('customers.notesPlaceholder')}
                            rows={3}
                            className="w-full resize-none"
                        />
                    </div>

                    <div className="flex items-center justify-between py-0.5">
                        <div>
                            <p className="text-sm font-medium">{t('customers.activeLabel')}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">{t('customers.activeHint')}</p>
                        </div>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={form.is_active}
                            onClick={() => set({ is_active: !form.is_active })}
                            className={cn(
                                'relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                                form.is_active ? 'bg-primary' : 'bg-muted'
                            )}
                        >
                            <span className={cn(
                                'pointer-events-none inline-block h-4 w-4 rounded-full bg-bg shadow-sm transition-transform',
                                form.is_active ? 'translate-x-4' : 'translate-x-0'
                            )} />
                        </button>
                    </div>
                </div>

                <div className="modal-footer">
                    <button onClick={onClose} className="btn btn-ghost">
                        {t('common.cancel')}
                    </button>
                    <button
                        onClick={() => mutation.mutate()}
                        disabled={!form.name.trim() || mutation.isPending}
                        className="btn btn-primary"
                    >
                        {mutation.isPending && <Loader2 size={13} className="animate-spin" />}
                        {editing ? t('customers.saveChanges') : t('customers.createCustomer')}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Delete Dialog ─────────────────────────────────────────────────────────────

interface DeleteDialogProps {
    customer: Customer | null;
    onClose: () => void;
    onDeleted: () => void;
}

function DeleteDialog({ customer, onClose, onDeleted }: DeleteDialogProps) {
    const { t } = useTranslation();
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!customer) return;
        setError(null);
        const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    }, [customer, onClose]);

    const mutation = useMutation({
        mutationFn: () => api.delete(`/customers/${customer!.id}`).then(r => r.data),
        onSuccess: () => { onDeleted(); onClose(); },
        onError:   (err) => setError(parseApiError(err)),
    });

    if (!customer) return null;

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel modal-panel-sm">
                <div className="modal-body">
                    <div>
                        <p className="text-sm font-semibold mb-1">{t('customers.deleteTitle')}</p>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                            {t('customers.deleteConfirm')}{' '}
                            <span className="font-medium text-text">"{customer.name}"</span>?
                            {customer.orders_count > 0 && (
                                <span className="block mt-1">
                                    {customer.orders_count === 1
                                        ? t('customers.deleteOrders', { count: customer.orders_count })
                                        : t('customers.deleteOrdersPlural', { count: customer.orders_count })}
                                </span>
                            )}
                        </p>
                    </div>
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0 mt-px" />
                            {error}
                        </div>
                    )}
                </div>
                <div className="modal-footer">
                    <button onClick={onClose} className="btn btn-ghost">
                        {t('common.cancel')}
                    </button>
                    <button
                        onClick={() => mutation.mutate()}
                        disabled={mutation.isPending}
                        className="btn btn-destructive"
                    >
                        {mutation.isPending && <Loader2 size={13} className="animate-spin" />}
                        {t('common.delete')}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Customer Slide-over ───────────────────────────────────────────────────────

interface CustomerSlideOverProps {
    customerId: string | null;
    onClose: () => void;
    onEdit: (c: Customer) => void;
    onDelete: (c: Customer) => void;
    onViewOrder: (reference: string) => void;
}

function CustomerSlideOver({ customerId, onClose, onEdit, onDelete, onViewOrder }: CustomerSlideOverProps) {
    const { format: fmt } = useTenantMoney();
    const { t, i18n } = useTranslation();
    const isRtl = i18n.dir() === 'rtl';
    useEffect(() => {
        if (!customerId) return;
        const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    }, [customerId, onClose]);

    const { data, isLoading, isError } = useQuery({
        queryKey: ['customer', customerId],
        queryFn: () => api.get(`/customers/${customerId}`).then(r => r.data.data as Customer),
        enabled: !!customerId,
        staleTime: 60_000,
    });

    const show = !!customerId;

    return (
        <>
            {/* Backdrop */}
            <div
                className={cn(
                    'fixed inset-0 z-40 bg-black/40 transition-opacity duration-300',
                    show ? 'opacity-100' : 'opacity-0 pointer-events-none'
                )}
                onClick={onClose}
            />
            {/* Panel */}
            <div className={cn(
                'fixed inset-y-0 end-0 z-50 w-full max-w-md bg-bg border-s border-primary-border shadow-2xl flex flex-col transition-transform duration-300',
                show ? 'translate-x-0' : isRtl ? '-translate-x-full' : 'translate-x-full'
            )}>
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-primary-border/40 shrink-0">
                    <h2 className="text-base font-semibold">{t('customers.slideTitle')}</h2>
                    <button onClick={onClose} className="p-1 rounded-md text-muted-foreground hover:text-text hover:bg-muted transition-colors">
                        <X size={16} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto">
                    {isLoading && (
                        <div className="flex items-center justify-center h-40">
                            <Loader2 size={20} className="animate-spin text-muted-foreground" />
                        </div>
                    )}

                    {isError && (
                        <div className="m-6 alert alert-danger">
                            <AlertCircle size={14} className="shrink-0 mt-px" />
                            {t('customers.loadError2')}
                        </div>
                    )}

                    {data && (
                        <div className="divide-y divide-primary-border/40">
                            {/* Identity */}
                            <div className="px-6 py-5">
                                <div className="flex items-start gap-4">
                                    <div className="w-12 h-12 rounded-full bg-primary-bg text-primary flex items-center justify-center shrink-0 text-lg font-semibold">
                                        {data.name.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h3 className="text-base font-semibold truncate">{data.name}</h3>
                                            <span className={cn(
                                                'inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium',
                                                data.is_active
                                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                                    : 'bg-muted text-muted-foreground'
                                            )}>
                                                <span className={cn('w-1.5 h-1.5 rounded-full', data.is_active ? 'bg-emerald-500' : 'bg-muted-foreground')} />
                                                {data.is_active ? t('common.active') : t('common.inactive')}
                                            </span>
                                        </div>
                                        <p className="text-xs text-muted-foreground mt-0.5">{t('customers.customerSince', { date: fmtDate(data.created_at) })}</p>
                                    </div>
                                </div>

                                {/* Contact */}
                                <div className="mt-4 space-y-2">
                                    {data.phone ? (
                                        <a href={`tel:${data.phone}`} className="flex items-center gap-2 text-sm hover:text-primary transition-colors">
                                            <Phone size={14} className="text-muted-foreground shrink-0" />
                                            {data.phone}
                                        </a>
                                    ) : (
                                        <span className="flex items-center gap-2 text-sm text-muted-foreground">
                                            <Phone size={14} className="shrink-0" />
                                            {t('customers.noPhone')}
                                        </span>
                                    )}
                                    {data.email ? (
                                        <a href={`mailto:${data.email}`} className="flex items-center gap-2 text-sm hover:text-primary transition-colors">
                                            <Mail size={14} className="text-muted-foreground shrink-0" />
                                            {data.email}
                                        </a>
                                    ) : (
                                        <span className="flex items-center gap-2 text-sm text-muted-foreground">
                                            <Mail size={14} className="shrink-0" />
                                            {t('customers.noEmail')}
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* Stats */}
                            <div className="px-6 py-5 grid grid-cols-2 gap-3">
                                <div className="bg-muted rounded-lg px-3 py-3 text-center">
                                    <ShoppingBag size={15} className="mx-auto mb-1 text-muted-foreground" />
                                    <p className="text-lg font-semibold">{data.orders_count}</p>
                                    <p className="text-xs text-muted-foreground">{t('customers.statTotalOrders')}</p>
                                </div>
                                <div className="bg-muted rounded-lg px-3 py-3 text-center">
                                    <Star size={15} className="mx-auto mb-1 text-amber-500" />
                                    <p className="text-lg font-semibold">{data.loyalty_points.toLocaleString()}</p>
                                    <p className="text-xs text-muted-foreground">{t('customers.statPoints')}</p>
                                </div>
                                <div className="bg-muted rounded-lg px-3 py-3 text-center">
                                    <span className="block text-xs text-muted-foreground mb-1">{t('customers.statSpent')}</span>
                                    <p className="text-base font-semibold leading-tight">{fmt(data.total_spent)}</p>
                                    <p className="text-xs text-muted-foreground">{t('customers.statTotalSpent')}</p>
                                </div>
                                <div className="bg-muted rounded-lg px-3 py-3 text-center">
                                    <Calendar size={15} className="mx-auto mb-1 text-muted-foreground" />
                                    <p className="text-sm font-semibold leading-snug">
                                        {data.last_order_date ? fmtDate(data.last_order_date) : '—'}
                                    </p>
                                    <p className="text-xs text-muted-foreground">{t('customers.statLastOrder')}</p>
                                </div>
                            </div>

                            {/* Notes */}
                            {data.notes && (
                                <div className="px-6 py-4">
                                    <div className="flex items-center gap-2 mb-2">
                                        <StickyNote size={14} className="text-muted-foreground" />
                                        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('customers.labelNotes')}</span>
                                    </div>
                                    <p className="text-sm text-text whitespace-pre-wrap">{data.notes}</p>
                                </div>
                            )}

                            {/* Recent orders */}
                            <div className="px-6 py-5">
                                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">{t('customers.recentOrders')}</p>
                                {!data.recent_orders || data.recent_orders.length === 0 ? (
                                    <p className="text-sm text-muted-foreground">{t('customers.noOrdersYet')}</p>
                                ) : (
                                    <div className="space-y-1">
                                        {data.recent_orders.map(order => (
                                            <button
                                                key={order.id}
                                                onClick={() => { onClose(); onViewOrder(order.reference); }}
                                                className="w-full flex items-center justify-between py-2.5 px-2 -mx-2 rounded-lg hover:bg-primary-bg transition-colors border-b border-primary-border/40 last:border-0 group"
                                            >
                                                <div className="min-w-0 text-start">
                                                    <p className="text-sm font-medium font-mono">{order.reference}</p>
                                                    <p className="text-xs text-muted-foreground">{fmtDate(order.created_at)}</p>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <OrderStatusBadge status={order.status} />
                                                    <span className="text-sm font-medium">{fmt(order.total)}</span>
                                                    <ExternalLink size={12} className="text-muted-foreground group-hover:text-muted-foreground transition-colors" />
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer actions */}
                {data && (
                    <div className="px-6 py-4 border-t border-primary-border/40 flex items-center gap-2 shrink-0">
                        <button
                            onClick={() => { onEdit(data); onClose(); }}
                            className="flex-1 h-9 rounded-lg text-sm border border-primary-border bg-bg hover:bg-muted transition-colors flex items-center justify-center gap-2"
                        >
                            <Pencil size={13} />
                            {t('common.edit')}
                        </button>
                        <button
                            onClick={() => { onDelete(data); onClose(); }}
                            className="flex-1 h-9 rounded-lg text-sm text-destructive border border-destructive/30 hover:bg-muted transition-colors flex items-center justify-center gap-2"
                        >
                            <Trash2 size={13} />
                            {t('common.delete')}
                        </button>
                    </div>
                )}
            </div>
        </>
    );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function CustomersPage() {
    const { format: fmt } = useTenantMoney();
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const navigate    = useNavigate();

    const [search, setSearch]               = useState('');
    const [page, setPage]                   = useState(1);
    const [modalOpen, setModalOpen]         = useState(false);
    const [editing, setEditing]             = useState<Customer | null>(null);
    const [deleting, setDeleting]           = useState<Customer | null>(null);
    const [slideId, setSlideId]             = useState<string | null>(null);

    const debouncedSearch = useDebouncedValue(search, 300);

    // Reset to page 1 on search change
    useEffect(() => { setPage(1); }, [debouncedSearch]);

    const { data, isLoading, isError } = useQuery({
        queryKey: ['customers', debouncedSearch, page],
        queryFn: () => api.get('/customers', {
            params: { search: debouncedSearch || undefined, page, per_page: 20 },
        }).then(r => r.data as PaginatedCustomers),
        staleTime: 2 * 60_000,
        placeholderData: (prev) => prev,
    });

    const customers = data?.data ?? [];
    const meta      = data?.meta;

    const invalidate = useCallback(() => {
        invalidateResource(queryClient, 'customers');
        if (slideId) queryClient.invalidateQueries({ queryKey: ['customer', slideId] });
    }, [queryClient, slideId]);

    const handleNew = () => { setEditing(null); setModalOpen(true); };
    const handleEdit = (c: Customer) => { setEditing(c); setModalOpen(true); };

    const handleDeleted = () => {
        invalidate();
        if (slideId) setSlideId(null);
    };

    return (
        <section className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{t('customers.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        {t('customers.subtitle')}
                    </p>
                </div>
                <button onClick={handleNew} className="btn btn-primary">
                    <Plus size={15} />
                    {t('customers.newCustomer')}
                </button>
            </div>

            {/* Search */}
            <div className="search-field max-w-sm w-full">
                <Search size={14} />
                <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder={t('customers.searchPlaceholder')}
                    className="w-full pe-8"
                />
                {search && (
                    <button onClick={() => setSearch('')} className="search-clear">
                        <X size={12} />
                    </button>
                )}
            </div>

            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0 mt-px" />
                    {t('customers.loadError')}
                </div>
            )}

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-card overflow-hidden">
                <table className="w-full">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted/50">
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('customers.colCustomer')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider hidden sm:table-cell">{t('customers.colPhone')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">{t('customers.colOrders')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">{t('customers.colTotalSpent')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden lg:table-cell">{t('customers.colPoints')}</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('customers.colStatus')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading && Array.from({ length: 7 }).map((_, i) => (
                            <tr key={i} className="border-b border-primary-border/40">
                                <td className="py-3 px-4">
                                    <div className="flex items-center gap-2.5">
                                        <div className="h-7 w-7 rounded-full shimmer shrink-0" style={{ animationDelay: `${i * 55}ms` }} />
                                        <div className="h-3 w-32 rounded shimmer" style={{ animationDelay: `${i * 55 + 20}ms` }} />
                                    </div>
                                </td>
                                <td className="py-3 px-4 hidden sm:table-cell"><div className="h-3 w-24 rounded shimmer" style={{ animationDelay: `${i * 55 + 40}ms` }} /></td>
                                <td className="py-3 px-4 hidden md:table-cell"><div className="h-3 w-8 rounded shimmer ms-auto" style={{ animationDelay: `${i * 55 + 60}ms` }} /></td>
                                <td className="py-3 px-4 hidden md:table-cell"><div className="h-3 w-20 rounded shimmer ms-auto" style={{ animationDelay: `${i * 55 + 80}ms` }} /></td>
                                <td className="py-3 px-4 hidden lg:table-cell"><div className="h-3 w-10 rounded shimmer ms-auto" style={{ animationDelay: `${i * 55 + 100}ms` }} /></td>
                                <td className="py-3 px-4"><div className="h-5 w-14 rounded-full shimmer ms-auto" style={{ animationDelay: `${i * 55 + 120}ms` }} /></td>
                            </tr>
                        ))}

                        {!isLoading && !isError && customers.length === 0 && (
                            <tr>
                                <td colSpan={6}>
                                    <div className="empty-state py-20">
                                        <User className="w-8 h-8 text-muted-foreground/40" />
                                        <p className="empty-state-title">
                                            {debouncedSearch ? t('customers.noMatch', { search: debouncedSearch }) : t('customers.noCustomers')}
                                        </p>
                                        {!debouncedSearch && (
                                            <>
                                                <p className="empty-state-body">{t('customers.addFirst')}</p>
                                                <button onClick={handleNew} className="btn btn-primary btn-sm mt-2">
                                                    <Plus size={13} />
                                                    {t('customers.newCustomer')}
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </td>
                            </tr>
                        )}

                        {customers.map(c => (
                            <tr
                                key={c.id}
                                onClick={() => setSlideId(c.id)}
                                className="clickable group border-b border-primary-border/40"
                            >
                                <td className="py-3 px-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-full bg-primary-bg text-primary flex items-center justify-center text-sm font-semibold shrink-0">
                                            {c.name.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium truncate">{c.name}</p>
                                            {c.email && <p className="text-xs text-muted-foreground truncate">{c.email}</p>}
                                        </div>
                                    </div>
                                </td>
                                <td className="py-3 px-4 text-sm text-muted-foreground hidden sm:table-cell">
                                    {c.phone ?? <span className="text-muted-foreground">—</span>}
                                </td>
                                <td className="py-3 px-4 text-sm text-end hidden md:table-cell">
                                    {c.orders_count > 0
                                        ? <span className="font-medium">{c.orders_count}</span>
                                        : <span className="text-muted-foreground">0</span>
                                    }
                                </td>
                                <td className="py-3 px-4 text-sm text-end font-medium hidden md:table-cell">
                                    {c.total_spent > 0
                                        ? fmt(c.total_spent)
                                        : <span className="text-muted-foreground">—</span>
                                    }
                                </td>
                                <td className="py-3 px-4 text-sm text-end hidden lg:table-cell">
                                    {c.loyalty_points > 0
                                        ? <span className="inline-flex items-center gap-1"><Star size={11} className="text-amber-500" />{c.loyalty_points.toLocaleString()}</span>
                                        : <span className="text-muted-foreground">0</span>
                                    }
                                </td>
                                <td className="py-3 px-4 text-end">
                                    <div className="flex items-center justify-end gap-2">
                                        <span className={cn(
                                            'inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium',
                                            c.is_active
                                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                                : 'bg-muted text-muted-foreground'
                                        )}>
                                            <span className={cn('w-1.5 h-1.5 rounded-full', c.is_active ? 'bg-emerald-500' : 'bg-muted-foreground')} />
                                            {c.is_active ? t('common.active') : t('common.inactive')}
                                        </span>
                                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button
                                                onClick={e => { e.stopPropagation(); handleEdit(c); }}
                                                className="p-1.5 rounded-md text-muted-foreground hover:text-text hover:bg-muted transition-colors"
                                                title="Edit"
                                            >
                                                <Pencil size={13} />
                                            </button>
                                            <button
                                                onClick={e => { e.stopPropagation(); setDeleting(c); }}
                                                className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors"
                                                title="Delete"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                {/* Pagination */}
                {meta && meta.last_page > 1 && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-primary-border/40 bg-muted/50">
                        <p className="pagination-info">
                            {t('common.showingOf', {
                                from: (meta.current_page - 1) * meta.per_page + 1,
                                to:   Math.min(meta.current_page * meta.per_page, meta.total),
                                total: meta.total,
                            })}
                        </p>
                        <div className="flex items-center gap-1">
                            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={meta.current_page === 1} className="pagination-btn">
                                <ChevronLeft size={14} className="rtl:rotate-180" />
                            </button>
                            <span className="pagination-info px-3">{meta.current_page} / {meta.last_page}</span>
                            <button onClick={() => setPage(p => Math.min(meta.last_page, p + 1))} disabled={meta.current_page === meta.last_page} className="pagination-btn">
                                <ChevronRight size={14} className="rtl:rotate-180" />
                            </button>
                        </div>
                    </div>
                )}

                {/* Footer count (no pagination) */}
                {meta && meta.last_page <= 1 && !isLoading && customers.length > 0 && (
                    <div className="px-4 py-3 border-t border-primary-border/40 bg-muted/50 text-xs text-muted-foreground">
                        {meta.total === 1 ? t('customers.countOne', { count: meta.total }) : t('customers.countPlural', { count: meta.total })}
                        {debouncedSearch && ` ${t('customers.matching')}`}
                    </div>
                )}
            </div>

            {/* Customer slide-over */}
            <CustomerSlideOver
                customerId={slideId}
                onClose={() => setSlideId(null)}
                onEdit={handleEdit}
                onDelete={setDeleting}
                onViewOrder={(ref) => navigate(`/orders?search=${encodeURIComponent(ref)}`)}
            />

            {/* Modals */}
            <CustomerModal
                open={modalOpen}
                editing={editing}
                onClose={() => setModalOpen(false)}
                onSaved={invalidate}
            />

            <DeleteDialog
                customer={deleting}
                onClose={() => setDeleting(null)}
                onDeleted={handleDeleted}
            />
        </section>
    );
}
