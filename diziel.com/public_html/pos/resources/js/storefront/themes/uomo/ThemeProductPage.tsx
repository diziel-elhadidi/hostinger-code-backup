import { useState, useMemo, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShoppingCart, Package, ArrowLeft, Plus, Minus, Check } from 'lucide-react';
import storefrontApi from '@/services/storefrontApi';
import { useStorefrontTheme } from '@/storefront/ThemeContext';
import { useStorefrontCartStore, buildCartKey, type SelectedOption } from '@/stores/storefrontCartStore';
import { formatPrice } from '@/pages/storefront/components/StorefrontProductCard';
import { trackClientEventDeferred } from '@/lib/firebaseClient';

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

export default function UomoProductDetailPage() {
    const { vendorSlug, productId } = useParams<{ vendorSlug: string; productId: string }>();
    const { vendor } = useStorefrontTheme();
    const addItem = useStorefrontCartStore((s) => s.addItem);

    const [qty, setQty] = useState(1);
    const [activeImg, setActiveImg] = useState(0);
    const [added, setAdded] = useState(false);
    const [selections, setSelections] = useState<Record<string, OptionValue[]>>({});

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
            product_id: data.id,
            value: data.price,
        });
    }, [data, vendorSlug]);

    const priceDelta = useMemo(
        () => Object.values(selections).flat().reduce((sum, v) => sum + v.price_delta, 0),
        [selections]
    );
    const finalPrice = (data?.price ?? 0) + priceDelta;

    const currency = vendor?.currency ?? 'USD';
    const allImages = data ? [
        ...(data.image ? [{ id: '_main', url: data.image, alt: null }] : []),
        ...data.images,
    ].filter((img, idx, arr) => arr.findIndex((x) => x.url === img.url) === idx) : [];

    function toggleSelection(optId: string, val: OptionValue, type: 'select' | 'multi') {
        setSelections((prev) => {
            const current = prev[optId] ?? [];
            if (type === 'select') {
                const alreadySelected = current.some((v) => v.id === val.id);
                return { ...prev, [optId]: alreadySelected ? [] : [val] };
            }
            const alreadySelected = current.some((v) => v.id === val.id);
            return {
                ...prev,
                [optId]: alreadySelected
                    ? current.filter((v) => v.id !== val.id)
                    : [...current, val],
            };
        });
    }

    function canAdd(): boolean {
        if (!data) return false;
        return data.options
            .filter((o) => o.is_required)
            .every((o) => (selections[o.id]?.length ?? 0) > 0);
    }

    function handleAdd() {
        if (!data || !canAdd()) return;
        const selectedOptions: SelectedOption[] = Object.entries(selections).flatMap(
            ([optId, vals]) =>
                vals.map((v) => ({
                    option_id: optId,
                    option_value_id: v.id,
                    name: data.options.find((o) => o.id === optId)?.name ?? '',
                    value: v.value,
                    price_delta: v.price_delta,
                }))
        );
        const cartKey = buildCartKey(
            data.id,
            selectedOptions.map((o) => o.option_value_id),
            null
        );
        for (let i = 0; i < qty; i++) {
            addItem(vendorSlug!, {
                cart_key: cartKey,
                product_id: data.id,
                name: data.name,
                price: finalPrice,
                image: allImages[0]?.url ?? null,
                options: selectedOptions,
                option_value_ids: selectedOptions.map((o) => o.option_value_id),
                variant_id: null,
            });
        }
        setAdded(true);
        setTimeout(() => setAdded(false), 1800);
    }

    if (isLoading) {
        return (
            <div className="max-w-7xl mx-auto px-6 sm:px-10 py-16">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-12 lg:gap-20">
                    <div className="space-y-3">
                        <div className="aspect-[3/4] bg-primary-bg animate-pulse" />
                        <div className="grid grid-cols-4 gap-2">
                            {[0,1,2,3].map(i => <div key={i} className="aspect-square bg-primary-bg animate-pulse" />)}
                        </div>
                    </div>
                    <div className="space-y-5 pt-4">
                        <div className="h-3 bg-primary-bg animate-pulse w-1/4" />
                        <div className="h-8 bg-primary-bg animate-pulse w-3/4" />
                        <div className="h-6 bg-primary-bg animate-pulse w-1/5" />
                        <div className="h-32 bg-primary-bg animate-pulse" />
                    </div>
                </div>
            </div>
        );
    }

    if (isError || !data) {
        return (
            <div className="max-w-7xl mx-auto px-6 sm:px-10 py-32 text-center">
                <Package className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-30" />
                <p className="font-semibold text-text mb-2">Product not found</p>
                <Link
                    to={`/store/${vendorSlug}/products`}
                    className="text-sm text-primary hover:underline"
                >
                    Back to products
                </Link>
            </div>
        );
    }

    return (
        <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
            {/* Breadcrumb */}
            <Link
                to={`/store/${vendorSlug}/products`}
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-text transition-colors duration-200 mb-8"
            >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
            </Link>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-12 lg:gap-20">
                {/* ── Left: Images ── */}
                <div className="space-y-3">
                    <div className="overflow-hidden bg-primary-bg aspect-[3/4]">
                        {allImages.length > 0 ? (
                            <img
                                src={allImages[activeImg]?.url}
                                alt={allImages[activeImg]?.alt ?? data.name}
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            <div className="h-full w-full flex items-center justify-center">
                                <Package className="h-12 w-12 text-muted-foreground opacity-20" />
                            </div>
                        )}
                    </div>

                    {allImages.length > 1 && (
                        <div className="grid grid-cols-5 gap-2">
                            {allImages.map((img, i) => (
                                <button
                                    key={img.id}
                                    type="button"
                                    onClick={() => setActiveImg(i)}
                                    className={`aspect-square overflow-hidden bg-primary-bg transition-opacity duration-200 ${
                                        i === activeImg ? 'ring-1 ring-text ring-offset-1' : 'opacity-50 hover:opacity-75'
                                    }`}
                                >
                                    <img
                                        src={img.url}
                                        alt={img.alt ?? ''}
                                        className="h-full w-full object-cover"
                                    />
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* ── Right: Info ── */}
                <div className="flex flex-col">
                    {data.category && (
                        <p className="uomo-section-label mb-3 text-muted-foreground">
                            {data.category.name}
                        </p>
                    )}

                    <h1 className="uomo-brand text-3xl sm:text-4xl text-text mb-4 leading-tight">
                        {data.name}
                    </h1>

                    <p className="text-2xl font-semibold text-text mb-6">
                        {formatPrice(finalPrice, currency)}
                    </p>

                    {data.description && (
                        <p className="text-sm text-muted-foreground leading-relaxed mb-8">
                            {data.description}
                        </p>
                    )}

                    {/* Options */}
                    {data.options.map((opt) => (
                        <div key={opt.id} className="mb-6">
                            <div className="flex items-center gap-2 mb-3">
                                <p className="uomo-section-label text-text">{opt.name}</p>
                                {opt.is_required && (
                                    <span className="text-[10px] text-muted-foreground">(required)</span>
                                )}
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {opt.values.map((val) => {
                                    const isSelected = selections[opt.id]?.some((v) => v.id === val.id) ?? false;
                                    return (
                                        <button
                                            key={val.id}
                                            type="button"
                                            onClick={() => toggleSelection(opt.id, val, opt.type)}
                                            className={`px-4 py-2 text-sm border transition-colors duration-200 ${
                                                isSelected
                                                    ? 'border-text bg-text text-bg'
                                                    : 'border-primary-border text-text hover:border-text'
                                            }`}
                                        >
                                            {val.value}
                                            {val.price_delta !== 0 && (
                                                <span className="ml-1.5 text-xs opacity-60">
                                                    {val.price_delta > 0 ? '+' : ''}
                                                    {formatPrice(val.price_delta, currency)}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ))}

                    {/* Quantity */}
                    <div className="flex items-center gap-3 mb-6">
                        <p className="uomo-section-label text-text">Qty</p>
                        <div className="flex items-center border border-primary-border">
                            <button
                                type="button"
                                onClick={() => setQty((q) => Math.max(1, q - 1))}
                                className="px-3 py-2 text-text hover:bg-primary-bg transition-colors"
                            >
                                <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-10 text-center text-sm font-medium text-text">{qty}</span>
                            <button
                                type="button"
                                onClick={() => setQty((q) => q + 1)}
                                className="px-3 py-2 text-text hover:bg-primary-bg transition-colors"
                            >
                                <Plus className="h-3.5 w-3.5" />
                            </button>
                        </div>
                    </div>

                    {/* Add to cart */}
                    <button
                        type="button"
                        onClick={handleAdd}
                        disabled={!canAdd()}
                        className={`w-full flex items-center justify-center gap-3 py-4 text-sm font-bold uppercase tracking-[0.1em] transition-colors duration-200 ${
                            added
                                ? 'bg-green-600 text-white'
                                : canAdd()
                                ? 'bg-text text-bg hover:bg-primary hover:text-primary-foreground'
                                : 'bg-primary-bg text-muted-foreground cursor-not-allowed'
                        }`}
                    >
                        {added ? (
                            <>
                                <Check className="h-4 w-4" /> Added to Cart
                            </>
                        ) : (
                            <>
                                <ShoppingCart className="h-4 w-4" /> Add to Cart
                            </>
                        )}
                    </button>

                    {data.has_required_options && !canAdd() && (
                        <p className="mt-2 text-xs text-muted-foreground text-center">
                            Please select all required options above.
                        </p>
                    )}

                    {data.sku && (
                        <p className="mt-6 text-xs text-muted-foreground">
                            SKU: {data.sku}
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}
