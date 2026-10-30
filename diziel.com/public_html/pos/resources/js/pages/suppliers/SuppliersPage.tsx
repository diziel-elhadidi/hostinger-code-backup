import { useState } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, Search, Pencil, Trash2, CheckCircle, XCircle, Building2, BookOpen, CreditCard, X } from 'lucide-react';
import api from '@/services/api';
import { invalidateResource } from '@/lib/invalidateResource';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from 'react-i18next';

interface Supplier {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    tax_no: string | null;
    opening_balance: number;
    is_active: boolean;
    notes: string | null;
    created_at: string;
}

const EMPTY_FORM = {
    name: '',
    phone: '',
    email: '',
    address: '',
    tax_no: '',
    opening_balance: '',
    is_active: true,
    notes: '',
};

export default function SuppliersPage() {
    const { t } = useTranslation();
    const can = useAuthStore((s) => s.can);
    const qc = useQueryClient();
    const canManage = can('suppliers.manage');
    const canViewLedger = can('supplier-ledger.view');
    const canCreatePayment = can('supplier-payments.create');

    const [search, setSearch] = useState('');
    const debouncedSearch = useDebouncedValue(search);
    const [modal, setModal] = useState<'create' | 'edit' | null>(null);
    const [editing, setEditing] = useState<Supplier | null>(null);
    const [form, setForm] = useState({ ...EMPTY_FORM });
    const [errors, setErrors] = useState<Record<string, string[]>>({});
    const [page, setPage] = useState(1);

    const { data, isLoading } = useQuery({
        queryKey: ['suppliers', page, debouncedSearch],
        queryFn: () =>
            api.get('/suppliers', { params: { page, search: debouncedSearch || undefined, per_page: 20 } }).then((r) => r.data),
        staleTime: 30_000,
        placeholderData: (prev) => prev,
    });

    const save = useMutation({
        mutationFn: (payload: typeof form) => {
            const body = {
                ...payload,
                opening_balance: parseFloat(payload.opening_balance as string) || 0,
            };
            return editing
                ? api.put(`/suppliers/${editing.id}`, body)
                : api.post('/suppliers', body);
        },
        onSuccess: () => {
            invalidateResource(qc, 'suppliers');
            closeModal();
        },
        onError: (err: any) => setErrors(err.response?.data?.errors ?? {}),
    });

    const remove = useMutation({
        mutationFn: (id: string) => api.delete(`/suppliers/${id}`),
        onSuccess: () => invalidateResource(qc, 'suppliers'),
    });

    const openCreate = () => {
        setEditing(null);
        setForm({ ...EMPTY_FORM });
        setErrors({});
        setModal('create');
    };

    const openEdit = (s: Supplier) => {
        setEditing(s);
        setForm({
            name: s.name,
            phone: s.phone ?? '',
            email: s.email ?? '',
            address: s.address ?? '',
            tax_no: s.tax_no ?? '',
            opening_balance: String(s.opening_balance),
            is_active: s.is_active,
            notes: s.notes ?? '',
        });
        setErrors({});
        setModal('edit');
    };

    const closeModal = () => { setModal(null); setEditing(null); };

    const suppliers: Supplier[] = data?.data ?? [];
    const meta = data?.meta;

    return (
        <div className="flex flex-col gap-6 p-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-semibold text-text">{t('suppliersPage.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('suppliersPage.subtitle')}</p>
                </div>
                {canManage && (
                    <button
                        onClick={openCreate}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary-hover transition-colors"
                    >
                        <Plus className="w-4 h-4" />
                        {t('suppliersPage.addSupplier')}
                    </button>
                )}
            </div>

            {/* Search */}
            <div className="relative max-w-sm">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                    type="text"
                    placeholder={t('suppliersPage.searchPlaceholder')}
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    className="w-full ps-9 pe-4 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
            </div>

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('suppliersPage.colName')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('suppliersPage.colPhone')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('suppliersPage.colEmail')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('suppliersPage.colTaxNo')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('suppliersPage.colBalance')}</th>
                            <th className="text-center px-4 py-3 font-medium text-muted-foreground">{t('suppliersPage.colStatus')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr>
                                <td colSpan={7} className="text-center py-12 text-muted-foreground">{t('suppliersPage.loading')}</td>
                            </tr>
                        ) : suppliers.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="py-16 text-center">
                                    <Building2 className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                                    <p className="text-muted-foreground text-sm">{t('suppliersPage.noSuppliers')}</p>
                                </td>
                            </tr>
                        ) : (
                            suppliers.map((s) => (
                                <tr key={s.id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                                    <td className="px-4 py-3 font-medium">{s.name}</td>
                                    <td className="px-4 py-3 text-muted-foreground">{s.phone ?? '—'}</td>
                                    <td className="px-4 py-3 text-muted-foreground">{s.email ?? '—'}</td>
                                    <td className="px-4 py-3 text-muted-foreground">{s.tax_no ?? '—'}</td>
                                    <td className="px-4 py-3 text-end font-mono">{s.opening_balance.toFixed(2)}</td>
                                    <td className="px-4 py-3 text-center">
                                        {s.is_active ? (
                                            <span className="inline-flex items-center gap-1 text-xs font-medium text-primary bg-primary-bg px-2 py-0.5 rounded-full border border-primary-border">
                                                <CheckCircle className="w-3 h-3" /> {t('common.active')}
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                                                <XCircle className="w-3 h-3" /> {t('common.inactive')}
                                            </span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center justify-end gap-1">
                                            {canViewLedger && (
                                                <Link
                                                    to={`/suppliers/${s.id}/ledger`}
                                                    title={t('suppliersPage.viewLedger')}
                                                    className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-primary transition-colors"
                                                >
                                                    <BookOpen className="w-3.5 h-3.5" />
                                                </Link>
                                            )}
                                            {canCreatePayment && (
                                                <Link
                                                    to={`/suppliers/${s.id}/ledger?openPayment=1`}
                                                    title={t('suppliersPage.recordPayment')}
                                                    className="p-1.5 rounded-md hover:bg-primary-bg text-muted-foreground hover:text-primary transition-colors"
                                                >
                                                    <CreditCard className="w-3.5 h-3.5" />
                                                </Link>
                                            )}
                                            {canManage && (
                                                <>
                                                    <button
                                                        onClick={() => openEdit(s)}
                                                        className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-text transition-colors"
                                                    >
                                                        <Pencil className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        onClick={() => { if (confirm(t('suppliersPage.deleteConfirm', { name: s.name }))) remove.mutate(s.id); }}
                                                        className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-destructive transition-colors"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            {meta && meta.last_page > 1 && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>{t('suppliersPage.showingOf', { count: suppliers.length, total: meta.total })}</span>
                    <div className="flex gap-2">
                        <button disabled={page === 1} onClick={() => setPage(p => p - 1)}
                            className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40 transition-colors">
                            {t('common.prev')}
                        </button>
                        <button disabled={page === meta.last_page} onClick={() => setPage(p => p + 1)}
                            className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40 transition-colors">
                            {t('common.next')}
                        </button>
                    </div>
                </div>
            )}

            {/* Modal */}
            {modal && (
                <div className="modal-overlay">
                    <div className="modal-backdrop" onClick={closeModal} />
                    <div className="modal-panel modal-panel-lg">
                        <div className="modal-header">
                            <p className="modal-title">
                                {modal === 'create' ? t('suppliersPage.addSupplier') : t('suppliersPage.editSupplier')}
                            </p>
                            <button onClick={closeModal} className="modal-close">
                                <X size={15} />
                            </button>
                        </div>
                        <div className="modal-body">
                            {([
                                ['name', t('suppliersPage.fieldName'), 'text'],
                                ['phone', t('suppliersPage.fieldPhone'), 'text'],
                                ['email', t('suppliersPage.fieldEmail'), 'email'],
                                ['address', t('suppliersPage.fieldAddress'), 'text'],
                                ['tax_no', t('suppliersPage.fieldTaxNo'), 'text'],
                                ['opening_balance', t('suppliersPage.fieldOpeningBalance'), 'number'],
                            ] as [keyof typeof form, string, string][]).map(([field, label, type]) => (
                                <div className="form-field" key={field}>
                                    <label className="form-label">{label}</label>
                                    <input
                                        type={type}
                                        value={String(form[field])}
                                        onChange={(e) => setForm(f => ({ ...f, [field]: e.target.value }))}
                                        className="w-full"
                                    />
                                    {errors[field] && <p className="form-error-text">{errors[field][0]}</p>}
                                </div>
                            ))}
                            <div className="form-field">
                                <label className="form-label">{t('common.notes')}</label>
                                <textarea
                                    rows={2}
                                    value={form.notes}
                                    onChange={(e) => setForm(f => ({ ...f, notes: e.target.value }))}
                                    className="w-full resize-none"
                                />
                            </div>
                            <label className="flex items-center gap-2.5 cursor-pointer select-none text-sm">
                                <input
                                    type="checkbox"
                                    checked={form.is_active}
                                    onChange={(e) => setForm(f => ({ ...f, is_active: e.target.checked }))}
                                    className="rounded"
                                />
                                {t('common.active')}
                            </label>
                        </div>
                        <div className="modal-footer">
                            <button onClick={closeModal} className="btn btn-ghost">
                                {t('common.cancel')}
                            </button>
                            <button
                                disabled={save.isPending}
                                onClick={() => save.mutate(form)}
                                className="btn btn-primary"
                            >
                                {save.isPending ? t('common.saving') : modal === 'create' ? t('suppliersPage.create') : t('common.save')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
