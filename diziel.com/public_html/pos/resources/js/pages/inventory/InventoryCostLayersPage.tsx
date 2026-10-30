import { useMemo, useState } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { Fragment } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import api from '@/services/api';

type SortKey = 'product' | 'warehouse' | 'original_qty' | 'remaining_qty' | 'unit_cost' | 'total_value' | 'created_at' | 'age_days';
type SortDir = 'asc' | 'desc';

type LayerRow = {
  id: string;
  product: { id: string; name: string; sku?: string } | null;
  warehouse: { id: string; name: string; code?: string } | null;
  branch: { id: string; name: string } | null;
  original_qty: number;
  remaining_qty: number;
  unit_cost: number;
  total_value: number;
  created_at: string | null;
  age_days: number;
  reference_type: string | null;
  reference_id: string | null;
  status: 'full' | 'partial' | 'exhausted';
};

function statusBadge(status: LayerRow['status']) {
  if (status === 'full') return 'bg-primary-bg text-primary border border-primary-border';
  if (status === 'partial') return 'bg-muted text-primary border border-primary-border';
  return 'bg-muted text-destructive border border-destructive';
}

function toReferenceLink(row: LayerRow): string | null {
  const type = (row.reference_type ?? '').toLowerCase();
  if (!row.reference_id) return null;
  if (type.includes('goodsreceipt') || type.includes('receipt')) return `/receipts?search=${row.reference_id}`;
  if (type.includes('stocktransfer') || type.includes('transfer')) return `/transfers/${row.reference_id}`;
  if (type.includes('stockcount') || type.includes('count')) return `/stock-counts/${row.reference_id}`;
  return null;
}

