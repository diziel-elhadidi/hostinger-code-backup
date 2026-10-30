import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '@/services/api';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import InventoryWarehouseFilters from './components/InventoryWarehouseFilters';
import InventoryWarehouseTable, { type InventoryWarehouseRow } from './components/InventoryWarehouseTable';
import { useTranslation } from 'react-i18next';

type SortKey = 'product' | 'warehouse' | 'on_hand_qty' | 'reserved_qty' | 'available_qty' | 'average_cost';
type SortDir = 'asc' | 'desc';

interface Branch {
  id: string;
  name: string;
}

interface Warehouse {
  id: string;
  name: string;
  code: string;
}

export default function InventoryPage() {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [sortKey, setSortKey] = useState<SortKey>('product');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const { data: branchesRes } = useQuery({
    queryKey: ['inventory-dashboard-branches'],
    queryFn: () => api.get('/branches').then((r) => r.data),
    staleTime: 10 * 60_000,
  });

  const { data: warehousesRes } = useQuery({
    queryKey: ['inventory-dashboard-warehouses', branchId],
    queryFn: () => api.get('/warehouses', { params: { branch_id: branchId || undefined, per_page: 200 } }).then((r) => r.data),
    staleTime: 10 * 60_000,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['inventory-dashboard', page, debouncedSearch, branchId, warehouseId],
    queryFn: () =>
      api.get('/inventory/warehouses', {
        params: {
          page,
          per_page: 20,
          search: debouncedSearch || undefined,
          branch_id: branchId || undefined,
          warehouse_id: warehouseId || undefined,
        },
      }).then((r) => r.data),
    staleTime: 30_000,
    gcTime: 1000 * 60 * 10,
    placeholderData: (prev) => prev,
  });

  const branches: Branch[] = branchesRes?.data ?? [];
  const warehouses: Warehouse[] = warehousesRes?.data ?? [];
  const rows: InventoryWarehouseRow[] = data?.data ?? [];
  const meta = data?.meta;

  const sortedRows = useMemo(() => {
    const arr = [...rows];
    arr.sort((a, b) => {
      const getValue = (row: InventoryWarehouseRow): string | number => {
        if (sortKey === 'product') return row.product?.name ?? '';
        if (sortKey === 'warehouse') return row.warehouse?.name ?? '';
        return Number(row[sortKey] ?? 0);
      };

      const av = getValue(a);
      const bv = getValue(b);
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av).localeCompare(String(bv));

      return sortDir === 'asc' ? cmp : -cmp;
    });

    return arr;
  }, [rows, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortKey(key);
    setSortDir('asc');
  };

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <div>
        <h1 className="text-xl font-semibold text-text">{t('inventoryDashboard.title')}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">{t('inventoryDashboard.subtitle')}</p>
      </div>

      <InventoryWarehouseFilters
        search={search}
        branchId={branchId}
        warehouseId={warehouseId}
        branches={branches}
        warehouses={warehouses}
        onSearchChange={(value) => { setSearch(value); setPage(1); }}
        onBranchChange={(value) => { setBranchId(value); setWarehouseId(''); setPage(1); }}
        onWarehouseChange={(value) => { setWarehouseId(value); setPage(1); }}
      />

      <InventoryWarehouseTable
        rows={sortedRows}
        isLoading={isLoading}
        sortKey={sortKey}
        sortDir={sortDir}
        onSort={handleSort}
      />

      {meta && meta.last_page > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>{t('inventoryDashboard.showingOf', { count: sortedRows.length, total: meta.total })}</span>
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
