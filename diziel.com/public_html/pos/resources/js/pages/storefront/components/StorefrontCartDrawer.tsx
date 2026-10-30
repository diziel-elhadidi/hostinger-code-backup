import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Minus, Package, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStorefrontCartStore } from '@/stores/storefrontCartStore';
import { formatPrice } from './StorefrontProductCard';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    vendorSlug: string;
    currency: string;
}

export function StorefrontCartDrawer({ isOpen, onClose, vendorSlug, currency }: Props) {
    const { t, i18n } = useTranslation();
    const { items, removeItem, updateQty, total, itemCount } = useStorefrontCartStore();
    const navigate = useNavigate();
    const count = itemCount();
    const subtotal = total();
    const isRtl = i18n.dir() === 'rtl';

    const handleCheckout = () => {
        onClose();
        navigate(`/store/${vendorSlug}/checkout`);
    };

    const handleContinue = () => {
        onClose();
        navigate(`/store/${vendorSlug}/products`);
    };

    return createPortal(
        <AnimatePresence>
            {isOpen && (
                <div className={`fixed inset-0 z-[9998] flex ${isRtl ? 'justify-start' : 'justify-end'}`}>

                    {/* Backdrop */}
                    <motion.div
                        key="cart-backdrop"
                        className="absolute inset-0 bg-text/50 backdrop-blur-sm"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        onClick={onClose}
                    />

                    {/* Drawer panel */}
                    <motion.div
                        key="cart-panel"
                        className={`relative z-10 flex h-full w-[min(420px,92vw)] flex-col bg-card shadow-2xl ${isRtl ? 'border-r border-primary-border' : 'border-l border-primary-border'}`}
                        initial={{ x: isRtl ? '-100%' : '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: isRtl ? '-100%' : '100%' }}
                        transition={{ type: 'spring', damping: 30, stiffness: 300 }}
                    >

                        {/* ── Header ── */}
                        <div className="flex items-center justify-between border-b border-primary-border px-5 py-4 shrink-0">
                            <div className="flex items-center gap-2.5">
                                <ShoppingBag className="h-5 w-5 text-primary" />
                                <span className="font-bold text-text text-base">{t('storefront.cartDrawer.title')}</span>
                                {count > 0 && (
                                    <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                                        {count}
                                    </span>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                className="flex h-8 w-8 items-center justify-center rounded-full border border-primary-border bg-bg text-muted-foreground transition-all duration-200 hover:bg-primary-bg hover:text-text active:scale-90"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        {/* ── Body ── */}
                        {items.length === 0 ? (
                            <EmptyState onContinue={handleContinue} />
                        ) : (
                            <>
                                {/* Items — scrollable */}
                                <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
                                    <AnimatePresence initial={false}>
                                        {items.map((item) => (
                                            <motion.div
                                                key={item.cart_key}
                                                layout
                                                initial={{ opacity: 0, y: -8 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
                                                transition={{ duration: 0.22 }}
                                                className="flex items-start gap-3 rounded-2xl border border-primary-border bg-bg p-3"
                                            >
                                                {/* Image */}
                                                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-primary-border bg-primary-bg">
                                                    {item.image ? (
                                                        <img
                                                            src={item.image}
                                                            alt={item.name}
                                                            className="h-full w-full object-cover"
                                                        />
                                                    ) : (
                                                        <div className="flex h-full w-full items-center justify-center">
                                                            <Package className="h-6 w-6 text-muted-foreground opacity-30" />
                                                        </div>
                                                    )}
                                                </div>

                                                {/* Info */}
                                                <div className="flex min-w-0 flex-1 flex-col gap-1">
                                                    <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-text">
                                                        {item.name}
                                                    </p>
                                                    {item.options?.length > 0 && (
                                                        <p className="text-[10px] text-muted-foreground truncate">
                                                            {item.options.map((o) => `${o.option_name}: ${o.value}`).join(' · ')}
                                                        </p>
                                                    )}
                                                    <p className="text-[11px] text-muted-foreground">
                                                        {t('storefront.cartDrawer.each', { price: formatPrice(item.price, currency) })}
                                                    </p>

                                                    {/* Qty controls */}
                                                    <div className="mt-1 flex items-center gap-2">
                                                        <div className="flex items-center overflow-hidden rounded-lg border border-primary-border bg-card">
                                                            <button
                                                                type="button"
                                                                onClick={() => updateQty(item.cart_key, item.quantity - 1)}
                                                                className="flex h-7 w-7 items-center justify-center text-muted-foreground transition-all duration-150 hover:bg-primary-bg hover:text-text active:scale-90"
                                                            >
                                                                <Minus className="h-3 w-3" />
                                                            </button>
                                                            <span className="min-w-[1.75rem] text-center text-[13px] font-bold text-text">
                                                                {item.quantity}
                                                            </span>
                                                            <button
                                                                type="button"
                                                                onClick={() => updateQty(item.cart_key, item.quantity + 1)}
                                                                className="flex h-7 w-7 items-center justify-center text-muted-foreground transition-all duration-150 hover:bg-primary-bg hover:text-text active:scale-90"
                                                            >
                                                                <Plus className="h-3 w-3" />
                                                            </button>
                                                        </div>

                                                        <span className="text-[13px] font-bold text-primary">
                                                            {formatPrice(item.price * item.quantity, currency)}
                                                        </span>
                                                    </div>
                                                </div>

                                                {/* Remove */}
                                                <button
                                                    type="button"
                                                    onClick={() => removeItem(item.cart_key)}
                                                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-all duration-200 hover:bg-destructive/10 hover:text-destructive active:scale-90"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            </motion.div>
                                        ))}
                                    </AnimatePresence>
                                </div>

                                {/* ── Sticky footer ── */}
                                <div className="shrink-0 border-t border-primary-border bg-card px-5 py-4 space-y-3">
                                    {/* Summary rows */}
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between text-sm">
                                            <span className="text-muted-foreground">{t('storefront.cartDrawer.subtotal')}</span>
                                            <span className="font-medium text-text">{formatPrice(subtotal, currency)}</span>
                                        </div>
                                        <div className="flex items-center justify-between border-t border-primary-border pt-2">
                                            <span className="font-semibold text-text">{t('storefront.cartDrawer.total')}</span>
                                            <span className="text-lg font-extrabold text-primary">{formatPrice(subtotal, currency)}</span>
                                        </div>
                                    </div>

                                    {/* Checkout CTA */}
                                    <button
                                        type="button"
                                        onClick={handleCheckout}
                                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-sm font-bold text-primary-foreground shadow-sm transition-all duration-200 hover:bg-primary-hover hover:shadow-md active:scale-[0.98]"
                                    >
                                        {t('storefront.cartDrawer.proceedToCheckout')}
                                        <ArrowRight className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                                    </button>

                                    <button
                                        type="button"
                                        onClick={handleContinue}
                                        className="w-full text-center text-sm text-muted-foreground transition-colors duration-200 hover:text-text"
                                    >
                                        {t('storefront.cartDrawer.continueShopping')}
                                    </button>
                                </div>
                            </>
                        )}
                    </motion.div>
                </div>
            )}
        </AnimatePresence>,
        document.body
    );
}

// ── Empty state ────────────────────────────────────────────────────────────────

function EmptyState({ onContinue }: { onContinue: () => void }) {
    const { t, i18n } = useTranslation();
    const isRtl = i18n.dir() === 'rtl';
    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 py-16 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-primary-bg">
                <ShoppingBag className="h-10 w-10 text-primary opacity-60" />
            </div>
            <div>
                <p className="text-base font-bold text-text">{t('storefront.cartDrawer.emptyTitle')}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                    {t('storefront.cartDrawer.emptyDescription')}
                </p>
            </div>
            <button
                type="button"
                onClick={onContinue}
                className="mt-2 flex items-center gap-2 rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-all duration-200 hover:bg-primary-hover active:scale-[0.97]"
            >
                {t('storefront.cartDrawer.browseProducts')}
                <ArrowRight className={`h-3.5 w-3.5 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
        </div>
    );
}
