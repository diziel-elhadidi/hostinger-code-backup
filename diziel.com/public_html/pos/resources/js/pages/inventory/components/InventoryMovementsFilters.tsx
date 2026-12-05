import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { INVENTORY_MOVEMENT_TYPES, inventoryMovementTypeLabel } from '@/pages/reports/inventory/inventoryMovementLabels';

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

interface Props {
  search: string;
  productId: string;
  warehouseId: string;
  movementType: string;
  dateFrom: string;
  dateTo: string;
  products: ProductOption[];
  warehouses: WarehouseOption[];
  onSearchChange: (value: string) => void;
  onProductChange: (value: string) => void;
  onWarehouseChange: (value: string) => void;
  onTypeChange: (value: string) => void;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
}

export default function InventoryMovementsFilters({
  search,
  productId,
  warehouseId,
  movementType,
  dateFrom,
  dateTo,
  products,
  warehouses,
  onSearchChange,
  onProductChange,
  onWarehouseChange,
  onTypeChange,
  onDateFromChange,
  onDateToChange,
}: Props) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-3">
      <div className="relative flex-1 min-w-[220px]">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t('inventoryMovementsPage.searchPlaceholder')}
          className="w-full ps-9 pe-4 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>

      <select
        value={productId}
        onChange={(e) => onProductChange(e.target.value)}
        className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="">{t('inventoryMovementsPage.allProducts')}</option>
        {products.map((p) => (
          <option key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ''}</option>
        ))}
      </select>

      <select
        value={warehouseId}
        onChange={(e) => onWarehouseChange(e.target.value)}
        className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="">{t('inventoryMovementsPage.allWarehouses')}</option>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
        ))}
      </select>

      <select
        value={movementType}
        onChange={(e) => onTypeChange(e.target.value)}
        className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="">{t('inventoryMovementsPage.allMovementTypes')}</option>
        {INVENTORY_MOVEMENT_TYPES.map((mt) => (
          <option key={mt} value={mt}>{inventoryMovementTypeLabel(t, mt)}</option>
        ))}
      </select>

      <input
        type="date"
        value={dateFrom}
        onChange={(e) => onDateFromChange(e.target.value)}
        className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
      />
      <input
        type="date"
        value={dateTo}
        onChange={(e) => onDateToChange(e.target.value)}
        className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
      />
    </div>
  );
}
