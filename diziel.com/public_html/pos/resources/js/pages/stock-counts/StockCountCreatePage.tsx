import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import api from '@/services/api';
import { useTranslation } from 'react-i18next';

interface Branch { id: string; name: string }
interface Warehouse { id: string; name: string; code: string }
interface Product { id: string; name: string; sku: string; unit: string }

interface DraftItem {
  product_id: string;
  product_name: string;
  sku: string;
  unit: string;
  system_qty: number;
  counted_qty: string;
}

export default function StockCountCreatePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [form, setForm] = useState({ reference: '', notes: '', branch_id: '', warehouse_id: '' });
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  const { data: branchesRes } = useQuery({
    queryKey: ['stock-count-branches'],
    queryFn: () => api.get('/branches').then((r) => r.data.data),
    staleTime: 10 * 60_000,
  });
  const branches: Branch[] = branchesRes ?? [];

  const { data: warehousesRes } = useQuery({
    queryKey: ['stock-count-warehouses', form.branch_id],
    queryFn: () => api.get('/warehouses', { params: { branch_id: form.branch_id, per_page: 200 } }).then((r) => r.data.data),
    enabled: !!form.branch_id,
    staleTime: 10 * 60_000,
  });
  const warehouses: Warehouse[] = warehousesRes ?? [];

  const { data: stockRows } = useQuery({
    queryKey: ['stock-count-stock', form.warehouse_id],
    queryFn: () => api.get('/inventory/warehouses', { params: { warehouse_id: form.warehouse_id, per_page: 500 } }).then((r) => r.data.data),
    enabled: !!form.warehouse_id,
    staleTime: 20_000,
  });

  const items: DraftItem[] = useMemo(() => {
    return (stockRows ?? []).map((row: any) => {
      const p: Product | undefined = row.product;
      return {
        product_id: p?.id ?? '',
        product_name: p?.name ?? t('common.noResults'),
        sku: p?.sku ?? '',
        unit: p?.unit ?? '',
        system_qty: Number(row.on_hand_qty ?? 0),
        counted_qty: Number(row.on_hand_qty ?? 0).toFixed(2),
      };
    }).filter((x: DraftItem) => !!x.product_id);
  }, [stockRows]);

  const [manualCounts, setManualCounts] = useState<Record<string, string>>({});
  const rows = items.map((it) => ({ ...it, counted_qty: manualCounts[it.product_id] ?? it.counted_qty }));

  const create = useMutation({
    mutationFn: () => api.post('/stock-counts', {
      ...form,
      items: rows.map((r) => ({ product_id: r.product_id, counted_qty: parseFloat(r.counted_qty) || 0 })),
    }),
    onSuccess: (res) => navigate(`/stock-counts/${res.data.data.id}`),
    onError: (e: any) => setErrors(e.response?.data?.errors ?? {}),
  });

  const onSave = () => {
    if (!form.warehouse_id) {
      setErrors((prev) => ({ ...prev, warehouse_id: [t('stockCountsPage.create.warehouseRequired')] }));
      return;
    }
    if (!rows.length) {
      setErrors((prev) => ({ ...prev, items: [t('stockCountsPage.create.noRowsForWarehouse')] }));
      return;
    }
    create.mutate();
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-xl font-semibold text-text">{t('stockCountsPage.create.title')}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">{t('stockCountsPage.create.subtitle')}</p>
      </div>

      <div className="rounded-xl border border-primary-border bg-bg p-5 flex flex-col gap-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input value={form.reference} onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} placeholder={t('stockCountsPage.create.referencePlaceholder')} className="px-3 py-2 rounded-lg border border-input bg-bg text-sm" />
          <select value={form.branch_id} onChange={(e) => setForm((f) => ({ ...f, branch_id: e.target.value, warehouse_id: '' }))} className="px-3 py-2 rounded-lg border border-input bg-bg text-sm">
            <option value="">{t('stockCountsPage.create.selectBranch')}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select value={form.warehouse_id} onChange={(e) => setForm((f) => ({ ...f, warehouse_id: e.target.value }))} className="px-3 py-2 rounded-lg border border-input bg-bg text-sm">
            <option value="">{t('stockCountsPage.create.selectWarehouse')}</option>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.code})</option>)}
          </select>
          <input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder={t('stockCountsPage.create.notesPlaceholder')} className="px-3 py-2 rounded-lg border border-input bg-bg text-sm" />
        </div>
        {errors.items?.[0] && <p className="text-sm text-destructive">{errors.items[0]}</p>}
        {errors.warehouse_id?.[0] && <p className="text-sm text-destructive">{errors.warehouse_id[0]}</p>}
      </div>

      <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-primary-border/40 bg-muted">
              <th className="text-start px-3 py-2 font-medium text-muted-foreground">{t('stockCountsPage.create.product')}</th>
              <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t('stockCountsPage.create.systemQty')}</th>
              <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t('stockCountsPage.create.countedQty')}</th>
              <th className="text-end px-3 py-2 font-medium text-muted-foreground">{t('stockCountsPage.create.variance')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={4} className="text-center py-10 text-muted-foreground">{t('stockCountsPage.create.selectBranchWarehouseHint')}</td></tr>
            ) : rows.map((row) => {
              const counted = parseFloat(row.counted_qty) || 0;
              const variance = counted - row.system_qty;
              return (
                <tr key={row.product_id} className="border-b border-primary-border/40">
                  <td className="px-3 py-2">{row.product_name} <span className="text-xs text-muted-foreground">({row.sku})</span></td>
                  <td className="px-3 py-2 text-end font-mono">{row.system_qty.toFixed(2)}</td>
                  <td className="px-3 py-2 text-end">
                    <input type="number" min="0" step="0.01" value={row.counted_qty} onChange={(e) => setManualCounts((prev) => ({ ...prev, [row.product_id]: e.target.value }))} className="w-28 px-2 py-1.5 rounded border border-input bg-bg text-end" />
                  </td>
                  <td className={`px-3 py-2 text-end font-mono ${variance > 0 ? 'text-primary' : variance < 0 ? 'text-destructive' : ''}`}>
                    {variance > 0 ? '+' : ''}{variance.toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-end gap-3">
        <Link to="/stock-counts" className="btn btn-ghost">{t('common.cancel')}</Link>
        <button onClick={onSave} disabled={create.isPending} className="btn btn-primary">
          {create.isPending ? t('common.saving') : t('stockCountsPage.create.saveDraft')}
        </button>
      </div>
    </div>
  );
}
