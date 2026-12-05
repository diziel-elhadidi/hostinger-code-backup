import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';

export interface PosWarehouseOption {
    id: string;
    name: string;
    code?: string | null;
}

interface PosWarehouseSelectorProps {
    warehouses: PosWarehouseOption[];
    value: string | null;
    loading: boolean;
    onSelect: (warehouseId: string) => void;
    className?: string;
    disabled?: boolean;
}

export function PosWarehouseSelector({
    warehouses,
    value,
    loading,
    onSelect,
    className,
    disabled: disabledProp,
}: PosWarehouseSelectorProps) {
    const { t } = useTranslation();
    const disabled = disabledProp === true || loading || warehouses.length === 0;

    return (
        <div className={cn('flex min-w-0 items-center gap-1.5', className)}>
            <span className="hidden shrink-0 text-[10px] font-medium uppercase tracking-wider text-muted-foreground sm:inline">
                {t('pos.warehouseField')}
            </span>
            <select
                value={value ?? ''}
                onChange={(e) => {
                    const v = e.target.value;
                    if (v) onSelect(v);
                }}
                disabled={disabled}
                aria-label={t('pos.ariaSelectWarehouse')}
                className="h-8 max-w-[200px] truncate rounded-lg border border-primary-border bg-muted px-2 text-start text-xs text-text focus:border-primary-border focus:outline-none focus:ring-2 focus:ring-primary/35 focus:border-primary-border disabled:opacity-50 sm:max-w-[240px]"
            >
                {!value && (
                    <option value="">
                        {disabledProp
                            ? t('pos.placeholderSelectBranchFirst')
                            : loading
                              ? t('common.loading')
                              : warehouses.length === 0
                                ? t('pos.placeholderNoWarehouses')
                                : t('pos.placeholderSelectWarehouse')}
                    </option>
                )}
                {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                        {w.name}
                        {w.code ? ` (${w.code})` : ''}
                    </option>
                ))}
            </select>
        </div>
    );
}
