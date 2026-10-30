import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Package, ShoppingCart, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatPrice } from './StorefrontProductCard';
import { StarRating } from './StarRating';

export interface QuickViewProduct {
    id: string;
    name: string;
    price: number;
    old_price?: number;
    image: string | null;
    images: { url: string }[];
    category: { name: string } | null;
    unit: string;
    rating?: number;
}

interface Props {
    product: QuickViewProduct;
    currency: string;
    vendorSlug: string;
    onClose: () => void;
    onAdd: () => void;
}

export function StorefrontQuickViewModal({ product, currency, vendorSlug, onClose, onAdd }: Props) {
    const { t, i18n } = useTranslation();
    const img = product.images[0]?.url ?? product.image;
    const discount = product.old_price && product.old_price > product.price
        ? Math.round((1 - product.price / product.old_price) * 100)
        : null;
    const isRtl = i18n.dir() === 'rtl';

    // Lock body scroll while modal is open
    useEffect(() => {
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, []);

    // Close on Escape
    useEffect(() => {
        const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [onClose]);

    const handleAdd = () => { onAdd(); onClose(); };

    return createPortal(
        <AnimatePresence>
            <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">

                {/* Backdrop */}
                <motion.div
                    key="backdrop"
                    className="absolute inset-0 bg-text/60 backdrop-blur-sm"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    onClick={onClose}
                />

                {/* Panel */}
                <motion.div
                    key="panel"
                    className="relative z-10 w-full max-w-2xl overflow-hidden rounded-3xl bg-card shadow-2xl border border-primary-border"
                    initial={{ opacity: 0, scale: 0.95, y: 16 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 16 }}
                    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                >
                    {/* Close */}
                    <button
                        type="button"
                        onClick={onClose}
                        className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-primary-border bg-card text-muted-foreground transition-all duration-200 hover:bg-primary-bg hover:text-text active:scale-90"
                    >
                        <X className="h-4 w-4" />
                    </button>

                    <div className="flex flex-col sm:flex-row">

                        {/* Image */}
                        <div className="relative w-full shrink-0 overflow-hidden bg-primary-bg sm:w-64">
                            <div className="aspect-[4/5] sm:aspect-auto sm:h-full">
                                {img ? (
                                    <img
                                        src={img}
                                        alt={product.name}
                                        className="h-full w-full object-cover"
                                    />
                                ) : (
                                    <div className="flex h-full min-h-[200px] w-full items-center justify-center">
                                        <Package className="h-16 w-16 text-muted-foreground opacity-20" />
                                    </div>
                                )}
                            </div>

                            {/* Discount badge */}
                            {discount && (
                                <span className="absolute start-3 top-3 rounded-full bg-primary px-2.5 py-1 text-xs font-bold text-primary-foreground shadow-sm">
                                    -{discount}%
                                </span>
                            )}
                        </div>

                        {/* Details */}
                        <div className="flex flex-1 flex-col gap-4 p-6">
                            {product.category && (
                                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                                    {product.category.name}
                                </p>
                            )}

                            <h2 className="text-xl font-bold leading-snug text-text">{product.name}</h2>

                            {product.rating !== undefined && (
                                <div className="flex items-center gap-2">
                                    <StarRating rating={product.rating} />
                                    <span className="text-xs text-muted-foreground">{product.rating.toFixed(1)}</span>
                                </div>
                            )}

                            {/* Price */}
                            <div className="flex items-baseline gap-2">
                                <span className="text-2xl font-extrabold text-primary">
                                    {formatPrice(product.price, currency)}
                                </span>
                                {product.old_price && product.old_price > product.price && (
                                    <span className="text-sm text-muted-foreground line-through">
                                        {formatPrice(product.old_price, currency)}
                                    </span>
                                )}
                            </div>

                            {/* Unit */}
                            <p className="text-xs text-muted-foreground">{t('storefront.productDetail.perUnit', { unit: product.unit })}</p>

                            {/* Actions */}
                            <div className="mt-auto flex flex-col gap-2.5 pt-2">
                                <button
                                    type="button"
                                    onClick={handleAdd}
                                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-sm transition-all duration-200 hover:bg-primary-hover hover:shadow-md active:scale-[0.98]"
                                >
                                    <ShoppingCart className="h-4 w-4" />
                                    {t('storefront.productCard.addToCart')}
                                </button>
                                <Link
                                    to={`/store/${vendorSlug}/products/${product.id}`}
                                    onClick={onClose}
                                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-primary-border bg-bg px-6 py-3 text-sm font-semibold text-text transition-all duration-200 hover:bg-primary-bg"
                                >
                                    {t('storefront.quickView.viewFullDetails')} <ArrowRight className={`h-3.5 w-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                                </Link>
                            </div>
                        </div>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>,
        document.body
    );
}
