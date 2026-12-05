import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '@/services/api';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import InventoryMovementsFilters from './components/InventoryMovementsFilters';
import InventoryMovementsTable, {
  type InventoryMovementRow,
  type MovementSortDir,
  type MovementSortKey,
} from './components/InventoryMovementsTable';
import { useTranslation } from 'react-i18next';

interface ProductOption {
  id: string;
  name: string;
  sku?: string;
}

interface WarehouseOption {
  id: string;
  name: string;
  code: string;
}

export default function InventoryMovementsPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('search') ?? '');
  const [productId, setProductId] = useState(searchParams.get('product') ?? '');
  const [warehouseId, setWarehouseId] = useState(searchParams.get('warehouse') ?? '');
  const [movementType, setMovementType] = useState(searchParams.get('movement_type') ?? '');
  const [dateFrom, setDateFrom] = useState(searchParams.get('date_from') ?? '');
  const [dateTo, setDateTo] = useState(searchParams.get('date_to') ?? '');
  const [page, setPage] = useState(Number(searchParams.get('page') ?? '1') || 1);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [sortKey, setSortKey] = useState<MovementSortKey>('date');
  const [sortDir, setSortDir] = useState<MovementSortDir>('desc');

  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (productId) params.set('product', productId);
    if (warehouseId) params.set('warehouse', warehouseId);
    if (movementType) params.set('movement_type', movementType);
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    if (page > 1) params.set('page', String(page));
    setSearchParams(params, { replace: true });
  }, [debouncedSearch, productId, warehouseId, movementType, dateFrom, dateTo, page, setSearchParams]);

  const { data: productsData } = useQuery({
    queryKey: ['products-lookup'],
    queryFn: () => api.get('/products', { params: { per_page: 500 } }).then((r) => r.data.data),
    staleTime: 10 * 60_000,
  });
  const products: ProductOption[] = productsData ?? [];

  const { data: warehousesData } = useQuery({
    queryKey: ['inventory-movements-warehouses'],
    queryFn: () => api.get('/warehouses', { params: { per_page: 200 } }).then((r) => r.data.data),
    staleTime: 10 * 60_000,
  });
  const warehouses: WarehouseOption[] = warehousesData ?? [];

  const { data, isLoading } = useQuery({
    queryKey: ['inventory-movements', page, productId, warehouseId, movementType, dateFrom, dateTo],
    queryFn: () =>
      api.get('/inventory/movements', {
        params: {
          page,
          per_page: 20,
          product_id: productId || undefined,
          warehouse_id: warehouseId || undefined,
          type: movementType || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
        },
      }).then((r) => r.data),
    staleTime: 20_000,
    placeholderData: (prev) => prev,
  });

  const rows: InventoryMovementRow[] = data?.data ?? [];
  const meta = data?.meta;

  const filteredAndSortedRows = useMemo(() => {
    const filtered = rows.filter((row) => {
      const q = debouncedSearch.trim().toLowerCase();
      if (!q) return true;
      const productName = row.product?.name?.toLowerCase() ?? '';
      const sku = row.product?.sku?.toLowerCase() ?? '';
      const refType = row.reference_type?.toLowerCase() ?? '';
      const refId = row.reference_id?.toLowerCase() ?? '';
      const note = row.note?.toLowerCase() ?? '';
      return productName.includes(q) || sku.includes(q) || refType.includes(q) || refId.includes(q) || note.includes(q);
    });

    const arr = [...filtered];
    arr.sort((a, b) => {
      const qtyA = Number(a.quantity ?? 0);
      const qtyB = Number(b.quantity ?? 0);
      const val = (row: InventoryMovementRow): string | number => {
        if (sortKey === 'date') return row.created_at ?? '';
        if (sortKey === 'product') return row.product?.name ?? '';
        if (sortKey === 'warehouse') return row.warehouse?.name ?? '';
        if (sortKey === 'movement_type') return row.type ?? '';
        if (sortKey === 'qty_in') return qtyA > 0 ? qtyA : 0;
        if (sortKey === 'qty_out') return qtyA < 0 ? Math.abs(qtyA) : 0;
        return Number(row.quantity_after ?? 0);
      };

      const av = sortKey === 'qty_in'
        ? (qtyA > 0 ? qtyA : 0)
        : sortKey === 'qty_out'
          ? (qtyA < 0 ? Math.abs(qtyA) : 0)
          : val(a);
      const bv = sortKey === 'qty_in'
        ? (qtyB > 0 ? qtyB : 0)
        : sortKey === 'qty_out'
          ? (qtyB < 0 ? Math.abs(qtyB) : 0)
          : val(b);
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return arr;
  }, [rows, debouncedSearch, sortKey, sortDir]);

  const summary = useMemo(() => {
    return filteredAndSortedRows.reduce((acc, row) => {
      const qty = Number(row.quantity ?? 0);
      acc.count += 1;
      if (qty > 0) acc.qtyIn += qty;
      if (qty < 0) acc.qtyOut += Math.abs(qty);
      return acc;
    }, { count: 0, qtyIn: 0, qtyOut: 0 });
  }, [filteredAndSortedRows]);

  const handleSort = (key: MovementSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortKey(key);
    setSortDir(key === 'date' ? 'desc' : 'asc');
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-xl font-semibold text-text">{t('inventoryMovementsPage.title')}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">{t('inventoryMovementsPage.subtitle')}</p>
      </div>

      <InventoryMovementsFilters
        search={search}
        productId={productId}
        warehouseId={warehouseId}
        movementType={movementType}
        dateFrom={dateFrom}
        dateTo={dateTo}
        products={products}
        warehouses={warehouses}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        onProductChange={(v) => { setProductId(v); setPage(1); }}
        onWarehouseChange={(v) => { setWarehouseId(v); setPage(1); }}
        onTypeChange={(v) => { setMovementType(v); setPage(1); }}
        onDateFromChange={(v) => { setDateFrom(v); setPage(1); }}
        onDateToChange={(v) => { setDateTo(v); setPage(1); }}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-lg border border-primary-border bg-bg px-4 py-3">
          <p className="text-xs text-muted-foreground">{t('inventoryMovementsPage.totalMovements')}</p>
          <p className="font-semibold text-text">{summary.count}</p>
        </div>
        <div className="rounded-lg border border-primary-border bg-bg px-4 py-3">
          <p className="text-xs text-muted-foreground">{t('inventoryMovementsPage.totalQtyIn')}</p>
          <p className="font-semibold text-primary">{summary.qtyIn.toFixed(2)}</p>
        </div>
        <div className="rounded-lg border border-primary-border bg-bg px-4 py-3">
          <p className="text-xs text-muted-foreground">{t('inventoryMovementsPage.totalQtyOut')}</p>
          <p className="font-semibold text-destructive">{summary.qtyOut.toFixed(2)}</p>
        </div>
      </div>
      <InventoryMovementsTable
        rows={filteredAndSortedRows}
        isLoading={isLoading}
        sortKey={sortKey}
        sortDir={sortDir}
        onSort={handleSort}
      />

      {meta && meta.last_page > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{t('inventoryMovementsPage.showingOf', { count: filteredAndSortedRows.length, total: meta.total })}</span>
          <div className="flex gap-2">
            <button
              disabled={page === 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40"
            >
              {t('common.prev')}
            </button>
            <button
              disabled={page === meta.last_page}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40"
            >
              {t('common.next')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
