import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface Branch {
  id: string;
  name: string;
}

interface Warehouse {
  id: string;
  name: string;
  code: string;
}

interface Props {
  search: string;
  branchId: string;
  warehouseId: string;
  branches: Branch[];
  warehouses: Warehouse[];
  onSearchChange: (value: string) => void;
  onBranchChange: (value: string) => void;
  onWarehouseChange: (value: string) => void;
}

export default function InventoryWarehouseFilters({
  search,
  branchId,
  warehouseId,
  branches,
  warehouses,
  onSearchChange,
  onBranchChange,
  onWarehouseChange,
}: Props) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
      <div className="relative md:col-span-2 xl:col-span-1">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t('inventoryDashboard.searchPlaceholder')}
          className="w-full ps-9 pe-4 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>

      <select
        value={branchId}
        onChange={(e) => onBranchChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="">{t('common.allBranches')}</option>
        {branches.map((b) => (
          <option key={b.id} value={b.id}>{b.name}</option>
        ))}
      </select>

      <select
        value={warehouseId}
        onChange={(e) => onWarehouseChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="">{t('inventoryDashboard.allWarehouses')}</option>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
        ))}
      </select>
    </div>
  );
}
