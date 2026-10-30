import { useTranslation } from 'react-i18next';
import { INVENTORY_MOVEMENT_TYPES, inventoryMovementTypeLabel } from '../inventoryMovementLabels';

interface BranchOption {
  id: string;
  name: string;
}

interface WarehouseOption {
  id: string;
  name: string;
  code: string;
}

interface ProductOption {
  id: string;
  name: string;
  sku?: string;
}

interface Props {
  branchId: string;
  warehouseId: string;
  productId: string;
  movementType: string;
  dateFrom: string;
  dateTo: string;
  branches: BranchOption[];
  warehouses: WarehouseOption[];
  products: ProductOption[];
  onBranchChange: (value: string) => void;
  onWarehouseChange: (value: string) => void;
  onProductChange: (value: string) => void;
  onMovementTypeChange: (value: string) => void;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
}

export default function InventoryReportFilters({
  branchId,
  warehouseId,
  productId,
  movementType,
  dateFrom,
  dateTo,
  branches,
  warehouses,
  products,
  onBranchChange,
  onWarehouseChange,
  onProductChange,
  onMovementTypeChange,
  onDateFromChange,
  onDateToChange,
}: Props) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      <select
        value={branchId}
        onChange={(e) => onBranchChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-input bg-bg text-sm"
      >
        <option value="">{t('common.allBranches')}</option>
        {branches.map((b) => (
          <option key={b.id} value={b.id}>{b.name}</option>
        ))}
      </select>

      <select
        value={warehouseId}
        onChange={(e) => onWarehouseChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-input bg-bg text-sm"
      >
        <option value="">{t('inventoryReportsPage.allWarehouses')}</option>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
        ))}
      </select>

      <select
        value={productId}
        onChange={(e) => onProductChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-input bg-bg text-sm"
      >
        <option value="">{t('inventoryReportsPage.allProducts')}</option>
        {products.map((p) => (
          <option key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ''}</option>
        ))}
      </select>

      <select
        value={movementType}
        onChange={(e) => onMovementTypeChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-input bg-bg text-sm"
      >
        <option value="">{t('inventoryReportsPage.allMovementTypes')}</option>
        {INVENTORY_MOVEMENT_TYPES.map((mt) => (
          <option key={mt} value={mt}>{inventoryMovementTypeLabel(t, mt)}</option>
        ))}
      </select>

      <input
        type="date"
        value={dateFrom}
        onChange={(e) => onDateFromChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-input bg-bg text-sm"
      />
      <input
        type="date"
        value={dateTo}
        onChange={(e) => onDateToChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-input bg-bg text-sm"
      />
    </div>
  );
}
