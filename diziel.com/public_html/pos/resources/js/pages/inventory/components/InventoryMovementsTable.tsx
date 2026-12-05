import { ArrowDownUp, Package } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { inventoryMovementTypeLabel } from '@/pages/reports/inventory/inventoryMovementLabels';

export interface InventoryMovementRow {
  id: string;
  type: string;
  quantity: number;
  quantity_after: number;
  note?: string | null;
  reference_type?: string | null;
  reference_id?: string | null;
  created_at?: string | null;
  warehouse?: { id: string; name: string; code: string } | null;
  product?: { id: string; name: string; sku: string } | null;
}

export type MovementSortKey =
  | 'date'
  | 'product'
  | 'warehouse'
  | 'movement_type'
  | 'qty_in'
  | 'qty_out'
  | 'balance_after';
export type MovementSortDir = 'asc' | 'desc';

interface Props {
  rows: InventoryMovementRow[];
  isLoading: boolean;
  sortKey: MovementSortKey;
  sortDir: MovementSortDir;
  onSort: (key: MovementSortKey) => void;
}

const TYPE_BADGES: Record<string, string> = {
  sale: 'border border-destructive bg-bg text-destructive',
  return: 'border border-primary-border bg-primary-bg text-primary',
  purchase: 'border border-primary-border bg-primary-bg text-primary',
  adjustment: 'border border-primary-border bg-primary-bg text-primary',
  transfer_in: 'border border-primary-border bg-primary-bg text-primary',
  transfer_out: 'border border-destructive bg-bg text-destructive',
  adjustment_in: 'border border-primary-border bg-primary-bg text-primary',
  adjustment_out: 'border border-destructive bg-bg text-destructive',
  stock_count: 'border border-primary-border bg-primary-bg text-primary',
  stock_count_gain: 'border border-primary-border bg-primary-bg text-primary',
  stock_count_loss: 'border border-destructive bg-bg text-destructive',
  damaged: 'border border-destructive bg-bg text-destructive',
};

function documentLink(row: InventoryMovementRow): string | null {
  const type = row.reference_type;
  if (!type) return null;
  if (type === 'StockTransfer' && row.reference_id) return `/transfers/${row.reference_id}`;
  if (type === 'StockCount' && row.reference_id) return `/stock-counts/${row.reference_id}`;
  if (type === 'GoodsReceipt') return '/receipts';
  if (type === 'StockAdjustment') return '/adjustments';
  if (type === 'Order') return '/orders';
  return null;
}

function referenceLabel(row: InventoryMovementRow): string {
  const short = row.reference_id ? row.reference_id.slice(0, 8) : '';
  if (row.reference_type === 'Order') return `Order #${short}`;
  if (row.reference_type === 'StockTransfer') return `Transfer #${short}`;
  if (row.reference_type === 'GoodsReceipt') return `Receipt #${short}`;
  if (row.reference_type === 'StockCount') return `Count #${short}`;
  if (row.reference_type === 'StockAdjustment') return `Adjustment #${short}`;
  if (row.reference_type) return `${row.reference_type}${short ? ` #${short}` : ''}`;
  return '—';
}

export default function InventoryMovementsTable({
  rows,
  isLoading,
  sortKey,
  sortDir,
  onSort,
}: Props) {
  const { t } = useTranslation();
  const header = (label: string, key?: MovementSortKey, align: 'left' | 'right' = 'left') => (
    <th className={`px-4 py-3 font-medium text-muted-foreground ${align === 'right' ? 'text-end' : 'text-start'}`}>
      {key ? (
        <button type="button" onClick={() => onSort(key)} className={`inline-flex items-center gap-1 hover:text-text ${align === 'right' ? 'ms-auto' : ''}`}>
          {label}
          <ArrowDownUp className={`w-3.5 h-3.5 ${sortKey === key ? 'text-text' : ''}`} />
          {sortKey === key && <span className="text-[10px] uppercase">{sortDir}</span>}
        </button>
      ) : label}
    </th>
  );

  return (
    <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-primary-border/40 bg-muted">
            {header(t('inventoryMovementsPage.colDate'), 'date')}
            {header(t('inventoryMovementsPage.colProduct'), 'product')}
            {header(t('inventoryMovementsPage.colWarehouse'), 'warehouse')}
            {header(t('inventoryMovementsPage.colType'), 'movement_type')}
            {header(t('inventoryMovementsPage.colQtyIn'), 'qty_in', 'right')}
            {header(t('inventoryMovementsPage.colQtyOut'), 'qty_out', 'right')}
            {header(t('inventoryMovementsPage.colBalanceAfter'), 'balance_after', 'right')}
            {header(t('inventoryMovementsPage.colReference'))}
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr><td colSpan={8} className="text-center py-12 text-muted-foreground">{t('inventoryMovementsPage.loading')}</td></tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={8} className="py-16 text-center">
                <Package className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                <p className="text-muted-foreground text-sm">{t('inventoryMovementsPage.noRows')}</p>
              </td>
            </tr>
          ) : rows.map((row) => {
            const qty = Number(row.quantity ?? 0);
            const qtyIn = qty > 0 ? qty : 0;
            const qtyOut = qty < 0 ? Math.abs(qty) : 0;
            const link = documentLink(row);
            return (
              <tr key={row.id} className="border-b border-primary-border/40 hover:bg-primary-bg">
                <td className="px-4 py-3 text-muted-foreground">{row.created_at ?? '—'}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-text">{row.product?.name ?? '—'}</div>
                  <div className="text-xs text-muted-foreground font-mono">{row.product?.sku ?? ''}</div>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{row.warehouse ? `${row.warehouse.name} (${row.warehouse.code})` : '—'}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_BADGES[row.type] ?? 'bg-muted text-muted-foreground'}`}>
                    {inventoryMovementTypeLabel(t, row.type)}
                  </span>
                </td>
                <td className="px-4 py-3 text-end font-mono text-primary">{qtyIn > 0 ? qtyIn.toFixed(2) : '—'}</td>
                <td className="px-4 py-3 text-end font-mono text-destructive">{qtyOut > 0 ? qtyOut.toFixed(2) : '—'}</td>
                <td className="px-4 py-3 text-end font-mono">{Number(row.quantity_after ?? 0).toFixed(2)}</td>
                <td className="px-4 py-3">
                  {link ? (
                    <Link to={link} className="text-primary hover:underline">
                      {referenceLabel(row)}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">{referenceLabel(row)}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