function ConsumptionRows({ layerId }: { layerId: string }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({
    queryKey: ['inventory-cost-layer-consumptions', layerId],
    queryFn: () => api.get(`/inventory/cost-layers/${layerId}/consumptions`).then((r) => r.data),
  });

  const rows = data?.data ?? [];
  if (isLoading) return <div className="text-xs text-muted-foreground py-2">{t('inventoryCostLayersPage.loadingConsumptions')}</div>;
  if (!rows.length) return <div className="text-xs text-muted-foreground py-2">{t('inventoryCostLayersPage.noConsumptions')}</div>;

  return (
    <div className="rounded-md border border-primary-border overflow-hidden mt-2">
      <table className="w-full text-xs">
        <thead className="bg-muted">
          <tr>
            <th className="px-2 py-1 text-start">{t('inventoryCostLayersPage.colDate')}</th>
            <th className="px-2 py-1 text-start">{t('inventoryCostLayersPage.colConsumedQty')}</th>
            <th className="px-2 py-1 text-start">{t('inventoryCostLayersPage.colUnitCost')}</th>
            <th className="px-2 py-1 text-start">{t('inventoryCostLayersPage.colTotalCost')}</th>
            <th className="px-2 py-1 text-start">{t('inventoryCostLayersPage.colReference')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row: any) => (
            <tr key={row.id} className="border-t border-primary-border/40">
              <td className="px-2 py-1">{row.created_at ?? '-'}</td>
              <td className="px-2 py-1">{Number(row.consumed_qty ?? 0).toFixed(4)}</td>
              <td className="px-2 py-1">{Number(row.unit_cost ?? 0).toFixed(4)}</td>
              <td className="px-2 py-1">{Number(row.total_cost ?? 0).toFixed(4)}</td>
              <td className="px-2 py-1">{row.reference_type ?? '-'} {row.reference_id ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function InventoryCostLayersPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [branchId, setBranchId] = useState(searchParams.get('branch') ?? '');
  const [warehouseId, setWarehouseId] = useState(searchParams.get('warehouse') ?? '');
  const [productId, setProductId] = useState(searchParams.get('product') ?? '');
  const [dateFrom, setDateFrom] = useState(searchParams.get('date_from') ?? '');
  const [dateTo, setDateTo] = useState(searchParams.get('date_to') ?? '');
  const [search, setSearch] = useState(searchParams.get('search') ?? '');
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(Number(searchParams.get('page') ?? '1') || 1);
  const [sortKey, setSortKey] = useState<SortKey>('created_at');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [expanded, setExpanded] = useState<string | null>(null);

  const { data: branches } = useQuery({
    queryKey: ['cost-layers-branches'],
    queryFn: () => api.get('/branches').then((r) => r.data.data ?? []),
    staleTime: 10 * 60_000,
  });
  const { data: warehouses } = useQuery({
    queryKey: ['cost-layers-warehouses', branchId],
    queryFn: () => api.get('/warehouses', { params: { branch_id: branchId || undefined, per_page: 200 } }).then((r) => r.data.data ?? []),
    staleTime: 10 * 60_000,
  });
  const { data: products } = useQuery({
    queryKey: ['products-lookup'],
    queryFn: () => api.get('/products', { params: { per_page: 500 } }).then((r) => r.data.data ?? []),
    staleTime: 10 * 60_000,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['inventory-cost-layers', page, branchId, warehouseId, productId, dateFrom, dateTo, debouncedSearch],
    queryFn: () => api.get('/inventory/cost-layers', {
      params: {
        page,
        per_page: 20,
        branch_id: branchId || undefined,
        warehouse_id: warehouseId || undefined,
        product_id: productId || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        search: debouncedSearch || undefined,
      },
    }).then((r) => r.data),
    placeholderData: (prev) => prev,
  });

  const rows: LayerRow[] = data?.data ?? [];
  const meta = data?.meta;

  const sortedRows = useMemo(() => {
    const arr = [...rows];
    arr.sort((a, b) => {
      const av: any = sortKey === 'product' ? (a.product?.name ?? '') :
        sortKey === 'warehouse' ? (a.warehouse?.name ?? '') :
        (a as any)[sortKey];
      const bv: any = sortKey === 'product' ? (b.product?.name ?? '') :
        sortKey === 'warehouse' ? (b.warehouse?.name ?? '') :
        (b as any)[sortKey];
      const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [rows, sortKey, sortDir]);

  const applyFilters = () => {
    const params = new URLSearchParams();
    if (branchId) params.set('branch', branchId);
    if (warehouseId) params.set('warehouse', warehouseId);
    if (productId) params.set('product', productId);
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    if (search) params.set('search', search);
    if (page > 1) params.set('page', String(page));
    setSearchParams(params, { replace: true });
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-xl font-semibold text-text">{t('inventoryCostLayersPage.title')}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">{t('inventoryCostLayersPage.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-7 gap-2">
        <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setPage(1); }} className="rounded-md border border-primary-border px-2 py-2 text-sm">
          <option value="">{t('inventoryCostLayersPage.allBranches')}</option>
          {(branches ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setPage(1); }} className="rounded-md border border-primary-border px-2 py-2 text-sm">
          <option value="">{t('inventoryCostLayersPage.allWarehouses')}</option>
          {(warehouses ?? []).map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <select value={productId} onChange={(e) => { setProductId(e.target.value); setPage(1); }} className="rounded-md border border-primary-border px-2 py-2 text-sm">
          <option value="">{t('inventoryCostLayersPage.allProducts')}</option>
          {(products ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="rounded-md border border-primary-border px-2 py-2 text-sm" />
        <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="rounded-md border border-primary-border px-2 py-2 text-sm" />
        <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('inventoryCostLayersPage.searchPlaceholder')} className="rounded-md border border-primary-border px-2 py-2 text-sm" />
        <button onClick={applyFilters} className="rounded-md border border-primary-border px-3 py-2 text-sm hover:bg-muted">{t('common.apply')}</button>
      </div>

      <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                {[
                  ['product', t('inventoryCostLayersPage.colProduct')],
                  ['warehouse', t('inventoryCostLayersPage.colWarehouse')],
                  ['original_qty', t('inventoryCostLayersPage.colOriginalQty')],
                  ['remaining_qty', t('inventoryCostLayersPage.colRemainingQty')],
                  ['unit_cost', t('inventoryCostLayersPage.colUnitCost')],
                  ['total_value', t('inventoryCostLayersPage.colTotalValue')],
                  ['created_at', t('inventoryCostLayersPage.colCreatedAt')],
                  ['age_days', t('inventoryCostLayersPage.colAgeDays')],
                ].map(([key, label]) => (
                  <th key={key} onClick={() => {
                    const k = key as SortKey;
                    if (sortKey === k) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
                    else { setSortKey(k); setSortDir('asc'); }
                  }} className="px-4 py-3 text-start font-medium text-muted-foreground cursor-pointer">{label}</th>
                ))}
                <th className="px-4 py-3 text-start font-medium text-muted-foreground">{t('inventoryCostLayersPage.colStatus')}</th>
                <th className="px-4 py-3 text-start font-medium text-muted-foreground">{t('inventoryCostLayersPage.colReference')}</th>
                <th className="px-4 py-3 text-start font-medium text-muted-foreground">{t('inventoryCostLayersPage.colConsumption')}</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">{t('inventoryCostLayersPage.loadingLayers')}</td></tr>
              ) : sortedRows.length === 0 ? (
                <tr><td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">{t('inventoryCostLayersPage.noLayers')}</td></tr>
              ) : sortedRows.map((row) => {
                const isLow = row.remaining_qty <= 0.0001 || (row.original_qty > 0 && row.remaining_qty / row.original_qty < 0.1);
                const refLink = toReferenceLink(row);
                return (
                  <Fragment key={row.id}>
                    <tr key={row.id} className={`border-t border-primary-border/40 ${isLow ? 'bg-primary-bg' : ''}`}>
                      <td className="px-4 py-3">{row.product?.name ?? '-'}</td>
                      <td className="px-4 py-3">{row.warehouse?.name ?? '-'}</td>
                      <td className="px-4 py-3">{Number(row.original_qty).toFixed(4)}</td>
                      <td className="px-4 py-3">{Number(row.remaining_qty).toFixed(4)}</td>
                      <td className="px-4 py-3">{Number(row.unit_cost).toFixed(4)}</td>
                      <td className="px-4 py-3">{Number(row.total_value).toFixed(4)}</td>
                      <td className="px-4 py-3">{row.created_at ?? '-'}</td>
                      <td className="px-4 py-3">{row.age_days}</td>
                      <td className="px-4 py-3"><span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${statusBadge(row.status)}`}>{row.status === 'partial' ? t('inventoryCostLayersPage.statusPartial') : t(`inventoryCostLayersPage.status${row.status.charAt(0).toUpperCase()}${row.status.slice(1)}`)}</span></td>
                      <td className="px-4 py-3">
                        {refLink ? <Link to={refLink} className="text-primary hover:underline">{row.reference_type} {row.reference_id}</Link> : <span className="text-muted-foreground">{row.reference_type ?? t('inventoryCostLayersPage.openingBalance')}</span>}
                      </td>
                      <td className="px-4 py-3">
                        <button onClick={() => setExpanded(expanded === row.id ? null : row.id)} className="text-primary hover:underline">
                          {expanded === row.id ? t('inventoryCostLayersPage.hide') : t('inventoryCostLayersPage.view')}
                        </button>
                      </td>
                    </tr>
                    {expanded === row.id && (
                      <tr>
                        <td colSpan={11} className="px-4 py-2 bg-muted">
                          <ConsumptionRows layerId={row.id} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {meta && meta.last_page > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{t('inventoryCostLayersPage.showingOf', { count: sortedRows.length, total: meta.total })}</span>
          <div className="flex gap-2">
            <button disabled={page === 1} onClick={() => { setPage((p) => p - 1); }} className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40">{t('common.prev')}</button>
            <button disabled={page === meta.last_page} onClick={() => { setPage((p) => p + 1); }} className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40">{t('common.next')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
