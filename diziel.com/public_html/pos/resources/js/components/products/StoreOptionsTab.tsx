import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, GripVertical, Plus, Save, Trash2, X } from 'lucide-react';
import api from '@/services/api';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';

// ── Types ──────────────────────────────────────────────────────────────────────

interface OptionValue {
    _key: string;       // local temp key
    id?: string;        // from server
    value: string;
    price_delta: number;
    sku_suffix: string;
    sort_order: number;
}

interface Option {
    _key: string;       // local temp key
    id?: string;        // from server
    name: string;
    type: 'select' | 'multi';
    is_required: boolean;
    sort_order: number;
    values: OptionValue[];
}

let _keyCounter = 0;
const nextKey = () => `k${++_keyCounter}`;

function emptyValue(idx: number): OptionValue {
    return { _key: nextKey(), value: '', price_delta: 0, sku_suffix: '', sort_order: idx };
}

function emptyOption(idx: number): Option {
    return {
        _key: nextKey(),
        name: '',
        type: 'select',
        is_required: true,
        sort_order: idx,
        values: [emptyValue(0)],
    };
}

function serverToLocal(data: any[]): Option[] {
    return data.map((opt) => ({
        _key: nextKey(),
        id: opt.id,
        name: opt.name,
        type: opt.type ?? 'select',
        is_required: opt.is_required,
        sort_order: opt.sort_order,
        values: (opt.values ?? []).map((v: any) => ({
            _key: nextKey(),
            id: v.id,
            value: v.value,
            price_delta: v.price_delta ?? 0,
            sku_suffix: v.sku_suffix ?? '',
            sort_order: v.sort_order,
        })),
    }));
}

// ── Component ──────────────────────────────────────────────────────────────────

interface Props {
    productId: string;
}

