import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Eye, Heart, Package, ShoppingCart } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { StarRating, pseudoRating } from './StarRating';
import { StorefrontQuickViewModal } from './StorefrontQuickViewModal';

// ── Types ──────────────────────────────────────────────────────────────────────

interface ProductBase {
    id: string;
    name: string;
    price: number;
    old_price?: number;
    image: string | null;
    images: { url: string }[];
    unit: string;
    category: { name: string } | null;
    is_featured?: boolean;
    has_required_options?: boolean;
}

interface Props {
    product: ProductBase;
    currency: string;
    vendorSlug: string;
    onAdd: () => void;
    badge?: string;
    stockLabel?: 'Low stock' | 'In stock';
}

// ── Wishlist hook (localStorage) ───────────────────────────────────────────────

function useWishlist(vendorSlug: string, productId: string) {
    const key = `wl-${vendorSlug}`;
    const [wished, setWished] = useState(() => {
        try {
            const raw = localStorage.getItem(key);
            return raw ? (JSON.parse(raw) as string[]).includes(productId) : false;
        } catch {
            return false;
        }
    });

    const toggle = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setWished((prev) => {
            const next = !prev;
            try {
                const raw = localStorage.getItem(key);
                const list: string[] = raw ? JSON.parse(raw) : [];
                const updated = next ? [...list, productId] : list.filter((id) => id !== productId);
                localStorage.setItem(key, JSON.stringify(updated));
            } catch { /* ignore */ }
            return next;
        });
    };

    return { wished, toggle };
}

// ── Card ───────────────────────────────────────────────────────────────────────

