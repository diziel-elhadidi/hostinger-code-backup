export type WarehouseType = 'main' | 'retail' | 'kitchen' | 'freezer' | 'damaged' | 'transit' | 'returns';

export interface Branch { id: string; name: string }

export interface Warehouse {
    id: string;
    code: string;
    name: string;
    type: WarehouseType;
    is_default: boolean;
    is_active: boolean;
    notes: string | null;
    branch: Branch | null;
    created_at: string;
}

export interface WarehouseFormValues {
    branch_id: string;
    code: string;
    name: string;
    type: WarehouseType;
    is_default: boolean;
    is_active: boolean;
    notes: string;
}

/** Style tokens only — labels come from i18n `warehouseFormPage.types.*`. */
export const WAREHOUSE_TYPES: { value: WarehouseType; color: string; bg: string }[] = [
    { value: 'main',    color: 'text-primary',       bg: 'bg-primary-bg' },
    { value: 'retail',  color: 'text-text',          bg: 'bg-muted' },
    { value: 'kitchen', color: 'text-text',          bg: 'bg-muted' },
    { value: 'freezer', color: 'text-text',          bg: 'bg-muted' },
    { value: 'damaged', color: 'text-destructive',   bg: 'bg-muted' },
    { value: 'transit', color: 'text-primary',       bg: 'bg-primary-bg' },
    { value: 'returns', color: 'text-muted-foreground', bg: 'bg-muted' },
];

export const EMPTY_FORM: WarehouseFormValues = {
    branch_id: '',
    code: '',
    name: '',
    type: 'main',
    is_default: false,
    is_active: true,
    notes: '',
};
