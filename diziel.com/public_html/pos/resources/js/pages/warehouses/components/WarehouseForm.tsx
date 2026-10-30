import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { type WarehouseFormValues, type Branch, WAREHOUSE_TYPES } from './warehouseTypes';

interface Props {
    values: WarehouseFormValues;
    onChange: (values: WarehouseFormValues) => void;
    errors: Record<string, string[]>;
    branches: Branch[];
    /** Hide branch picker on edit (branch cannot change after creation) */
    hideBranch?: boolean;
    disabled?: boolean;
}

export default function WarehouseForm({ values, onChange, errors, branches, hideBranch, disabled }: Props) {
    const { t } = useTranslation();
    const set = (patch: Partial<WarehouseFormValues>) => onChange({ ...values, ...patch });

    return (
        <div className="space-y-5">
            {/* Branch */}
            {!hideBranch && (
                <div className="form-field">
                    <label className="form-section-title">{t('warehouseFormPage.form.branch')} <span className="form-required normal-case tracking-normal">*</span></label>
                    <select
                        value={values.branch_id}
                        onChange={(e) => set({ branch_id: e.target.value })}
                        disabled={disabled}
                        className={cn('w-full', errors.branch_id && 'input-error')}
                    >
                        <option value="">{t('warehouseFormPage.form.selectBranch')}</option>
                        {branches.map((b) => (
                            <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                    </select>
                    {errors.branch_id && <p className="form-error-text">{errors.branch_id[0]}</p>}
                </div>
            )}

            {/* Code + Name */}
            <div className="grid grid-cols-5 gap-4">
                <div className="col-span-2 form-field">
                    <label className="form-section-title">{t('warehouseFormPage.form.code')} <span className="form-required normal-case tracking-normal">*</span></label>
                    <input
                        value={values.code}
                        onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9\-_]/g, '') })}
                        placeholder={t('warehouseFormPage.form.codePlaceholder')}
                        maxLength={50}
                        disabled={disabled}
                        spellCheck={false}
                        className={cn('w-full font-mono', errors.code && 'input-error')}
                    />
                    {errors.code && <p className="form-error-text">{errors.code[0]}</p>}
                    <p className="form-hint">{t('warehouseFormPage.form.codeHint')}</p>
                </div>
                <div className="col-span-3 form-field">
                    <label className="form-section-title">{t('warehouseFormPage.form.name')} <span className="form-required normal-case tracking-normal">*</span></label>
                    <input
                        value={values.name}
                        onChange={(e) => set({ name: e.target.value })}
                        placeholder={t('warehouseFormPage.form.namePlaceholder')}
                        maxLength={150}
                        disabled={disabled}
                        className={cn('w-full', errors.name && 'input-error')}
                    />
                    {errors.name && <p className="form-error-text">{errors.name[0]}</p>}
                </div>
            </div>

            {/* Type */}
            <div className="form-field">
                <label className="form-section-title">{t('warehouseFormPage.form.type')} <span className="form-required normal-case tracking-normal">*</span></label>
                <div className="grid grid-cols-4 gap-2">
                    {WAREHOUSE_TYPES.map(({ value, color, bg }) => (
                        <button
                            key={value}
                            type="button"
                            disabled={disabled}
                            onClick={() => set({ type: value })}
                            className={cn(
                                'flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border text-xs font-medium transition-all',
                                values.type === value
                                    ? `${bg} ${color} border-primary-border ring-2 ring-offset-1 ring-offset-bg ring-primary`
                                    : 'border-primary-border/60 text-muted-foreground hover:border-primary-border hover:bg-primary-bg',
                                disabled && 'cursor-not-allowed'
                            )}
                        >
                            <TypeIcon type={value} className="w-3.5 h-3.5 shrink-0" />
                            {t(`warehouseFormPage.types.${value}`)}
                        </button>
                    ))}
                </div>
                {errors.type && <p className="form-error-text">{errors.type[0]}</p>}
            </div>

            {/* Notes */}
            <div className="form-field">
                <label className="form-section-title">{t('warehouseFormPage.form.notes')}</label>
                <textarea
                    value={values.notes}
                    onChange={(e) => set({ notes: e.target.value })}
                    placeholder={t('warehouseFormPage.form.notesPlaceholder')}
                    rows={3}
                    maxLength={500}
                    disabled={disabled}
                    className="w-full resize-none"
                />
                <div className="flex justify-end">
                    <span className="text-muted-foreground text-xs">{values.notes.length}/500</span>
                </div>
            </div>

            {/* Flags */}
            <div className="flex items-center gap-6 pt-1">
                <label className={cn('flex items-center gap-2.5 cursor-pointer select-none', disabled && 'cursor-not-allowed opacity-50')}>
                    <div className="relative">
                        <input
                            type="checkbox"
                            checked={values.is_active}
                            onChange={(e) => set({ is_active: e.target.checked })}
                            disabled={disabled}
                            className="sr-only"
                        />
                        <div className={cn('w-9 h-5 rounded-full transition-colors', values.is_active ? 'bg-primary' : 'bg-muted')} />
                        <div className={cn('absolute top-0.5 left-0.5 w-4 h-4 bg-bg rounded-full shadow transition-transform', values.is_active ? 'translate-x-4' : '')} />
                    </div>
                    <span className="text-sm text-text font-medium">Active</span>
                </label>

                <label className={cn('flex items-center gap-2.5 cursor-pointer select-none', disabled && 'cursor-not-allowed opacity-50')}>
                    <div className="relative">
                        <input
                            type="checkbox"
                            checked={values.is_default}
                            onChange={(e) => set({ is_default: e.target.checked })}
                            disabled={disabled}
                            className="sr-only"
                        />
                        <div className={cn('w-9 h-5 rounded-full transition-colors', values.is_default ? 'bg-primary-light' : 'bg-muted')} />
                        <div className={cn('absolute top-0.5 left-0.5 w-4 h-4 bg-bg rounded-full shadow transition-transform', values.is_default ? 'translate-x-4' : '')} />
                    </div>
                    <span className="text-sm text-text font-medium">{t('warehouseFormPage.form.defaultForBranch')}</span>
                </label>
            </div>
        </div>
    );
}

function TypeIcon({ type, className }: { type: string; className?: string }) {
    const icons: Record<string, JSX.Element> = {
        main:    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,
        retail:  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>,
        kitchen: <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M19 4a1 1 0 0 0-2 0v6h-1V4a1 1 0 0 0-2 0v6a4 4 0 0 0 3 3.87V21a1 1 0 0 0 2 0v-7.13A4 4 0 0 0 22 10V4h-3z"/><path d="M5 3a2 2 0 0 0-2 2v4a4 4 0 0 0 3 3.87V21a1 1 0 0 0 2 0V12.87A4 4 0 0 0 11 9V5a2 2 0 0 0-2-2H5z"/></svg>,
        freezer: <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><line x1="12" y1="2" x2="12" y2="22"/><path d="m20 10-8-8-8 8"/><path d="m20 14-8 8-8-8"/><line x1="2" y1="12" x2="22" y2="12"/><path d="m6 6-4 4 4 4"/><path d="m18 6 4 4-4 4"/></svg>,
        damaged: <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="m10.29 3.86-7 12.14A2 2 0 0 0 5 19h14a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>,
        transit: <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><rect x="1" y="3" width="15" height="13" rx="1"/><path d="m16 8 4 0 3 3 0 5 -7 0"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>,
        returns: <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3.34"/></svg>,
    };
    return icons[type] ?? icons.main;
}
