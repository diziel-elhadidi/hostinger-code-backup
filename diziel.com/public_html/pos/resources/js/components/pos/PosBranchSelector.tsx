import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';

export interface PosBranchOption {
    id: string;
    name: string;
}

interface PosBranchSelectorProps {
    branches: PosBranchOption[];
    value: string | null;
    loading: boolean;
    onSelect: (branchId: string) => void;
    className?: string;
}

export function PosBranchSelector({
    branches,
    value,
    loading,
    onSelect,
    className,
}: PosBranchSelectorProps) {
    const { t } = useTranslation();
    const disabled = loading || branches.length === 0;

    return (
        <div className={cn('flex min-w-0 items-center gap-1.5', className)}>
            <span className="hidden shrink-0 text-[10px] font-medium uppercase tracking-wider text-muted-foreground sm:inline">
                {t('pos.branchField')}
            </span>
            <select
                value={value ?? ''}
                onChange={(e) => {
                    const v = e.target.value;
                    if (v) onSelect(v);
                }}
                disabled={disabled}
                aria-label={t('pos.ariaSelectBranch')}
                className="h-8 max-w-[200px] truncate rounded-lg border border-primary-border bg-muted px-2 text-start text-xs text-text focus:border-primary-border focus:outline-none focus:ring-2 focus:ring-primary/35 focus:border-primary-border disabled:opacity-50 sm:max-w-[220px]"
            >
                {!value && (
                    <option value="">
                        {loading
                            ? t('common.loading')
                            : branches.length === 0
                              ? t('pos.placeholderNoBranches')
                              : t('pos.placeholderSelectBranch')}
                    </option>
                )}
                {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                        {b.name}
                    </option>
                ))}
            </select>
        </div>
    );
}
