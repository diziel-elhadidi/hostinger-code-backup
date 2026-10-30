import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import api from '@/services/api';
import TransferForm from './components/TransferForm';
import type { BranchLookup, TransferItem, WarehouseLookup } from './components/transferTypes';
import { useTranslation } from 'react-i18next';

const EMPTY_ITEM: TransferItem = { product_id: '', qty: '1', unit_cost: '0' };

export default function TransferCreatePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [errors, setErrors] = useState<Record<string, any>>({});
  const [form, setForm] = useState({
    reference: '',
    notes: '',
    from_branch_id: '',
    from_warehouse_id: '',
    to_branch_id: '',
    to_warehouse_id: '',
  });
  const [items, setItems] = useState<TransferItem[]>([{ ...EMPTY_ITEM }]);
  const [itemErrors, setItemErrors] = useState<Record<number, string>>({});

  const { data: branchesData } = useQuery({
    queryKey: ['branches-transfer'],
    queryFn: () => api.get('/branches').then((r) => r.data.data),
    staleTime: 10 * 60_000,
  });
  const branches: BranchLookup[] = branchesData ?? [];

  /** فرع واحد فقط: اختيار المصدر والوجهة تلقائياً (النقل يكون بين مستودعين مختلفين). */
  useEffect(() => {
    if (!branchesData || branchesData.length !== 1) return;
    const onlyId = branchesData[0].id;
    setForm((f) => {
      if (f.from_branch_id && f.to_branch_id) return f;
      return {
        ...f,
        from_branch_id: f.from_branch_id || onlyId,
        to_branch_id: f.to_branch_id || onlyId,
      };
    });
  }, [branchesData]);

  const { data: fromWarehousesData } = useQuery({
    queryKey: ['transfer-from-warehouses', form.from_branch_id],
    queryFn: () => api.get('/warehouses', { params: { branch_id: form.from_branch_id, per_page: 200 } }).then((r) => r.data.data),
    enabled: !!form.from_branch_id,
    staleTime: 10 * 60_000,
  });
  const { data: toWarehousesData } = useQuery({
    queryKey: ['transfer-to-warehouses', form.to_branch_id],
    queryFn: () => api.get('/warehouses', { params: { branch_id: form.to_branch_id, per_page: 200 } }).then((r) => r.data.data),
    enabled: !!form.to_branch_id,
    staleTime: 10 * 60_000,
  });

  const fromWarehouses: WarehouseLookup[] = fromWarehousesData ?? [];
  const toWarehouses: WarehouseLookup[] = toWarehousesData ?? [];

  useEffect(() => {
    if (!form.from_branch_id || form.from_warehouse_id || !fromWarehouses.length) return;
    const d = fromWarehouses.find((w) => w.is_default) ?? fromWarehouses[0];
    if (d) setForm((f) => ({ ...f, from_warehouse_id: d.id }));
  }, [form.from_branch_id, form.from_warehouse_id, fromWarehouses]);

  useEffect(() => {
    if (!form.to_branch_id || form.to_warehouse_id || !toWarehouses.length) return;
    const d = toWarehouses.find((w) => w.is_default && w.id !== form.from_warehouse_id) ?? toWarehouses.find((w) => w.id !== form.from_warehouse_id) ?? toWarehouses[0];
    if (d) setForm((f) => ({ ...f, to_warehouse_id: d.id }));
  }, [form.to_branch_id, form.to_warehouse_id, toWarehouses, form.from_warehouse_id]);

  const { data: productsData } = useQuery({
    queryKey: ['products-lookup'],
    queryFn: () => api.get('/products', { params: { per_page: 500 } }).then((r) => r.data.data),
    staleTime: 10 * 60_000,
  });

  const { data: stockData } = useQuery({
    queryKey: ['transfer-source-stock', form.from_warehouse_id],
    queryFn: () => api.get('/inventory/warehouses', { params: { warehouse_id: form.from_warehouse_id, per_page: 500 } }).then((r) => r.data.data),
    enabled: !!form.from_warehouse_id,
    staleTime: 20_000,
  });

  const stockByProduct = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of stockData ?? []) {
      if (row.product?.id) map[row.product.id] = Number(row.available_qty ?? row.on_hand_qty ?? 0);
    }
    return map;
  }, [stockData]);

  const create = useMutation({
    mutationFn: () => api.post('/transfers', {
      ...form,
      items: items.map((i) => ({
        product_id: i.product_id,
        qty: parseFloat(i.qty) || 0,
        unit_cost: parseFloat(i.unit_cost) || 0,
      })),
    }),
    onSuccess: (res) => navigate(`/transfers/${res.data.data.id}`),
    onError: (e: any) => setErrors(e.response?.data?.errors ?? {}),
  });

  const handleSubmit = () => {
    const nextItemErrors: Record<number, string> = {};
    items.forEach((item, idx) => {
      if (!item.product_id) return;
      const available = stockByProduct[item.product_id] ?? 0;
      const qty = parseFloat(item.qty) || 0;
      if (qty > available) {
        nextItemErrors[idx] = t('transfersPage.create.qtyExceedsAvailable', { available: available.toFixed(2) });
      }
    });

    if (form.from_warehouse_id && form.to_warehouse_id && form.from_warehouse_id === form.to_warehouse_id) {
      setErrors((prev) => ({ ...prev, to_warehouse_id: [t('transfersPage.create.destinationMustDiffer')] }));
      return;
    }

    if (Object.keys(nextItemErrors).length > 0) {
      setItemErrors(nextItemErrors);
      setErrors((prev) => ({ ...prev, items: [t('transfersPage.create.itemsExceedAvailable')] }));
      return;
    }

    setItemErrors({});
    create.mutate();
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-xl font-semibold text-text">{t('transfersPage.create.title')}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">{t('transfersPage.create.subtitle')}</p>
      </div>

      <div className="rounded-xl border border-primary-border bg-bg p-5">
        <TransferForm
          form={form}
          items={items}
          branches={branches}
          fromWarehouses={fromWarehouses}
          toWarehouses={toWarehouses}
          products={productsData ?? []}
          stockByProduct={stockByProduct}
          errors={errors}
          itemErrors={itemErrors}
          t={t}
          onFormChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
          onItemChange={(idx, field, value) => {
            setItems((prev) => prev.map((it, i) => i === idx ? { ...it, [field]: value } : it));
            setItemErrors((prev) => {
              if (!(idx in prev)) return prev;
              const next = { ...prev };
              delete next[idx];
              return next;
            });
          }}
          onAddItem={() => setItems((prev) => [...prev, { ...EMPTY_ITEM }])}
          onRemoveItem={(idx) => setItems((prev) => prev.filter((_, i) => i !== idx))}
        />
      </div>

      <div className="flex items-center justify-end gap-3">
        <Link to="/transfers" className="btn btn-ghost">{t('common.cancel')}</Link>
        <button onClick={handleSubmit} disabled={create.isPending} className="btn btn-primary">
          {create.isPending ? t('common.saving') : t('transfersPage.create.saveDraft')}
        </button>
      </div>
    </div>
  );
}
