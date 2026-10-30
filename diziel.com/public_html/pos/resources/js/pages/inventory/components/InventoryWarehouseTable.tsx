import { ArrowDownUp, AlertTriangle, Package } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface InventoryWarehouseRow {
  id: string;
  on_hand_qty: number;
  reserved_qty: number;
  available_qty: number;
  average_cost: number;
  product: { id: string; name: string; sku: string; unit: string; low_stock_threshold: number | null } | null;
  warehouse: { id: string; name: string; code: string; type: string } | null;
}

type SortKey = 'product' | 'warehouse' | 'on_hand_qty' | 'reserved_qty' | 'available_qty' | 'average_cost';
type SortDir = 'asc' | 'desc';

interface Props {
  rows: InventoryWarehouseRow[];
  isLoading: boolean;
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (key: SortKey) => void;
}

function statusOf(row: InventoryWarehouseRow): 'low' | 'normal' {
  const threshold = row.product?.low_stock_threshold;
  if (threshold == null) return 'normal';
  return row.available_qty <= threshold ? 'low' : 'normal';
}

export default function InventoryWarehouseTable({ rows, isLoading, sortKey, sortDir, onSort }: Props) {
  const { t } = useTranslation();
  const header = (label: string, key?: SortKey, align: 'left' | 'right' = 'left') => (
    <th className={`px-4 py-3 font-medium text-muted-foreground ${align === 'right' ? 'text-end' : 'text-start'}`}>
      {key ? (
        <button
          type="button"
          onClick={() => onSort(key)}
          className={`inline-flex items-center gap-1 hover:text-text ${align === 'right' ? 'ms-auto' : ''}`}
        >
          {label}
          <ArrowDownUp className={`w-3.5 h-3.5 ${sortKey === key ? 'text-text' : ''}`} />
          {sortKey === key && <span className="text-[10px] uppercase">{sortDir}</span>}
        </button>
      ) : label}
    </th>
  );

  return (
    <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
      <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="border-b border-primary-border/40 bg-muted">
            {header(t('inventoryDashboard.colProduct'), 'product')}
            {header(t('inventoryDashboard.colWarehouse'), 'warehouse')}
            {header(t('inventoryDashboard.colOnHand'), 'on_hand_qty', 'right')}
            {header(t('inventoryDashboard.colReserved'), 'reserved_qty', 'right')}
            {header(t('inventoryDashboard.colAvailable'), 'available_qty', 'right')}
            {header(t('inventoryDashboard.colAverageCost'), 'average_cost', 'right')}
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr><td colSpan={6} className="text-center py-12 text-muted-foreground">{t('inventoryDashboard.loading')}</td></tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={6} className="py-16 text-center">
                <Package className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                <p className="text-muted-foreground text-sm">{t('inventoryDashboard.noRows')}</p>
              </td>
            </tr>
          ) : rows.map((row) => {
            const low = statusOf(row) === 'low';
            return (
              <tr key={row.id} className={`border-b border-primary-border/40 hover:bg-primary-bg ${low ? 'bg-primary-bg' : ''}`}>
                <td className="px-4 py-3">
                  <div className="font-medium text-text">{row.product?.name ?? '—'}</div>
                  <div className="text-xs text-muted-foreground font-mono">{row.product?.sku ?? ''}</div>
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {row.warehouse ? `${row.warehouse.name} (${row.warehouse.code})` : '—'}
                </td>
                <td className="px-4 py-3 text-end font-mono">{Number(row.on_hand_qty).toFixed(2)}</td>
                <td className="px-4 py-3 text-end font-mono">{Number(row.reserved_qty).toFixed(2)}</td>
                <td className={`px-4 py-3 text-end font-mono ${low ? 'text-primary font-semibold' : ''}`}>
                  {low && <AlertTriangle className="inline w-3.5 h-3.5 me-1" />}
                  {Number(row.available_qty).toFixed(2)}
                </td>
                <td className="px-4 py-3 text-end font-mono">{Number(row.average_cost).toFixed(4)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}
