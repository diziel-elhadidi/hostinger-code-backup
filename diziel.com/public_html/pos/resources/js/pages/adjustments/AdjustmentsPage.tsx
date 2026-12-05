import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Eye, Trash2, CheckSquare, XCircle, ThumbsUp, SlidersHorizontal } from 'lucide-react';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from 'react-i18next';

type AdjType = 'adjustment_in' | 'adjustment_out' | 'stock_count' | 'damaged';
type Status = 'draft' | 'approved' | 'posted' | 'cancelled';

interface AdjItem {
    id?: string;
    product_id: string;
    product?: { id: string; name: string; sku: string; unit: string };
    qty: string;
    quantity_before?: number;
    quantity_after?: number;
    note: string;
}

interface Adjustment {
    id: string;
    reference: string;
    adjustment_type: AdjType;
    status: Status;
    date: string;
    notes: string | null;
    approved_at: string | null;
    posted_at: string | null;
    branch: { id: string; name: string } | null;
    warehouse?: { id: string; name: string; code: string } | null;
    user: { id: string; name: string } | null;
    approved_by: { id: string; name: string } | null;
    items?: AdjItem[];
    created_at: string;
}

const STATUS_STYLE: Record<string, string> = {
    draft:     'bg-muted text-text border border-primary-border',
    approved:  'bg-primary-bg text-primary border border-primary-border',
    posted:    'bg-primary-bg text-primary border border-primary-border',
    cancelled: 'bg-muted text-destructive border border-destructive',
};

const EMPTY_ITEM = (): AdjItem => ({ product_id: '', qty: '1', note: '' });

