import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Package, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { Button } from '@/components/ui/button';

export interface AddProductCategory {
    id: string;
    name: string;
}

interface AddProductModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    categories: AddProductCategory[];
    onCreated?: () => void;
}

function parseApiErrors(err: unknown): Record<string, string> {
    const resp = (err as { response?: { data?: { errors?: Record<string, string[]>; message?: string } } })?.response
        ?.data;
    if (!resp?.errors) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(resp.errors)) {
        if (Array.isArray(v) && v[0]) out[k] = v[0];
    }
    return out;
}

export function AddProductModal({ open, onOpenChange, categories, onCreated }: AddProductModalProps) {
    const { t } = useTranslation();
    const queryClient = useQueryClient();

    const [name, setName] = useState('');
    const [price, setPrice] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [unit, setUnit] = useState('');
    const [trackStock, setTrackStock] = useState(true);
    const [isOnline, setIsOnline] = useState(false);
    const [barcode, setBarcode] = useState('');
    const [description, setDescription] = useState('');
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        setName('');
        setPrice('');
        setCategoryId('');
        setUnit('');
        setTrackStock(true);
        setIsOnline(false);
        setBarcode('');
        setDescription('');
        setImageFile(null);
        setImagePreview(null);
        setFieldErrors({});
        setFormError(null);
    }, [open]);

    useEffect(() => {
        if (!imageFile) {
            setImagePreview(null);
            return;
        }
        const next = URL.createObjectURL(imageFile);
        setImagePreview(next);
        return () => URL.revokeObjectURL(next);
    }, [imageFile]);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onOpenChange(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onOpenChange]);

    const mutation = useMutation({
        mutationFn: async () => {
            const trimmed = name.trim();
            if (!trimmed) {
                setFieldErrors({ name: t('addProduct.nameRequired') });
                throw new Error('validation');
            }
            const priceNum = Number.parseFloat(price);
            if (Number.isNaN(priceNum) || priceNum <= 0) {
                setFieldErrors({ price: t('addProduct.priceRequired') });
                throw new Error('validation');
            }

            const body = new FormData();
            body.append('name', trimmed);
            body.append('price', String(priceNum));
            body.append('track_stock', trackStock ? '1' : '0');
            body.append('is_online', isOnline ? '1' : '0');
            body.append('is_published', isOnline ? '1' : '0');
            if (categoryId) body.append('category_id', categoryId);
            if (unit.trim()) body.append('unit', unit.trim());
            if (barcode.trim()) body.append('barcode', barcode.trim());
            if (description.trim()) body.append('description', description.trim());
            if (imageFile) body.append('image', imageFile);

            const { data } = await api.post('/products', body, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            return data;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['products'] });
            onOpenChange(false);
            onCreated?.();
        },
        onError: (err) => {
            if ((err as Error)?.message === 'validation') return;
            const apiErrs = parseApiErrors(err);
            if (Object.keys(apiErrs).length) {
                setFieldErrors(apiErrs);
                return;
            }
            const msg =
                (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
                t('addProduct.couldNotCreate');
            setFormError(msg);
        },
    });

    if (!open) return null;

    return (
        <>
            <div
                className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-[1px]"
                aria-hidden
                onClick={() => !mutation.isPending && onOpenChange(false)}
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="add-product-title"
                className={cn(
                    'fixed left-1/2 top-1/2 z-[70] w-[min(100%,420px)] -translate-x-1/2 -translate-y-1/2',
                    'rounded-xl border border-primary-border bg-bg shadow-lg',
                    'flex flex-col max-h-[min(90vh,640px)]'
                )}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-3 border-b border-primary-border/40 px-5 py-4 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted shrink-0">
                            <Package className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div className="min-w-0">
                            <h2 id="add-product-title" className="text-sm font-semibold text-text">
                                {t('addProduct.title')}
                            </h2>
                            <p className="text-xs text-muted-foreground mt-0.5">{t('addProduct.subtitle')}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        disabled={mutation.isPending}
                        onClick={() => onOpenChange(false)}
                        className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-text transition-colors disabled:opacity-50"
                        aria-label="Close"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <form
                    className="flex flex-col flex-1 min-h-0"
                    onSubmit={(e) => {
                        e.preventDefault();
                        setFieldErrors({});
                        setFormError(null);
                        mutation.mutate();
                    }}
                >
                    <div className="overflow-y-auto px-5 py-4 space-y-4">
                        {formError && !Object.keys(fieldErrors).length && (
                            <p className="text-xs text-destructive">{formError}</p>
                        )}

                        <div className="space-y-1.5">
                            <label htmlFor="product-name" className="text-xs font-medium text-text">
                                {t('addProduct.labelName')} <span className="text-destructive">*</span>
                            </label>
                            <input
                                id="product-name"
                                autoComplete="off"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className={cn(
                                    'w-full h-9 rounded-md border border-primary-border bg-bg px-3 text-sm',
                                    'focus:outline-none focus:ring-1 focus:ring-ring',
                                    fieldErrors.name && 'input-error'
                                )}
                                placeholder={t('addProduct.namePlaceholder')}
                            />
                            {fieldErrors.name && (
                                <p className="form-error-text">{fieldErrors.name}</p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="product-description" className="text-xs font-medium text-text">
                                {t('addProduct.labelDescription')}
                            </label>
                            <textarea
                                id="product-description"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                className="w-full rounded-md border border-primary-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-1 focus:ring-ring"
                                rows={3}
                                placeholder={t('addProduct.descriptionPlaceholder')}
                            />
                            {fieldErrors.description && (
                                <p className="form-error-text">{fieldErrors.description}</p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="product-price" className="text-xs font-medium text-text">
                                {t('addProduct.labelPrice')} <span className="text-destructive">*</span>
                            </label>
                            <input
                                id="product-price"
                                type="number"
                                inputMode="decimal"
                                min={0}
                                step="0.01"
                                value={price}
                                onChange={(e) => setPrice(e.target.value)}
                                className={cn(
                                    'w-full h-9 rounded-md border border-primary-border bg-bg px-3 text-sm tabular-nums',
                                    'focus:outline-none focus:ring-1 focus:ring-ring',
                                    fieldErrors.price && 'input-error'
                                )}
                                placeholder="0.00"
                            />
                            {fieldErrors.price && (
                                <p className="form-error-text">{fieldErrors.price}</p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="product-category" className="text-xs font-medium text-text">
                                {t('addProduct.labelCategory')}
                            </label>
                            <select
                                id="product-category"
                                value={categoryId}
                                onChange={(e) => setCategoryId(e.target.value)}
                                className="w-full h-9 rounded-md border border-primary-border bg-bg px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                            >
                                <option value="">{t('addProduct.noCategory')}</option>
                                {categories.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </select>
                            {fieldErrors.category_id && (
                                <p className="form-error-text">{fieldErrors.category_id}</p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="product-unit" className="text-xs font-medium text-text">
                                {t('addProduct.labelUnit')}
                            </label>
                            <input
                                id="product-unit"
                                value={unit}
                                onChange={(e) => setUnit(e.target.value)}
                                className="w-full h-9 rounded-md border border-primary-border bg-bg px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                                placeholder={t('addProduct.unitPlaceholder')}
                            />
                            {fieldErrors.unit && (
                                <p className="form-error-text">{fieldErrors.unit}</p>
                            )}
                        </div>

                        <div className="flex items-center gap-2.5 pt-0.5">
                            <input
                                id="product-track-stock"
                                type="checkbox"
                                checked={trackStock}
                                onChange={(e) => setTrackStock(e.target.checked)}
                                className="h-3.5 w-3.5 rounded border-primary-border text-primary focus:ring-ring"
                            />
                            <label htmlFor="product-track-stock" className="text-sm text-text cursor-pointer">
                                {t('addProduct.labelTrackStock')}
                            </label>
                        </div>
                        {fieldErrors.track_stock && (
                            <p className="form-error-text">{fieldErrors.track_stock}</p>
                        )}

                        <div className="flex items-center gap-2.5 pt-0.5">
                            <input
                                id="product-is-online"
                                type="checkbox"
                                checked={isOnline}
                                onChange={(e) => setIsOnline(e.target.checked)}
                                className="h-3.5 w-3.5 rounded border-primary-border text-primary focus:ring-ring"
                            />
                            <label htmlFor="product-is-online" className="text-sm text-text cursor-pointer">
                                {t('addProduct.labelShowInStore')}
                            </label>
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="product-barcode" className="text-xs font-medium text-text">
                                {t('addProduct.labelBarcode')} <span className="text-muted-foreground font-normal">{t('addProduct.barcodeOptional')}</span>
                            </label>
                            <input
                                id="product-barcode"
                                value={barcode}
                                onChange={(e) => setBarcode(e.target.value)}
                                className={cn(
                                    'w-full h-9 rounded-md border border-primary-border bg-bg px-3 text-sm font-mono',
                                    'focus:outline-none focus:ring-1 focus:ring-ring',
                                    fieldErrors.barcode && 'input-error'
                                )}
                                placeholder={t('addProduct.barcodePlaceholder')}
                            />
                            {fieldErrors.barcode && (
                                <p className="form-error-text">{fieldErrors.barcode}</p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="product-image" className="text-xs font-medium text-text">
                                {t('addProduct.labelImage')}
                            </label>
                            <input
                                id="product-image"
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                                className="w-full rounded-md border border-primary-border bg-bg px-3 py-2 text-sm text-text"
                            />
                            <div className="h-16 w-16 rounded-md border border-primary-border bg-card overflow-hidden">
                                {imagePreview ? (
                                    <img src={imagePreview} alt="" className="h-full w-full object-cover" />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center text-[10px] text-muted-foreground">
                                        {t('addProduct.imagePlaceholder')}
                                    </div>
                                )}
                            </div>
                            {fieldErrors.image && (
                                <p className="text-[11px] text-destructive">{fieldErrors.image}</p>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-primary-border/40 px-5 py-4 shrink-0">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={mutation.isPending}
                            onClick={() => onOpenChange(false)}
                        >
                            {t('common.cancel')}
                        </Button>
                        <Button type="submit" size="sm" disabled={mutation.isPending}>
                            {mutation.isPending ? (
                                <>
                                    <Loader2 className="size-3.5 animate-spin" />
                                    {t('addProduct.saving')}
                                </>
                            ) : (
                                t('addProduct.createProduct')
                            )}
                        </Button>
                    </div>
                </form>
            </div>
        </>
    );
}
