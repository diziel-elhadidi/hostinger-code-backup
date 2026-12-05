import { useState, useMemo, useEffect } from 'react';
import { trackClientEventDeferred } from '@/lib/firebaseClient';
import { useParams, useOutletContext, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShoppingCart, Package, ArrowLeft, Plus, Minus, Check, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import storefrontApi from '@/services/storefrontApi';
import { useStorefrontCartStore, buildCartKey, type SelectedOption } from '@/stores/storefrontCartStore';
import { formatPrice } from './components/StorefrontProductCard';
import { useStorefrontTheme } from '@/storefront/ThemeContext';

// ── Types ──────────────────────────────────────────────────────────────────────

interface OptionValue {
    id: string;
    value: string;
    price_delta: number;
}

interface ProductOption {
    id: string;
    name: string;
    type: 'select' | 'multi';
    is_required: boolean;
    values: OptionValue[];
}

interface Product {
    id: string;
    name: string;
    price: number;
    description: string | null;
    sku: string | null;
    unit: string;
    image: string | null;
    images: { id: string; url: string; alt: string | null }[];
    category: { id: string; name: string } | null;
    options: ProductOption[];
    has_required_options: boolean;
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function StorefrontProductDetailPage() {
    const { t, i18n } = useTranslation();
    const { vendorSlug, productId } = useParams<{ vendorSlug: string; productId: string }>();
    const { vendor } = useOutletContext<{ vendor: { currency: string } | undefined }>();
    const addItem = useStorefrontCartStore((s) => s.addItem);
    const { components } = useStorefrontTheme();
    if (components?.ProductDetailPage) return <components.ProductDetailPage />;

    const [qty, setQty] = useState(1);
    const [activeImg, setActiveImg] = useState(0);
    const [added, setAdded] = useState(false);
    // Map: option_id → selected OptionValues
    const [selections, setSelections] = useState<Record<string, OptionValue[]>>({});
    const isRtl = i18n.dir() === 'rtl';

    const { data, isLoading, isError } = useQuery<Product>({
        queryKey: ['sf-product', vendorSlug, productId],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/products/${productId}`).then((r) => r.data.data),
        enabled: !!vendorSlug && !!productId,
        staleTime: 60_000,
    });

    useEffect(() => {
        if (!data || !vendorSlug) return;
        trackClientEventDeferred('product_viewed', {
            vendor_slug: vendorSlug,
            product_id:  data.id,
            value:       data.price,
        });
    }, [data, vendorSlug]);

    // Computed: total price delta from selections
    const priceDelta = useMemo(
        () => Object.values(selections).flat().reduce((sum, v) => sum + v.price_delta, 0),
        [selections]
    );

    const finalPrice = (data?.price ?? 0) + priceDelta;

    // Are all required options selected?
    const allRequiredSelected = useMemo(() => {
        if (!data?.options?.length) return true;
        return data.options
            .filter((o) => o.is_required)
            .every((o) => (selections[o.id]?.length ?? 0) > 0);
    }, [data, selections]);

    const handleSelect = (option: ProductOption, value: OptionValue) => {
        setSelections((prev) => {
            const current = prev[option.id] ?? [];

            if (option.type === 'multi') {
                const exists = current.some((v) => v.id === value.id);
                if (exists) {
                    const nextValues = current.filter((v) => v.id !== value.id);
                    if (nextValues.length === 0 && option.is_required) {
                        return prev;
                    }
                    const next = { ...prev };
                    if (nextValues.length) next[option.id] = nextValues;
                    else delete next[option.id];
                    return next;
                }
                return { ...prev, [option.id]: [...current, value] };
            }

            // single select
            const selected = current[0];
            if (selected?.id === value.id) {
                if (!option.is_required) {
                    const next = { ...prev };
                    delete next[option.id];
                    return next;
                }
                return prev;
            }
            return { ...prev, [option.id]: [value] };
        });
    };

    const handleAdd = () => {
        if (!data || !allRequiredSelected) return;

        const optionValueIds = Object.values(selections).flat().map((v) => v.id);
        const selectedOptions: SelectedOption[] = (data.options ?? [])
            .flatMap((o) => (selections[o.id] ?? []).map((v) => ({
                option_id:   o.id,
                option_name: o.name,
                value_id:    v.id,
                value:       v.value,
                price_delta: v.price_delta,
            })));

        const cartKey = buildCartKey(data.id, optionValueIds, null);

        for (let i = 0; i < qty; i++) {
            addItem(vendorSlug!, {
                cart_key:         cartKey,
                product_id:       data.id,
                name:             data.name,
                price:            finalPrice,
                image:            data.images[0]?.url ?? data.image,
                options:          selectedOptions,
                option_value_ids: optionValueIds,
                variant_id:       null,
            });
        }
        trackClientEventDeferred('add_to_cart', {
            vendor_slug: vendorSlug!,
            product_id:  data.id,
            value:       finalPrice * qty,
        });
        setAdded(true);
        setTimeout(() => setAdded(false), 2000);
    };

    if (isLoading) {
        return (
            <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 animate-pulse">
                <div className="h-4 bg-primary-bg rounded w-24 mb-6" />
                <div className="grid md:grid-cols-2 gap-10">
                    <div className="aspect-square bg-primary-bg rounded-2xl" />
                    <div className="space-y-4">
                        <div className="h-4 bg-primary-bg rounded w-1/4" />
                        <div className="h-8 bg-primary-bg rounded w-3/4" />
                        <div className="h-10 bg-primary-bg rounded w-1/3" />
                        <div className="h-24 bg-primary-bg rounded" />
                        <div className="h-12 bg-primary-bg rounded" />
                    </div>
                </div>
            </div>
        );
    }

    if (isError || !data) {
        return (
            <div className="max-w-5xl mx-auto px-4 py-24 text-center">
                <Package className="w-12 h-12 mx-auto text-muted-foreground opacity-40 mb-4" />
                <p className="text-lg font-semibold text-text">{t('storefront.productDetail.notFoundTitle')}</p>
                <Link to={`/store/${vendorSlug}/products`} className="text-sm text-primary underline mt-4 block">
                    {t('storefront.productDetail.backToProducts')}
                </Link>
            </div>
        );
    }

    const images = data.images.length > 0
        ? data.images
        : data.image ? [{ id: '0', url: data.image, alt: data.name }] : [];

    const currency = vendor?.currency ?? 'USD';

    return (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
            <Link
                to={`/store/${vendorSlug}/products`}
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-text mb-6 transition-colors duration-200"
            >
                <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} /> {t('storefront.productDetail.backToProducts')}
            </Link>

            <div className="grid md:grid-cols-2 gap-10">
                {/* ── Images ── */}
                <div>
                    <div className="aspect-square rounded-2xl overflow-hidden bg-primary-bg border border-primary-border mb-3">
                        {images.length > 0 ? (
                            <img
                                src={images[activeImg]?.url}
                                alt={images[activeImg]?.alt ?? data.name}
                                className="w-full h-full object-cover"
                            />
                        ) : (
                            <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                                <Package className="w-20 h-20 opacity-20" />
                            </div>
                        )}
                    </div>
                    {images.length > 1 && (
                        <div className="flex gap-2 flex-wrap">
                            {images.map((img, i) => (
                                <button
                                    key={img.id}
                                    onClick={() => setActiveImg(i)}
                                    className={`w-16 h-16 rounded-xl overflow-hidden border-2 transition-all duration-200 ${
                                        i === activeImg
                                            ? 'border-primary shadow-md'
                                            : 'border-primary-border hover:border-primary opacity-70 hover:opacity-100'
                                    }`}
                                >
                                    <img src={img.url} alt={img.alt ?? ''} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* ── Info ── */}
                <div className="flex flex-col gap-4">
                    {data.category && (
                        <span className="inline-flex items-center text-xs uppercase tracking-widest text-primary font-semibold bg-primary-bg px-3 py-1 rounded-full self-start">
                            {data.category.name}
                        </span>
                    )}

                    <h1 className="text-2xl sm:text-3xl font-bold text-text leading-tight">{data.name}</h1>

                    <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-bold text-primary">
                            {formatPrice(finalPrice, currency)}
                        </span>
                        {priceDelta > 0 && (
                            <span className="text-sm text-muted-foreground line-through">
                                {formatPrice(data.price, currency)}
                            </span>
                        )}
                        <span className="text-sm text-muted-foreground">{t('storefront.productDetail.perUnit', { unit: data.unit })}</span>
                    </div>

                    {data.description && (
                        <p className="text-muted-foreground leading-relaxed text-sm whitespace-pre-line bg-primary-bg rounded-xl p-4 border border-primary-border">
                            {data.description}
                        </p>
                    )}

                    {data.sku && (
                        <p className="text-xs text-muted-foreground">{t('storefront.productDetail.sku')}: <span className="font-mono">{data.sku}</span></p>
                    )}

                    {/* ── Options ── */}
                    {data.options?.length > 0 && (
                        <div className="space-y-4 border-t border-primary-border pt-4">
                            {data.options.map((option) => (
                                <OptionSelector
                                    key={option.id}
                                    option={option}
                                    selected={selections[option.id] ?? []}
                                    currency={currency}
                                    onSelect={(value) => handleSelect(option, value)}
                                />
                            ))}
                        </div>
                    )}

                    {/* Qty + Add */}
                    <div className="flex items-center gap-3 mt-2">
                        <div className="flex items-center border border-primary-border bg-card rounded-xl overflow-hidden">
                            <button
                                onClick={() => setQty((q) => Math.max(1, q - 1))}
                                className="p-3 hover:bg-primary-bg text-text transition-all duration-200 active:scale-90"
                            >
                                <Minus className="w-4 h-4" />
                            </button>
                            <span className="px-5 py-2 text-sm font-bold text-text min-w-[3rem] text-center">
                                {qty}
                            </span>
                            <button
                                onClick={() => setQty((q) => q + 1)}
                                className="p-3 hover:bg-primary-bg text-text transition-all duration-200 active:scale-90"
                            >
                                <Plus className="w-4 h-4" />
                            </button>
                        </div>
                        <button
                            onClick={handleAdd}
                            disabled={!allRequiredSelected}
                            title={!allRequiredSelected ? t('storefront.productDetail.selectRequiredOptions') : undefined}
                            className={`flex-1 flex items-center justify-center gap-2 py-3.5 rounded-xl text-primary-foreground font-semibold transition-all duration-200 shadow-sm hover:shadow-md active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed ${
                                added ? 'bg-emerald-500' : 'bg-primary hover:bg-primary-hover'
                            }`}
                        >
                            {added ? (
                                <><Check className="w-5 h-5" /> {t('storefront.productDetail.addedToCart')}</>
                            ) : (
                                <><ShoppingCart className="w-5 h-5" /> {t('storefront.productDetail.addToCart')}</>
                            )}
                        </button>
                    </div>

                    {!allRequiredSelected && data.options && (
                        <p className="text-xs text-muted-foreground text-center -mt-1">
                            {(() => {
                                const missing = data.options
                                    .filter((o) => o.is_required && (selections[o.id]?.length ?? 0) === 0)
                                    .map((o) => o.name);
                                return t('storefront.productDetail.selectOptionsToContinue', { names: missing.join(', ') });
                            })()}
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}

// ── CSS color map for known color names ───────────────────────────────────────

const COLOR_MAP: Record<string, string> = {
    black: '#111827', white: '#f9fafb', red: '#ef4444', blue: '#3b82f6',
    green: '#22c55e', yellow: '#eab308', orange: '#f97316', purple: '#a855f7',
    pink: '#ec4899', gray: '#6b7280', grey: '#6b7280', brown: '#92400e',
    navy: '#1e3a8a', beige: '#d4c5a9', cream: '#fffdd0', gold: '#d97706',
    silver: '#9ca3af', indigo: '#6366f1', teal: '#14b8a6', cyan: '#06b6d4',
    lime: '#84cc16', rose: '#f43f5e', violet: '#7c3aed',
};

function resolveColor(value: string): string | null {
    return COLOR_MAP[value.toLowerCase().trim()] ?? null;
}

function isColorOption(name: string): boolean {
    return /color|colour|col/i.test(name);
}

// ── Option Selector ────────────────────────────────────────────────────────────

function OptionSelector({
    option,
    selected,
    currency,
    onSelect,
}: {
    option: ProductOption;
    selected: OptionValue[];
    currency: string;
    onSelect: (value: OptionValue) => void;
}) {
    const { t } = useTranslation();
    const isColor  = isColorOption(option.name);
    const unselectedRequired = option.is_required && selected.length === 0;

    return (
        <div>
            {/* Label row */}
            <div className="flex items-center gap-1.5 mb-2.5">
                <span className="text-sm font-semibold text-text">{option.name}</span>
                <span className="text-[10px] text-muted-foreground">
                    {option.type === 'multi'
                        ? t('storefront.productDetail.selectionType.multi')
                        : t('storefront.productDetail.selectionType.single')}
                </span>
                {option.is_required && (
                    <span className={`text-[10px] font-bold uppercase tracking-wide ${
                        unselectedRequired ? 'text-destructive' : 'text-primary'
                    }`}>
                        *
                    </span>
                )}
                {selected.length > 0 ? (
                    <span className="ml-auto text-xs font-medium text-text bg-primary-bg border border-primary-border px-2 py-0.5 rounded-full">
                        {selected.map((v) => v.value).join(', ')}
                    </span>
                ) : option.is_required ? (
                    <span className="ml-auto text-[11px] text-muted-foreground italic">
                        {t('storefront.productDetail.selectOption', { option: option.name.toLowerCase() })}
                    </span>
                ) : null}
            </div>

            {/* Values */}
            <div className="flex flex-wrap gap-2">
                {option.values.map((v) => {
                    const isSelected = selected.some((sv) => sv.id === v.id);
                    const colorHex   = isColor ? resolveColor(v.value) : null;

                    if (colorHex) {
                        return (
                            <button
                                key={v.id}
                                type="button"
                                title={v.price_delta > 0 ? `${v.value} (+${formatPrice(v.price_delta, currency)})` : v.value}
                                onClick={() => onSelect(v)}
                                className={`relative w-9 h-9 rounded-full border-2 transition-all duration-200 active:scale-90 ${
                                    isSelected
                                        ? 'border-primary shadow-md scale-110'
                                        : 'border-primary-border hover:border-primary hover:scale-105'
                                }`}
                                style={{ backgroundColor: colorHex }}
                            >
                                {isSelected && (
                                    <span className="absolute inset-0 flex items-center justify-center">
                                        <Check className="w-4 h-4 drop-shadow-sm"
                                            style={{ color: isDark(colorHex) ? '#fff' : '#111' }}
                                        />
                                    </span>
                                )}
                            </button>
                        );
                    }

                    return (
                        <button
                            key={v.id}
                            type="button"
                            onClick={() => onSelect(v)}
                            className={`px-3 py-1.5 rounded-lg text-sm font-medium border-2 transition-all duration-200 active:scale-95 ${
                                isSelected
                                    ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                                    : unselectedRequired
                                    ? 'bg-card text-text border-primary-border/60 hover:border-primary hover:bg-primary-bg'
                                    : 'bg-card text-text border-primary-border hover:border-primary hover:bg-primary-bg'
                            }`}
                        >
                            {v.value}
                            {v.price_delta > 0 && (
                                <span className={`ml-1 text-[11px] ${isSelected ? 'opacity-80' : 'text-muted-foreground'}`}>
                                    +{formatPrice(v.price_delta, currency)}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

function isDark(hex: string): boolean {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}
