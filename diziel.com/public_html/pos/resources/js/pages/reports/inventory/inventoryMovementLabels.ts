import type { TFunction } from 'i18next';

/** Values accepted by `/inventory/movements` filter + extras shown in UI */
export const INVENTORY_MOVEMENT_TYPES = [
    'sale',
    'return',
    'purchase',
    'adjustment',
    'transfer_in',
    'transfer_out',
    'adjustment_in',
    'adjustment_out',
    'stock_count',
    'stock_count_gain',
    'stock_count_loss',
    'damaged',
] as const;

export function inventoryMovementTypeLabel(t: TFunction, type: string | null | undefined): string {
    if (!type) return '';
    const key = `inventoryReportsPage.movementTypes.${type}`;
    const label = t(key);
    return label !== key ? label : type.replace(/_/g, ' ');
}
