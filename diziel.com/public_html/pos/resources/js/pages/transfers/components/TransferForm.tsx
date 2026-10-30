import { Plus, XCircle } from 'lucide-react';
import type { BranchLookup, TransferItem, WarehouseLookup } from './transferTypes';
import type { TFunction } from 'i18next';

interface Props {
  form: {
    reference: string;
    notes: string;
    from_branch_id: string;
    from_warehouse_id: string;
    to_branch_id: string;
    to_warehouse_id: string;
  };
  items: TransferItem[];
  branches: BranchLookup[];
  fromWarehouses: WarehouseLookup[];
  toWarehouses: WarehouseLookup[];
  products: Array<{ id: string; name: string; sku: string }>;
  stockByProduct: Record<string, number>;
  errors: Record<string, any>;
  itemErrors?: Record<number, string>;
  t: TFunction;
  onFormChange: (patch: Partial<Props['form']>) => void;
  onItemChange: (idx: number, field: keyof TransferItem, value: string) => void;
  onAddItem: () => void;
  onRemoveItem: (idx: number) => void;
}

export default function TransferForm({
  form,
  items,
  branches,
  fromWarehouses,
  toWarehouses,
  products,
  stockByProduct,
  errors,
  itemErrors = {},
  t,
  onFormChange,
  onItemChange,
  onAddItem,
  onRemoveItem,
}: Props) {
  const sameWarehouse = form.from_warehouse_id && form.to_warehouse_id && form.from_warehouse_id === form.to_warehouse_id;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">{t('transfersPage.create.fromBranch')}</label>
          <select
            value={form.from_branch_id}
            onChange={(e) => onFormChange({ from_branch_id: e.target.value, from_warehouse_id: '' })}
            className="w-full"
          >
            <option value="">{t('transfersPage.create.selectSourceBranch')}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('transfersPage.create.fromWarehouse')}</label>
          <select
            value={form.from_warehouse_id}
            onChange={(e) => onFormChange({ from_warehouse_id: e.target.value })}
            disabled={!form.from_branch_id}
            className="w-full"
          >
            <option value="">{form.from_branch_id ? t('transfersPage.create.selectSourceWarehouse') : t('transfersPage.create.selectSourceBranchFirst')}</option>
            {fromWarehouses.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.code})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('transfersPage.create.toBranch')}</label>
          <select
            value={form.to_branch_id}
            onChange={(e) => onFormChange({ to_branch_id: e.target.value, to_warehouse_id: '' })}
            className="w-full"
          >
            <option value="">{t('transfersPage.create.selectDestinationBranch')}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('transfersPage.create.toWarehouse')}</label>
          <select
            value={form.to_warehouse_id}
            onChange={(e) => onFormChange({ to_warehouse_id: e.target.value })}
            disabled={!form.to_branch_id}
            className="w-full"
          >
            <option value="">{form.to_branch_id ? t('transfersPage.create.selectDestinationWarehouse') : t('transfersPage.create.selectDestinationBranchFirst')}</option>
            {toWarehouses.filter((w) => w.id !== form.from_warehouse_id).map((w) => (
              <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
            ))}
          </select>
          {sameWarehouse && <p className="text-xs text-destructive mt-1">{t('transfersPage.create.sourceDestinationDifferent')}</p>}
          {errors['to_warehouse_id'] && <p className="text-xs text-destructive mt-1">{errors['to_warehouse_id'][0]}</p>}
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('transfersPage.create.reference')}</label>
          <input
            value={form.reference}
            onChange={(e) => onFormChange({ reference: e.target.value })}
            className="w-full"
          />
          {errors['reference'] && <p className="text-xs text-destructive mt-1">{errors['reference'][0]}</p>}
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('transfersPage.create.notes')}</label>
          <input
            value={form.notes}
            onChange={(e) => onFormChange({ notes: e.target.value })}
            className="w-full"
          />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-medium text-sm">{t('transfersPage.create.items')}</h3>
          <button type="button" onClick={onAddItem} className="flex items-center gap-1 text-xs text-primary font-medium">
            <Plus className="w-3.5 h-3.5" /> {t('transfersPage.create.addLine')}
          </button>
        </div>
        <div className="rounded-lg border border-primary-border overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted border-b border-primary-border/40">
                <th className="text-start px-3 py-2">{t('transfersPage.create.product')}</th>
                <th className="text-end px-3 py-2 w-28">{t('transfersPage.create.available')}</th>
                <th className="text-end px-3 py-2 w-24">{t('transfersPage.create.qty')}</th>
                <th className="text-end px-3 py-2 w-28">{t('transfersPage.create.unitCost')}</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => {
                const available = stockByProduct[item.product_id] ?? 0;
                return (
                  <tr key={idx} className="border-b border-primary-border/40">
                    <td className="px-3 py-2">
                      <select
                        value={item.product_id}
                        onChange={(e) => onItemChange(idx, 'product_id', e.target.value)}
                        className="w-full px-2 py-1.5 rounded border border-input bg-bg text-sm"
                      >
                        <option value="">{t('transfersPage.create.selectProduct')}</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                      </select>
                    </td>
                    <td className="px-3 py-2 text-end font-mono text-muted-foreground">{item.product_id ? available.toFixed(2) : t('common.noResults')}</td>
                    <td className="px-3 py-2">
                      <input type="number" min="0.01" step="0.01" value={item.qty} onChange={(e) => onItemChange(idx, 'qty', e.target.value)} className="w-full text-end px-2 py-1.5 rounded border border-input bg-bg text-sm" />
                      {itemErrors[idx] && <p className="text-[11px] text-destructive mt-1 text-end">{itemErrors[idx]}</p>}
                    </td>
                    <td className="px-3 py-2">
                      <input type="number" min="0" step="0.01" value={item.unit_cost} onChange={(e) => onItemChange(idx, 'unit_cost', e.target.value)} className="w-full text-end px-2 py-1.5 rounded border border-input bg-bg text-sm" />
                    </td>
                    <td className="px-2 py-2 text-center">
                      {items.length > 1 && (
                        <button type="button" onClick={() => onRemoveItem(idx)} className="text-muted-foreground hover:text-destructive">
                          <XCircle className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {errors['items'] && <p className="text-xs text-destructive mt-2">{Array.isArray(errors['items']) ? errors['items'][0] : errors['items']}</p>}
      </div>
    </div>
  );
}