export function StorefrontProductCard({ product, currency, vendorSlug, onAdd, badge, stockLabel }: Props) {
    const { t, i18n } = useTranslation();
    const img = useMemo(() => product.images[0]?.url ?? product.image, [product.images, product.image]);
    const [imgError, setImgError] = useState(false);
    const [quickViewOpen, setQuickViewOpen] = useState(false);

    useEffect(() => { setImgError(false); }, [img]);

    const { wished, toggle: toggleWishlist } = useWishlist(vendorSlug, product.id);

    const rating = pseudoRating(product.id);
    const discount = product.old_price && product.old_price > product.price
        ? Math.round((1 - product.price / product.old_price) * 100)
        : null;
    const isRtl = i18n.dir() === 'rtl';

    const hasRequiredOptions = !!product.has_required_options;

    const handleAdd = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (hasRequiredOptions) return; // card links to product page instead
        onAdd();
    };

    const handleQuickView = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setQuickViewOpen(true);
    };

    return (
        <>
            <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-primary-border bg-card shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl">

                {/* ── Image area ── */}
                <Link
                    to={`/store/${vendorSlug}/products/${product.id}`}
                    className="relative block aspect-[4/5] overflow-hidden bg-primary-bg"
                    tabIndex={-1}
                >
                    {img && !imgError ? (
                        <img
                            src={img}
                            alt={product.name}
                            loading="lazy"
                            decoding="async"
                            onError={() => setImgError(true)}
                            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                        />
                    ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2">
                            <Package className="h-14 w-14 text-muted-foreground opacity-20" />
                            <span className="text-xs text-muted-foreground opacity-40">{t('storefront.productCard.noImage')}</span>
                        </div>
                    )}

                    {/* Badge — top left */}
                    {(badge || discount) && (
                        <div className="absolute start-3 top-3 flex flex-col gap-1.5">
                            {badge && (
                                <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider shadow-sm ${
                                    badge === 'NEW'
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-card text-text border border-primary-border'
                                }`}>
                                    {badge === 'NEW' ? t('storefront.productCard.badges.new') : badge === 'BEST SELLER' ? t('storefront.productCard.badges.bestSeller') : badge}
                                </span>
                            )}
                            {discount && (
                                <span className="rounded-full bg-primary px-2.5 py-1 text-[10px] font-bold text-primary-foreground shadow-sm">
                                    -{discount}%
                                </span>
                            )}
                        </div>
                    )}

                    {/* Wishlist — top right */}
                    <button
                        type="button"
                        onClick={toggleWishlist}
                        aria-label={wished ? t('storefront.productCard.removeFromWishlist') : t('storefront.productCard.addToWishlist')}
                        className={`absolute top-3 flex h-8 w-8 items-center justify-center rounded-full border transition-all duration-200 active:scale-90 ${isRtl ? 'left-3' : 'right-3'} ${
                            wished
                                ? 'border-primary bg-primary text-primary-foreground shadow-md'
                                : 'border-primary-border bg-card/80 text-muted-foreground backdrop-blur-sm hover:border-primary hover:text-primary opacity-0 group-hover:opacity-100'
                        }`}
                    >
                        <Heart className={`h-3.5 w-3.5 transition-all duration-200 ${wished ? 'fill-current' : ''}`} />
                    </button>

                    {/* Hover overlay — Quick view + Add to cart / Choose options */}
                    <div className="absolute inset-x-0 bottom-0 flex translate-y-full transition-transform duration-300 ease-out group-hover:translate-y-0">
                        <button
                            type="button"
                            onClick={handleQuickView}
                            className="flex flex-1 items-center justify-center gap-1.5 bg-card/90 px-3 py-3 text-xs font-semibold text-text backdrop-blur-sm transition-colors hover:bg-primary-bg border-r border-primary-border active:scale-[0.97]"
                        >
                            <Eye className="h-3.5 w-3.5 shrink-0" />
                            {t('storefront.productCard.quickView')}
                        </button>
                        {hasRequiredOptions ? (
                            <Link
                                to={`/store/${vendorSlug}/products/${product.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="flex flex-1 items-center justify-center gap-1.5 bg-primary px-3 py-3 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary-hover active:scale-[0.97]"
                            >
                                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                                {t('storefront.productCard.chooseOptions')}
                            </Link>
                        ) : (
                            <button
                                type="button"
                                onClick={handleAdd}
                                className="flex flex-1 items-center justify-center gap-1.5 bg-primary px-3 py-3 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary-hover active:scale-[0.97]"
                            >
                                <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
                                {t('storefront.productCard.addToCart')}
                            </button>
                        )}
                    </div>
                </Link>

                {/* ── Info area ── */}
                <Link
                    to={`/store/${vendorSlug}/products/${product.id}`}
                    className="flex flex-1 flex-col px-4 pb-4 pt-3"
                >
                    {product.category && (
                        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                            {product.category.name}
                        </p>
                    )}

                    <p className="flex-1 text-sm font-semibold leading-snug text-text line-clamp-2">
                        {product.name}
                    </p>

                    {/* Rating */}
                    <div className="mt-2 flex items-center gap-1.5">
                        <StarRating rating={rating} />
                        <span className="text-[10px] text-muted-foreground">{rating.toFixed(1)}</span>
                    </div>

                    {/* Price row */}
                    <div className="mt-2.5 flex items-baseline gap-2">
                        <span className="text-base font-extrabold text-primary">
                            {formatPrice(product.price, currency)}
                        </span>
                        {product.old_price && product.old_price > product.price && (
                            <span className="text-xs text-muted-foreground line-through">
                                {formatPrice(product.old_price, currency)}
                            </span>
                        )}
                        {stockLabel === 'Low stock' && (
                            <span className={`${isRtl ? 'mr-auto' : 'ml-auto'} flex items-center gap-1 text-[10px] font-medium text-primary`}>
                                <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary" />
                                {t('storefront.productCard.lowStock')}
                            </span>
                        )}
                    </div>
                </Link>
            </div>

            {/* Quick view modal */}
            {quickViewOpen && (
                <StorefrontQuickViewModal
                    product={{ ...product, rating }}
                    currency={currency}
                    vendorSlug={vendorSlug}
                    onClose={() => setQuickViewOpen(false)}
                    onAdd={onAdd}
                />
            )}
        </>
    );
}

// ── Helpers ────────────────────────────────────────────────────────────────────

export function formatPrice(price: number, currency: string): string {
    const locale = document.documentElement.lang === 'en' ? 'en' : 'ar';
    try {
        return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(price);
    } catch {
        return `${price.toFixed(2)} ${currency}`;
    }
}
