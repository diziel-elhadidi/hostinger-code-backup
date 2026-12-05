import { useState, useEffect } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Eye, Trash2, CheckSquare, XCircle, PackageCheck } from 'lucide-react';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from 'react-i18next';

interface ReceiptItem {
    id?: string;
    product_id: string;
    product?: { id: string; name: string; sku: string; unit: string };
    qty: string;
    unit_cost: string;
    total?: number;
}

interface Receipt {
    id: string;
    reference: string;
    supplier_invoice_no: string | null;
    date: string;
    notes: string | null;
    status: 'draft' | 'posted' | 'cancelled';
    total: number;
    supplier: { id: string; name: string } | null;
    branch: { id: string; name: string } | null;
    warehouse?: { id: string; name: string; code: string } | null;
    user: { id: string; name: string } | null;
    items?: ReceiptItem[];
    created_at: string;
}

const STATUS_STYLE: Record<string, string> = {
    draft:     'bg-muted text-text border border-primary-border',
    posted:    'bg-primary-bg text-primary border border-primary-border',
    cancelled: 'bg-muted text-destructive border border-destructive',
};

const EMPTY_ITEM = (): ReceiptItem => ({ product_id: '', qty: '1', unit_cost: '0' });

export default function ReceiptsPage() {
    const { t } = useTranslation();
    const can = useAuthStore((s) => s.can);
    const qc = useQueryClient();
    const canCreate  = can('receipts.create');
    const canApprove = can('purchases.approve');
    const statusLabel = (status: Receipt['status']) => t(`receiptsPage.status.${status}`);

    const [search, setSearch]     = useState('');
    const debouncedSearch = useDebouncedValue(search);
    const [statusFilter, setStatus] = useState('');
    const [page, setPage]         = useState(1);
    const [modal, setModal]       = useState<'create' | 'view' | null>(null);
    const [viewing, setViewing]   = useState<Receipt | null>(null);
    const [errors, setErrors]     = useState<Record<string, any>>({});

    // Form state
    const [form, setForm] = useState({
        branch_id:           '',
        warehouse_id:        '',
        supplier_id:         '',
        reference:           '',
        supplier_invoice_no: '',
        date:                new Date().toISOString().slice(0, 10),
        notes:               '',
    });
    const [items, setItems] = useState<ReceiptItem[]>([EMPTY_ITEM()]);

    // Warehouses by branch (dependent query)
    const { data: warehousesData } = useQuery({
        queryKey: ['warehouses-by-branch', form.branch_id],
        queryFn: () => api.get('/warehouses', { params: { branch_id: form.branch_id, per_page: 50 } }).then(r => r.data.data),
        enabled: !!form.branch_id,
        staleTime: 10 * 60_000,
    });

    // Auto-select default warehouse when warehouses load
    useEffect(() => {
        if (!form.branch_id || form.warehouse_id || !warehousesData?.length) return;
        const def = warehousesData.find((w: any) => w.is_default) ?? warehousesData[0];
        if (def) setForm(f => ({ ...f, warehouse_id: def.id }));
    }, [warehousesData, form.branch_id, form.warehouse_id]);

    // Lookups
    const { data: branches } = useQuery({
        queryKey: ['branches-lookup'],
        queryFn: () => api.get('/branches').then(r => r.data.data),
        staleTime: 10 * 60_000,
    });
    const { data: suppliers } = useQuery({
        queryKey: ['suppliers-lookup'],
        queryFn: () => api.get('/suppliers', { params: { is_active: true, per_page: 100 } }).then(r => r.data.data),
        staleTime: 10 * 60_000,
    });
    const { data: products } = useQuery({
        queryKey: ['products-lookup'],
        queryFn: () => api.get('/products', { params: { per_page: 500 } }).then(r => r.data.data),
        staleTime: 10 * 60_000,
    });

    const { data, isLoading } = useQuery({
        queryKey: ['receipts', page, debouncedSearch, statusFilter],
        queryFn: () =>
            api.get('/receipts', {
                params: { page, search: debouncedSearch || undefined, status: statusFilter || undefined, per_page: 20 },
            }).then(r => r.data),
        staleTime: 30_000,
        placeholderData: (prev) => prev,
    });

    const create = useMutation({
        mutationFn: () =>
            api.post('/receipts', {
                ...form,
                supplier_id: form.supplier_id || null,
                items: items.map(i => ({
                    product_id: i.product_id,
                    qty:        parseFloat(i.qty) || 0,
                    unit_cost:  parseFloat(i.unit_cost) || 0,
                })),
            }),
        onSuccess: () => { qc.invalidateQueries({ queryKey: ['receipts'] }); closeModal(); },
        onError: (e: any) => setErrors(e.response?.data?.errors ?? {}),
    });

    const post = useMutation({
        mutationFn: (id: string) => api.post(`/receipts/${id}/post`),
        onSuccess: () => { qc.invalidateQueries({ queryKey: ['receipts'] }); closeModal(); },
        onError: (e: any) => alert(e.response?.data?.message ?? t('receiptsPage.failed')),
    });

    const cancel = useMutation({
        mutationFn: (id: string) => api.post(`/receipts/${id}/cancel`),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['receipts'] }),
    });

    const remove = useMutation({
        mutationFn: (id: string) => api.delete(`/receipts/${id}`),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['receipts'] }),
    });

    const openView = async (r: Receipt) => {
        const res = await api.get(`/receipts/${r.id}`);
        setViewing(res.data.data);
        setModal('view');
    };

    const openCreate = () => {
        setForm({ branch_id: '', warehouse_id: '', supplier_id: '', reference: '', supplier_invoice_no: '', date: new Date().toISOString().slice(0, 10), notes: '' });
        setItems([EMPTY_ITEM()]);
        setErrors({});
        setModal('create');
    };

    const closeModal = () => { setModal(null); setViewing(null); };

    const addItem = () => setItems(it => [...it, EMPTY_ITEM()]);
    const removeItem = (idx: number) => setItems(it => it.filter((_, i) => i !== idx));
    const setItemField = (idx: number, field: keyof ReceiptItem, val: string) =>
        setItems(it => it.map((item, i) => i === idx ? { ...item, [field]: val } : item));

    const handleCreate = () => {
        if (!form.warehouse_id) {
            setErrors(prev => ({ ...prev, warehouse_id: [t('receiptsPage.warehouseRequired')] }));
            return;
        }

        create.mutate();
    };

    const lineTotal = (i: ReceiptItem) =>
        ((parseFloat(i.qty) || 0) * (parseFloat(i.unit_cost) || 0)).toFixed(2);

    const grandTotal = items.reduce((s, i) => s + (parseFloat(i.qty) || 0) * (parseFloat(i.unit_cost) || 0), 0);

    const receipts: Receipt[] = data?.data ?? [];
    const meta = data?.meta;

    return (
        <div className="flex flex-col gap-6 p-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-semibold text-text">{t('receiptsPage.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('receiptsPage.subtitle')}</p>
                </div>
                {canCreate && (
                    <button onClick={openCreate}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary-hover transition-colors">
                        <Plus className="w-4 h-4" /> {t('receiptsPage.newReceipt')}
                    </button>
                )}
            </div>

            {/* Filters */}
            <div className="flex gap-3 flex-wrap">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <input type="text" placeholder={t('receiptsPage.searchPlaceholder')} value={search}
                        onChange={e => { setSearch(e.target.value); setPage(1); }}
                        className="w-full ps-9 pe-4 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
                </div>
                <select value={statusFilter} onChange={e => { setStatus(e.target.value); setPage(1); }}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                    <option value="">{t('receiptsPage.allStatuses')}</option>
                    <option value="draft">{t('receiptsPage.statusDraft')}</option>
                    <option value="posted">{t('receiptsPage.statusPosted')}</option>
                    <option value="cancelled">{t('receiptsPage.statusCancelled')}</option>
                </select>
            </div>

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('receiptsPage.colReference')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('receiptsPage.colSupplier')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('receiptsPage.colBranch')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('receiptsPage.colDate')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('receiptsPage.colTotal')}</th>
                            <th className="text-center px-4 py-3 font-medium text-muted-foreground">{t('receiptsPage.colStatus')}</th>
                            <th className="w-28 px-4 py-3" />
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr><td colSpan={7} className="text-center py-12 text-muted-foreground">{t('receiptsPage.loading')}</td></tr>
                        ) : receipts.length === 0 ? (
                            <tr><td colSpan={7} className="py-16 text-center">
                                <PackageCheck className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                                <p className="text-muted-foreground text-sm">{t('receiptsPage.noRows')}</p>
                            </td></tr>
                        ) : receipts.map(r => (
                            <tr key={r.id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                                <td className="px-4 py-3 font-mono font-medium">{r.reference}</td>
                                <td className="px-4 py-3 text-muted-foreground">{r.supplier?.name ?? t('common.noResults')}</td>
                                <td className="px-4 py-3 text-muted-foreground">{r.branch?.name ?? t('common.noResults')}</td>
                                <td className="px-4 py-3 text-muted-foreground">{r.date}</td>
                                <td className="px-4 py-3 text-end font-mono">{r.total.toFixed(2)}</td>
                                <td className="px-4 py-3 text-center">
                                    <span className={`inline-block text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[r.status]}`}>
                                        {statusLabel(r.status)}
                                    </span>
                                </td>
                                <td className="px-4 py-3">
                                    <div className="flex items-center justify-end gap-1">
                                        <button onClick={() => openView(r)}
                                            className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-text transition-colors">
                                            <Eye className="w-3.5 h-3.5" />
                                        </button>
                                        {canApprove && r.status === 'draft' && (
                                            <button onClick={() => post.mutate(r.id)} title={t('receiptsPage.postReceipt')}
                                                className="p-1.5 rounded-md hover:bg-primary-bg text-muted-foreground hover:text-primary transition-colors">
                                                <CheckSquare className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                        {canCreate && r.status === 'draft' && (
                                            <>
                                                <button onClick={() => cancel.mutate(r.id)} title={t('receiptsPage.cancelReceipt')}
                                                    className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-text transition-colors">
                                                    <XCircle className="w-3.5 h-3.5" />
                                                </button>
                                                <button onClick={() => { if (confirm(t('receiptsPage.deleteConfirm'))) remove.mutate(r.id); }}
                                                    className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-destructive transition-colors">
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {meta && meta.last_page > 1 && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>{t('receiptsPage.showingOf', { count: receipts.length, total: meta.total })}</span>
                    <div className="flex gap-2">
                        <button disabled={page === 1} onClick={() => setPage(p => p - 1)}
                            className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40">{t('common.prev')}</button>
                        <button disabled={page === meta.last_page} onClick={() => setPage(p => p + 1)}
                            className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40">{t('common.next')}</button>
                    </div>
                </div>
            )}

            {/* Create Modal */}
            {modal === 'create' && (
                <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 p-4 pt-16 overflow-y-auto">
                    <div className="bg-bg rounded-xl shadow-xl w-full max-w-3xl border border-primary-border mb-8">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-primary-border/40">
                            <h2 className="font-semibold text-text">{t('receiptsPage.modalCreateTitle')}</h2>
                            <button onClick={closeModal} className="text-muted-foreground hover:text-text">✕</button>
                        </div>
                        <div className="px-6 py-5 space-y-5">
                            {/* Header fields */}
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium mb-1">{t('receiptsPage.formBranch')}</label>
                                    <select value={form.branch_id}
                                        onChange={e => setForm(f => ({ ...f, branch_id: e.target.value, warehouse_id: '' }))}
                                        className="w-full">
                                        <option value="">{t('receiptsPage.selectBranch')}</option>
                                        {(branches ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
                                    </select>
                                    {errors['branch_id'] && <p className="text-xs text-destructive mt-1">{errors['branch_id'][0]}</p>}
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1">{t('receiptsPage.formSupplier')}</label>
                                    <select value={form.supplier_id} onChange={e => setForm(f => ({ ...f, supplier_id: e.target.value }))}
                                        className="w-full">
                                        <option value="">{t('receiptsPage.noSupplier')}</option>
                                        {(suppliers ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    </select>
                                </div>
                                <div className="col-span-2">
                                    <label className="block text-sm font-medium mb-1">{t('receiptsPage.formWarehouse')}</label>
                                    <select value={form.warehouse_id}
                                        onChange={e => setForm(f => ({ ...f, warehouse_id: e.target.value }))}
                                        disabled={!form.branch_id}
                                        className="w-full">
                                        <option value="">{form.branch_id ? t('receiptsPage.selectWarehouse') : t('receiptsPage.selectBranchFirst')}</option>
                                        {(warehousesData ?? []).map((w: any) => (
                                            <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
                                        ))}
                                    </select>
                                    {errors['warehouse_id'] && <p className="text-xs text-destructive mt-1">{errors['warehouse_id'][0]}</p>}
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1">{t('receiptsPage.formReference')}</label>
                                    <input type="text" value={form.reference}
                                        onChange={e => setForm(f => ({ ...f, reference: e.target.value }))}
                                        className="w-full" />
                                    {errors['reference'] && <p className="text-xs text-destructive mt-1">{errors['reference'][0]}</p>}
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1">{t('receiptsPage.formSupplierInvoiceNo')}</label>
                                    <input type="text" value={form.supplier_invoice_no}
                                        onChange={e => setForm(f => ({ ...f, supplier_invoice_no: e.target.value }))}
                                        className="w-full" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1">{t('receiptsPage.formDate')}</label>
                                    <input type="date" value={form.date}
                                        onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                                        className="w-full" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1">{t('receiptsPage.formNotes')}</label>
                                    <input type="text" value={form.notes}
                                        onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                                        className="w-full" />
                                </div>
                            </div>

                            {/* Items */}
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <h3 className="font-medium text-sm">{t('receiptsPage.items')}</h3>
                                    <button onClick={addItem}
                                        className="flex items-center gap-1 text-xs text-primary hover:underline font-medium">
                                        <Plus className="w-3.5 h-3.5" /> {t('receiptsPage.addLine')}
                                    </button>
                                </div>
                                {errors['items'] && <p className="text-xs text-destructive mb-2">{Array.isArray(errors['items']) ? errors['items'][0] : errors['items']}</p>}
                                <div className="rounded-lg border border-primary-border overflow-hidden">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="bg-muted border-b border-primary-border/40">
                                                <th className="text-start px-3 py-2 font-medium text-muted-foreground">{t('receiptsPage.product')}</th>
                                                <th className="text-end px-3 py-2 font-medium text-muted-foreground w-24">{t('receiptsPage.qty')}</th>
                                                <th className="text-end px-3 py-2 font-medium text-muted-foreground w-28">{t('receiptsPage.unitCost')}</th>
                                                <th className="text-end px-3 py-2 font-medium text-muted-foreground w-24">{t('receiptsPage.total')}</th>
                                                <th className="w-10" />
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {items.map((item, idx) => (
                                                <tr key={idx} className="border-b border-primary-border/40">
                                                    <td className="px-3 py-2">
                                                        <select value={item.product_id}
                                                            onChange={e => setItemField(idx, 'product_id', e.target.value)}
                                                            className="w-full h-8 px-2 text-xs">
                                                            <option value="">{t('receiptsPage.selectProduct')}</option>
                                                            {(products ?? []).map((p: any) => (
                                                                <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                                                            ))}
                                                        </select>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <input type="number" min="0.01" step="0.01" value={item.qty}
                                                            onChange={e => setItemField(idx, 'qty', e.target.value)}
                                                            className="w-full h-8 px-2 text-xs text-end" />
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <input type="number" min="0" step="0.01" value={item.unit_cost}
                                                            onChange={e => setItemField(idx, 'unit_cost', e.target.value)}
                                                            className="w-full h-8 px-2 text-xs text-end" />
                                                    </td>
                                                    <td className="px-3 py-2 text-end font-mono text-muted-foreground">
                                                        {lineTotal(item)}
                                                    </td>
                                                    <td className="px-2 py-2 text-center">
                                                        {items.length > 1 && (
                                                            <button onClick={() => removeItem(idx)}
                                                                className="text-muted-foreground hover:text-destructive">
                                                                <XCircle className="w-4 h-4" />
                                                            </button>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                        <tfoot>
                                            <tr className="bg-muted">
                                                <td colSpan={3} className="px-3 py-2 text-end font-medium text-sm">{t('receiptsPage.total')}</td>
                                                <td className="px-3 py-2 text-end font-mono font-semibold">{grandTotal.toFixed(2)}</td>
                                                <td />
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-primary-border/40">
                            <button onClick={closeModal}
                                className="btn btn-ghost">{t('common.cancel')}</button>
                            <button
                                disabled={create.isPending || !form.warehouse_id}
                                onClick={handleCreate}
                                className="btn btn-primary">
                                {create.isPending ? t('common.saving') : t('receiptsPage.saveDraft')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* View Modal */}
            {modal === 'view' && viewing && (
                <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 p-4 pt-16 overflow-y-auto">
                    <div className="bg-bg rounded-xl shadow-xl w-full max-w-2xl border border-primary-border mb-8">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-primary-border/40">
                            <div>
                                <h2 className="font-semibold">{viewing.reference}</h2>
                                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[viewing.status]}`}>
                                    {statusLabel(viewing.status)}
                                </span>
                            </div>
                            <div className="flex items-center gap-2">
                                {canApprove && viewing.status === 'draft' && (
                                    <button
                                        onClick={() => post.mutate(viewing.id)}
                                        disabled={post.isPending}
                                        className="btn btn-primary btn-sm">
                                        <CheckSquare className="w-3.5 h-3.5" /> {t('receiptsPage.post')}
                                    </button>
                                )}
                                <button onClick={closeModal} className="text-muted-foreground hover:text-text">✕</button>
                            </div>
                        </div>
                        <div className="px-6 py-5 space-y-4">
                            <div className="grid grid-cols-2 gap-4 text-sm">
                                <div><span className="text-muted-foreground">{t('receiptsPage.formSupplier')}:</span> <span className="font-medium ms-1">{viewing.supplier?.name ?? t('common.noResults')}</span></div>
                                <div><span className="text-muted-foreground">{t('receiptsPage.colBranch')}:</span> <span className="font-medium ms-1">{viewing.branch?.name ?? t('common.noResults')}</span></div>
                                <div><span className="text-muted-foreground">{t('receiptsPage.formWarehouse')}:</span> <span className="font-medium ms-1">{viewing.warehouse ? `${viewing.warehouse.name} (${viewing.warehouse.code})` : t('common.noResults')}</span></div>
                                <div><span className="text-muted-foreground">{t('receiptsPage.colDate')}:</span> <span className="font-medium ms-1">{viewing.date}</span></div>
                                <div><span className="text-muted-foreground">{t('receiptsPage.formSupplierInvoiceNo')}:</span> <span className="font-medium ms-1">{viewing.supplier_invoice_no ?? t('common.noResults')}</span></div>
                                {viewing.notes && <div className="col-span-2"><span className="text-muted-foreground">{t('receiptsPage.formNotes')}:</span> <span className="ms-1">{viewing.notes}</span></div>}
                            </div>
                            <div className="rounded-lg border border-primary-border overflow-hidden">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="bg-muted border-b border-primary-border/40">
                                            <th className="text-start px-3 py-2 font-medium text-muted-foreground">{t('receiptsPage.product')}</th>
                                            <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t('receiptsPage.qty')}</th>
                                            <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t('receiptsPage.unitCost')}</th>
                                            <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t('receiptsPage.total')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(viewing.items ?? []).map((i: any) => (
                                            <tr key={i.id} className="border-b border-primary-border/40">
                                                <td className="px-3 py-2">{i.product?.name} <span className="text-muted-foreground text-xs">({i.product?.sku})</span></td>
                                                <td className="px-3 py-2 text-end">{i.qty} {i.product?.unit}</td>
                                                <td className="px-3 py-2 text-end font-mono">{Number(i.unit_cost).toFixed(2)}</td>
                                                <td className="px-3 py-2 text-end font-mono">{Number(i.total).toFixed(2)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr className="bg-muted">
                                            <td colSpan={3} className="px-3 py-2 text-end font-medium">{t('receiptsPage.total')}</td>
                                            <td className="px-3 py-2 text-end font-mono font-semibold">{Number(viewing.total).toFixed(2)}</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