export default function AdjustmentsPage() {
    const { t } = useTranslation();
    const can = useAuthStore((s) => s.can);
    const qc = useQueryClient();
    const canCreate  = can('adjustments.create');
    const canApprove = can('adjustments.approve');

    const [statusFilter, setStatus] = useState('');
    const [typeFilter, setType] = useState('');
    const [page, setPage]       = useState(1);
    const [modal, setModal]     = useState<'create' | 'view' | null>(null);
    const [viewing, setViewing] = useState<Adjustment | null>(null);
    const [errors, setErrors]   = useState<Record<string, any>>({});

    const [form, setForm] = useState({
        branch_id:       '',
        warehouse_id:    '',
        reference:       '',
        adjustment_type: 'adjustment_in' as AdjType,
        date:            new Date().toISOString().slice(0, 10),
        notes:           '',
    });
    const [items, setItems] = useState<AdjItem[]>([EMPTY_ITEM()]);
    const typeLabel = (type: AdjType) => t(`adjustmentsPage.type.${type}`);
    const statusLabel = (status: Status) => t(`adjustmentsPage.status.${status}`);

    const { data: branches } = useQuery({
        queryKey: ['branches-lookup'],
        queryFn: () => api.get('/branches').then(r => r.data.data),
        staleTime: 10 * 60_000,
    });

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

    const { data: products } = useQuery({
        queryKey: ['products-lookup'],
        queryFn: () => api.get('/products', { params: { per_page: 500 } }).then(r => r.data.data),
        staleTime: 10 * 60_000,
    });

    const { data, isLoading } = useQuery({
        queryKey: ['adjustments', page, statusFilter, typeFilter],
        queryFn: () =>
            api.get('/adjustments', {
                params: { page, status: statusFilter || undefined, adjustment_type: typeFilter || undefined, per_page: 20 },
            }).then(r => r.data),
        staleTime: 30_000,
        placeholderData: (prev) => prev,
    });

    const create = useMutation({
        mutationFn: () =>
            api.post('/adjustments', {
                ...form,
                items: items.map(i => ({
                    product_id: i.product_id,
                    qty: parseFloat(i.qty) || 0,
                    note: i.note || null,
                })),
            }),
        onSuccess: () => { qc.invalidateQueries({ queryKey: ['adjustments'] }); closeModal(); },
        onError: (e: any) => setErrors(e.response?.data?.errors ?? {}),
    });

    const approve = useMutation({
        mutationFn: (id: string) => api.post(`/adjustments/${id}/approve`),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['adjustments'] }),
        onError: (e: any) => alert(e.response?.data?.message ?? t('adjustmentsPage.failed')),
    });

    const post = useMutation({
        mutationFn: (id: string) => api.post(`/adjustments/${id}/post`),
        onSuccess: () => { qc.invalidateQueries({ queryKey: ['adjustments'] }); closeModal(); },
        onError: (e: any) => alert(e.response?.data?.message ?? t('adjustmentsPage.failed')),
    });

    const cancel = useMutation({
        mutationFn: (id: string) => api.post(`/adjustments/${id}/cancel`),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['adjustments'] }),
    });

    const remove = useMutation({
        mutationFn: (id: string) => api.delete(`/adjustments/${id}`),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['adjustments'] }),
    });

    const openView = async (a: Adjustment) => {
        const res = await api.get(`/adjustments/${a.id}`);
        setViewing(res.data.data);
        setModal('view');
    };

    const openCreate = () => {
        setForm({ branch_id: '', warehouse_id: '', reference: '', adjustment_type: 'adjustment_in', date: new Date().toISOString().slice(0, 10), notes: '' });
        setItems([EMPTY_ITEM()]);
        setErrors({});
        setModal('create');
    };

    const closeModal = () => { setModal(null); setViewing(null); };

    const addItem = () => setItems(it => [...it, EMPTY_ITEM()]);
    const removeItem = (idx: number) => setItems(it => it.filter((_, i) => i !== idx));
    const setItemField = (idx: number, field: keyof AdjItem, val: string) =>
        setItems(it => it.map((item, i) => i === idx ? { ...item, [field]: val } : item));

    const handleCreate = () => {
        if (!form.warehouse_id) {
            setErrors(prev => ({ ...prev, warehouse_id: [t('adjustmentsPage.warehouseRequired')] }));
            return;
        }

        create.mutate();
    };

    const adjustments: Adjustment[] = data?.data ?? [];
    const meta = data?.meta;

    return (
        <div className="flex flex-col gap-6 p-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-semibold text-text">{t('adjustmentsPage.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('adjustmentsPage.subtitle')}</p>
                </div>
                {canCreate && (
                    <button onClick={openCreate}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary-hover transition-colors">
                        <Plus className="w-4 h-4" /> {t('adjustmentsPage.newAdjustment')}
                    </button>
                )}
            </div>

            {/* Filters */}
            <div className="flex gap-3 flex-wrap">
                <select value={statusFilter} onChange={e => { setStatus(e.target.value); setPage(1); }}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                    <option value="">{t('adjustmentsPage.allStatuses')}</option>
                    <option value="draft">{statusLabel('draft')}</option>
                    <option value="approved">{statusLabel('approved')}</option>
                    <option value="posted">{statusLabel('posted')}</option>
                    <option value="cancelled">{statusLabel('cancelled')}</option>
                </select>
                <select value={typeFilter} onChange={e => { setType(e.target.value); setPage(1); }}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                    <option value="">{t('adjustmentsPage.allTypes')}</option>
                    <option value="adjustment_in">{typeLabel('adjustment_in')}</option>
                    <option value="adjustment_out">{typeLabel('adjustment_out')}</option>
                    <option value="stock_count">{typeLabel('stock_count')}</option>
                    <option value="damaged">{typeLabel('damaged')}</option>
                </select>
            </div>

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('adjustmentsPage.colReference')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('adjustmentsPage.colType')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('adjustmentsPage.colBranch')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('adjustmentsPage.colDate')}</th>
                            <th className="text-center px-4 py-3 font-medium text-muted-foreground">{t('adjustmentsPage.colStatus')}</th>
                            <th className="w-32 px-4 py-3" />
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr><td colSpan={6} className="text-center py-12 text-muted-foreground">{t('adjustmentsPage.loading')}</td></tr>
                        ) : adjustments.length === 0 ? (
                            <tr><td colSpan={6} className="py-16 text-center">
                                <SlidersHorizontal className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                                <p className="text-muted-foreground text-sm">{t('adjustmentsPage.noRows')}</p>
                            </td></tr>
                        ) : adjustments.map(a => (
                            <tr key={a.id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                                <td className="px-4 py-3 font-mono font-medium">{a.reference}</td>
                                <td className="px-4 py-3">
                                    <span className="text-xs font-medium bg-muted px-2 py-0.5 rounded-full">
                                        {typeLabel(a.adjustment_type)}
                                    </span>
                                </td>
                                <td className="px-4 py-3 text-muted-foreground">{a.branch?.name ?? '—'}</td>
                                <td className="px-4 py-3 text-muted-foreground">{a.date}</td>
                                <td className="px-4 py-3 text-center">
                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[a.status]}`}>
                                        {statusLabel(a.status)}
                                    </span>
                                </td>
                                <td className="px-4 py-3">
                                    <div className="flex items-center justify-end gap-1">
                                        <button onClick={() => openView(a)}
                                            className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-text">
                                            <Eye className="w-3.5 h-3.5" />
                                        </button>
                                        {canApprove && a.status === 'draft' && (
                                            <button onClick={() => approve.mutate(a.id)} title={t('adjustmentsPage.approve')}
                                                className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-text">
                                                <ThumbsUp className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                        {canApprove && (a.status === 'draft' || a.status === 'approved') && (
                                            <button onClick={() => post.mutate(a.id)} title={t('adjustmentsPage.post')}
                                                className="p-1.5 rounded-md hover:bg-primary-bg text-muted-foreground hover:text-primary">
                                                <CheckSquare className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                        {canCreate && (a.status === 'draft' || a.status === 'approved') && (
                                            <>
                                                <button onClick={() => cancel.mutate(a.id)}
                                                    className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-text">
                                                    <XCircle className="w-3.5 h-3.5" />
                                                </button>
                                                <button onClick={() => { if (confirm(t('adjustmentsPage.deleteConfirm'))) remove.mutate(a.id); }}
                                                    className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-destructive">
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
                    <span>{t('adjustmentsPage.showingOf', { count: adjustments.length, total: meta.total })}</span>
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
                            <h2 className="font-semibold">{t('adjustmentsPage.modalCreateTitle')}</h2>
                            <button onClick={closeModal} className="text-muted-foreground hover:text-text">✕</button>
                        </div>
                        <div className="px-6 py-5 space-y-5">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium mb-1">{t('adjustmentsPage.formBranch')}</label>
                                    <select value={form.branch_id}
                                        onChange={e => setForm(f => ({ ...f, branch_id: e.target.value, warehouse_id: '' }))}
                                        className="w-full">
                                        <option value="">{t('adjustmentsPage.selectBranch')}</option>
                                        {(branches ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
                                    </select>
                                    {errors['branch_id'] && <p className="text-xs text-destructive mt-1">{errors['branch_id'][0]}</p>}
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1">{t('adjustmentsPage.formType')}</label>
                                    <select value={form.adjustment_type} onChange={e => setForm(f => ({ ...f, adjustment_type: e.target.value as AdjType }))}
                                        className="w-full">
                                        <option value="adjustment_in">{typeLabel('adjustment_in')}</option>
                                        <option value="adjustment_out">{typeLabel('adjustment_out')}</option>
                                        <option value="stock_count">{typeLabel('stock_count')}</option>
                                        <option value="damaged">{typeLabel('damaged')}</option>
                                    </select>
                                </div>
                                <div className="col-span-2">
                                    <label className="block text-sm font-medium mb-1">{t('adjustmentsPage.formWarehouse')}</label>
                                    <select value={form.warehouse_id}
                                        onChange={e => setForm(f => ({ ...f, warehouse_id: e.target.value }))}
                                        disabled={!form.branch_id}
                                        className="w-full">
                                        <option value="">{form.branch_id ? t('adjustmentsPage.selectWarehouse') : t('adjustmentsPage.selectBranchFirst')}</option>
                                        {(warehousesData ?? []).map((w: any) => (
                                            <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
                                        ))}
                                    </select>
                                    {errors['warehouse_id'] && <p className="text-xs text-destructive mt-1">{errors['warehouse_id'][0]}</p>}
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1">{t('adjustmentsPage.formReference')}</label>
                                    <input type="text" value={form.reference}
                                        onChange={e => setForm(f => ({ ...f, reference: e.target.value }))}
                                        className="w-full" />
                                    {errors['reference'] && <p className="text-xs text-destructive mt-1">{errors['reference'][0]}</p>}
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1">{t('adjustmentsPage.formDate')}</label>
                                    <input type="date" value={form.date}
                                        onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                                        className="w-full" />
                                </div>
                                <div className="col-span-2">
                                    <label className="block text-sm font-medium mb-1">{t('adjustmentsPage.formNotes')}</label>
                                    <input type="text" value={form.notes}
                                        onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                                        className="w-full" />
                                </div>
                            </div>

                            {form.adjustment_type === 'stock_count' && (
                                <p className="text-xs text-primary bg-primary-bg border border-primary-border px-3 py-2 rounded-lg">
                                    {t('adjustmentsPage.stockCountHint')}
                                </p>
                            )}

                            {/* Items */}
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <h3 className="font-medium text-sm">Items</h3>
                                    <button onClick={addItem}
                                        className="flex items-center gap-1 text-xs text-primary hover:underline font-medium">
                                        <Plus className="w-3.5 h-3.5" /> {t('adjustmentsPage.addLine')}
                                    </button>
                                </div>
                                {errors['items'] && <p className="text-xs text-destructive mb-2">{Array.isArray(errors['items']) ? errors['items'][0] : errors['items']}</p>}
                                <div className="rounded-lg border border-primary-border overflow-hidden">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="bg-muted border-b border-primary-border/40">
                                                <th className="text-start px-3 py-2 font-medium text-muted-foreground">{t('adjustmentsPage.product')}</th>
                                                <th className="text-end px-3 py-2 font-medium text-muted-foreground w-24">
                                                    {form.adjustment_type === 'stock_count' ? t('adjustmentsPage.countedQty') : t('adjustmentsPage.qty')}
                                                </th>
                                                <th className="text-start px-3 py-2 font-medium text-muted-foreground">{t('adjustmentsPage.note')}</th>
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
                                                            <option value="">{t('adjustmentsPage.selectProduct')}</option>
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
                                                        <input type="text" value={item.note}
                                                            onChange={e => setItemField(idx, 'note', e.target.value)}
                                                            placeholder={t('adjustmentsPage.optional')}
                                                            className="w-full h-8 px-2 text-xs" />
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
                                {create.isPending ? t('common.saving') : t('adjustmentsPage.saveDraft')}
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
                                <div className="flex items-center gap-2 mt-1">
                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[viewing.status]}`}>
                                        {statusLabel(viewing.status)}
                                    </span>
                                    <span className="text-xs font-medium bg-muted px-2 py-0.5 rounded-full">
                                        {typeLabel(viewing.adjustment_type)}
                                    </span>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                {canApprove && viewing.status === 'draft' && (
                                    <button onClick={() => { approve.mutate(viewing.id); closeModal(); }}
                                        disabled={approve.isPending}
                                        className="btn btn-primary btn-sm">
                                        <ThumbsUp className="w-3.5 h-3.5" /> {t('adjustmentsPage.approve')}
                                    </button>
                                )}
                                {canApprove && (viewing.status === 'draft' || viewing.status === 'approved') && (
                                    <button onClick={() => post.mutate(viewing.id)}
                                        disabled={post.isPending}
                                        className="btn btn-primary btn-sm">
                                        <CheckSquare className="w-3.5 h-3.5" /> {t('adjustmentsPage.post')}
                                    </button>
                                )}
                                <button onClick={closeModal} className="text-muted-foreground hover:text-text">✕</button>
                            </div>
                        </div>
                        <div className="px-6 py-5 space-y-4">
                            <div className="grid grid-cols-2 gap-4 text-sm">
                                <div><span className="text-muted-foreground">{t('adjustmentsPage.branch')}:</span> <span className="font-medium ms-1">{viewing.branch?.name ?? '—'}</span></div>
                                <div><span className="text-muted-foreground">{t('adjustmentsPage.warehouse')}:</span> <span className="font-medium ms-1">{viewing.warehouse ? `${viewing.warehouse.name} (${viewing.warehouse.code})` : '—'}</span></div>
                                <div><span className="text-muted-foreground">{t('adjustmentsPage.date')}:</span> <span className="font-medium ms-1">{viewing.date}</span></div>
                                <div><span className="text-muted-foreground">{t('adjustmentsPage.createdBy')}:</span> <span className="font-medium ms-1">{viewing.user?.name ?? '—'}</span></div>
                                {viewing.approved_by && <div><span className="text-muted-foreground">{t('adjustmentsPage.approvedBy')}:</span> <span className="font-medium ms-1">{viewing.approved_by.name}</span></div>}
                                {viewing.notes && <div className="col-span-2"><span className="text-muted-foreground">{t('adjustmentsPage.notes')}:</span> <span className="ms-1">{viewing.notes}</span></div>}
                            </div>
                            <div className="rounded-lg border border-primary-border overflow-hidden">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="bg-muted border-b border-primary-border/40">
                                            <th className="text-start px-3 py-2 font-medium text-muted-foreground">{t('adjustmentsPage.product')}</th>
                                            <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t('adjustmentsPage.qty')}</th>
                                            {viewing.status === 'posted' && <>
                                                <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t('adjustmentsPage.before')}</th>
                                                <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t('adjustmentsPage.after')}</th>
                                            </>}
                                            <th className="text-start px-3 py-2 font-medium text-muted-foreground">{t('adjustmentsPage.note')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(viewing.items ?? []).map((i: any) => (
                                            <tr key={i.id} className="border-b border-primary-border/40">
                                                <td className="px-3 py-2">{i.product?.name} <span className="text-muted-foreground text-xs">({i.product?.sku})</span></td>
                                                <td className="px-3 py-2 text-end">{i.qty} {i.product?.unit}</td>
                                                {viewing.status === 'posted' && <>
                                                    <td className="px-3 py-2 text-end font-mono text-muted-foreground">{Number(i.quantity_before).toFixed(2)}</td>
                                                    <td className="px-3 py-2 text-end font-mono font-medium">{Number(i.quantity_after).toFixed(2)}</td>
                                                </>}
                                                <td className="px-3 py-2 text-muted-foreground text-xs">{i.note ?? '—'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