export function StoreOptionsTab({ productId }: Props) {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const [options, setOptions] = useState<Option[]>([]);
    const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
    const [errors, setErrors] = useState<string[]>([]);

    const { data, isLoading } = useQuery({
        queryKey: ['product-options', productId],
        queryFn: () => api.get(`/products/${productId}/options`).then((r) => r.data.data),
        staleTime: 30_000,
    });

    useEffect(() => {
        if (data) {
            const loaded = serverToLocal(data);
            setOptions(loaded);
            setExpandedKeys(new Set(loaded.map((o) => o._key)));
        }
    }, [data]);

    const saveMutation = useMutation({
        mutationFn: (payload: object) =>
            api.put(`/products/${productId}/options`, payload).then((r) => r.data),
        onSuccess: (res) => {
            qc.invalidateQueries({ queryKey: ['product-options', productId] });
            qc.invalidateQueries({ queryKey: ['products'] });
            setErrors([]);
            const updated = serverToLocal(res.data);
            setOptions(updated);
        },
        onError: (err: any) => {
            const msgs: string[] = [];
            const apiErrors = err?.response?.data?.errors ?? {};
            for (const v of Object.values(apiErrors) as string[][]) {
                msgs.push(...v);
            }
            if (!msgs.length && err?.response?.data?.message) {
                msgs.push(err.response.data.message);
            }
            setErrors(msgs);
        },
    });

    // ── Validation ─────────────────────────────────────────────────────────────

    const validate = (): string[] => {
        const errs: string[] = [];
        for (const opt of options) {
            if (!opt.name.trim()) errs.push(t('storeOptions.validation.optionNameRequired'));
            if (opt.values.length === 0) errs.push(t('storeOptions.validation.optionValueRequired', { name: opt.name || t('storeOptions.unnamed') }));
            const seen = new Set<string>();
            for (const v of opt.values) {
                if (!v.value.trim()) errs.push(t('storeOptions.validation.optionValueEmpty', { name: opt.name || t('storeOptions.unnamed') }));
                if (seen.has(v.value.toLowerCase())) errs.push(t('storeOptions.validation.optionValueDuplicate', { value: v.value, name: opt.name || t('storeOptions.unnamed') }));
                seen.add(v.value.toLowerCase());
            }
        }
        return errs;
    };

    const handleSave = () => {
        const errs = validate();
        if (errs.length) { setErrors(errs); return; }
        setErrors([]);
        saveMutation.mutate({
            options: options.map((opt, oi) => ({
                name:        opt.name.trim(),
                type:        opt.type,
                is_required: opt.is_required,
                sort_order:  oi,
                values:      opt.values.map((v, vi) => ({
                    value:       v.value.trim(),
                    price_delta: v.price_delta,
                    sku_suffix:  v.sku_suffix || null,
                    sort_order:  vi,
                })),
            })),
        });
    };

    // ── Option helpers ─────────────────────────────────────────────────────────

    const addOption = () => {
        const opt = emptyOption(options.length);
        setOptions((prev) => [...prev, opt]);
        setExpandedKeys((prev) => new Set([...prev, opt._key]));
    };

    const removeOption = (key: string) => {
        setOptions((prev) => prev.filter((o) => o._key !== key));
    };

    const updateOption = (key: string, patch: Partial<Option>) => {
        setOptions((prev) => prev.map((o) => o._key === key ? { ...o, ...patch } : o));
    };

    const moveOption = (key: string, dir: 'up' | 'down') => {
        setOptions((prev) => {
            const idx = prev.findIndex((o) => o._key === key);
            if (idx < 0) return prev;
            const next = [...prev];
            const swap = dir === 'up' ? idx - 1 : idx + 1;
            if (swap < 0 || swap >= next.length) return prev;
            [next[idx], next[swap]] = [next[swap], next[idx]];
            return next;
        });
    };

    const toggleExpand = (key: string) => {
        setExpandedKeys((prev) => {
            const next = new Set(prev);
            next.has(key) ? next.delete(key) : next.add(key);
            return next;
        });
    };

    // ── Value helpers ──────────────────────────────────────────────────────────

    const addValue = (optKey: string) => {
        setOptions((prev) => prev.map((o) => {
            if (o._key !== optKey) return o;
            return { ...o, values: [...o.values, emptyValue(o.values.length)] };
        }));
    };

    const removeValue = (optKey: string, valKey: string) => {
        setOptions((prev) => prev.map((o) => {
            if (o._key !== optKey) return o;
            return { ...o, values: o.values.filter((v) => v._key !== valKey) };
        }));
    };

    const updateValue = (optKey: string, valKey: string, patch: Partial<OptionValue>) => {
        setOptions((prev) => prev.map((o) => {
            if (o._key !== optKey) return o;
            return { ...o, values: o.values.map((v) => v._key === valKey ? { ...v, ...patch } : v) };
        }));
    };

    const moveValue = (optKey: string, valKey: string, dir: 'up' | 'down') => {
        setOptions((prev) => prev.map((o) => {
            if (o._key !== optKey) return o;
            const idx = o.values.findIndex((v) => v._key === valKey);
            if (idx < 0) return o;
            const next = [...o.values];
            const swap = dir === 'up' ? idx - 1 : idx + 1;
            if (swap < 0 || swap >= next.length) return o;
            [next[idx], next[swap]] = [next[swap], next[idx]];
            return { ...o, values: next };
        }));
    };

    // ── Render ─────────────────────────────────────────────────────────────────

    if (isLoading) {
        return (
            <div className="space-y-3 animate-pulse p-1">
                {[1, 2].map((i) => (
                    <div key={i} className="h-16 rounded-xl bg-primary-bg" />
                ))}
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* Errors */}
            {errors.length > 0 && (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 space-y-1">
                    {errors.map((e, i) => (
                        <p key={i} className="text-xs text-destructive">{e}</p>
                    ))}
                </div>
            )}

            {/* Options list */}
            {options.length === 0 && (
                <div className="rounded-xl border border-dashed border-primary-border bg-primary-bg p-8 text-center">
                    <p className="text-sm text-muted-foreground mb-3">{t('storeOptions.empty.title')}</p>
                    <p className="text-xs text-muted-foreground mb-4">
                        {t('storeOptions.empty.description')}
                    </p>
                    <Button type="button" variant="outline" size="sm" onClick={addOption}>
                        <Plus className="w-3.5 h-3.5 mr-1.5" />
                        {t('storeOptions.actions.addFirstOption')}
                    </Button>
                </div>
            )}

            {options.map((opt, oi) => {
                const expanded = expandedKeys.has(opt._key);
                return (
                    <div key={opt._key} className="rounded-xl border border-primary-border bg-card overflow-hidden">
                        {/* Option header */}
                        <div className="flex items-center gap-2 px-4 py-3 bg-primary-bg">
                            <GripVertical className="w-4 h-4 text-muted-foreground shrink-0 cursor-grab" />

                            <input
                                type="text"
                                value={opt.name}
                                onChange={(e) => updateOption(opt._key, { name: e.target.value })}
                                placeholder={t('storeOptions.placeholders.optionName')}
                                className="flex-1 bg-transparent text-sm font-semibold text-text placeholder:text-muted-foreground focus:outline-none"
                            />
                            <select
                                value={opt.type}
                                onChange={(e) => updateOption(opt._key, { type: e.target.value as 'select' | 'multi' })}
                                className="h-7 rounded-md border border-primary-border bg-bg px-2 text-[11px] text-muted-foreground focus:outline-none"
                            >
                                <option value="select">{t('storeOptions.types.single')}</option>
                                <option value="multi">{t('storeOptions.types.multi')}</option>
                            </select>

                            <label className="flex items-center gap-1.5 text-xs text-muted-foreground shrink-0 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={opt.is_required}
                                    onChange={(e) => updateOption(opt._key, { is_required: e.target.checked })}
                                    className="w-3.5 h-3.5 accent-primary"
                                />
                                {t('storeOptions.fields.required')}
                            </label>

                            <div className="flex items-center gap-1 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => moveOption(opt._key, 'up')}
                                    disabled={oi === 0}
                                    className="p-1 rounded hover:bg-card text-muted-foreground disabled:opacity-30 transition-colors"
                                >
                                    <ChevronUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => moveOption(opt._key, 'down')}
                                    disabled={oi === options.length - 1}
                                    className="p-1 rounded hover:bg-card text-muted-foreground disabled:opacity-30 transition-colors"
                                >
                                    <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => toggleExpand(opt._key)}
                                    className="p-1 rounded hover:bg-card text-muted-foreground transition-colors"
                                >
                                    {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => removeOption(opt._key)}
                                    className="p-1 rounded hover:bg-destructive/10 text-destructive transition-colors"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>

                        {/* Values */}
                        {expanded && (
                            <div className="p-4 space-y-2">
                                <div className="grid grid-cols-[1fr_120px_auto_auto] gap-2 mb-1">
                                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t('storeOptions.fields.value')}</span>
                                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t('storeOptions.fields.priceDelta')}</span>
                                    <span />
                                    <span />
                                </div>

                                {opt.values.map((val, vi) => (
                                    <div key={val._key} className="grid grid-cols-[1fr_120px_auto_auto] gap-2 items-center">
                                        <input
                                            type="text"
                                            value={val.value}
                                            onChange={(e) => updateValue(opt._key, val._key, { value: e.target.value })}
                                            placeholder={t('storeOptions.placeholders.optionValue')}
                                            className={cn(
                                                'w-full rounded-lg border px-3 py-1.5 text-sm text-text bg-bg',
                                                'placeholder:text-muted-foreground border-primary-border',
                                                'focus:outline-none focus:ring-1 focus:ring-primary transition-all'
                                            )}
                                        />
                                        <div className="relative">
                                            <span className="absolute start-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">+</span>
                                            <input
                                                type="number"
                                                value={val.price_delta}
                                                step="0.01"
                                                min="0"
                                                onChange={(e) => updateValue(opt._key, val._key, { price_delta: parseFloat(e.target.value) || 0 })}
                                                className={cn(
                                                    'w-full rounded-lg border px-3 ps-5 py-1.5 text-sm text-text bg-bg',
                                                    'border-primary-border focus:outline-none focus:ring-1 focus:ring-primary transition-all'
                                                )}
                                            />
                                        </div>
                                        <div className="flex gap-1">
                                            <button
                                                type="button"
                                                onClick={() => moveValue(opt._key, val._key, 'up')}
                                                disabled={vi === 0}
                                                className="p-1 rounded hover:bg-primary-bg text-muted-foreground disabled:opacity-30 transition-colors"
                                            >
                                                <ChevronUp className="w-3 h-3" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => moveValue(opt._key, val._key, 'down')}
                                                disabled={vi === opt.values.length - 1}
                                                className="p-1 rounded hover:bg-primary-bg text-muted-foreground disabled:opacity-30 transition-colors"
                                            >
                                                <ChevronDown className="w-3 h-3" />
                                            </button>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => removeValue(opt._key, val._key)}
                                            disabled={opt.values.length <= 1}
                                            className="p-1 rounded hover:bg-destructive/10 text-destructive disabled:opacity-30 transition-colors"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                ))}

                                <button
                                    type="button"
                                    onClick={() => addValue(opt._key)}
                                    className="mt-1 flex items-center gap-1.5 text-xs text-primary hover:text-primary font-medium transition-colors"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    {t('storeOptions.actions.addValue')}
                                </button>
                            </div>
                        )}
                    </div>
                );
            })}

            {/* Actions */}
            <div className="flex items-center gap-3 pt-1">
                <Button type="button" variant="outline" size="sm" onClick={addOption}>
                    <Plus className="w-3.5 h-3.5 mr-1.5" />
                    {t('storeOptions.actions.addOption')}
                </Button>
                <Button
                    type="button"
                    size="sm"
                    onClick={handleSave}
                    disabled={saveMutation.isPending}
                    className="ml-auto"
                >
                    <Save className="w-3.5 h-3.5 mr-1.5" />
                    {saveMutation.isPending ? t('common.saving') : t('storeOptions.actions.saveOptions')}
                </Button>
            </div>

            {saveMutation.isSuccess && (
                <p className="text-xs text-emerald-600 font-medium">{t('storeOptions.saved')}</p>
            )}
        </div>
    );
}
