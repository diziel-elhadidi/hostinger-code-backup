import { Link, useNavigate, useParams, useOutletContext } from 'react-router-dom';
import { Trash2, ShoppingBag, Plus, Minus, ArrowRight, Package } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useStorefrontCartStore } from '@/stores/storefrontCartStore';
import { formatPrice } from './components/StorefrontProductCard';

export default function StorefrontCartPage() {
    const { t, i18n } = useTranslation();
    const { vendorSlug } = useParams<{ vendorSlug: string }>();
    const { vendor } = useOutletContext<{ vendor: { currency: string } | undefined }>();
    const navigate = useNavigate();
    const { items, removeItem, updateQty, total } = useStorefrontCartStore();
    const currency = vendor?.currency ?? 'USD';
    const subtotal = total();
    const isRtl = i18n.dir() === 'rtl';

    if (items.length === 0) {
        return (
            <div className="max-w-2xl mx-auto px-4 py-24 text-center">
                <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-2xl bg-primary-bg">
                    <ShoppingBag className="h-10 w-10 text-primary opacity-60" />
                </div>
                <h2 className="text-xl font-bold text-text mb-2">{t('storefront.cartPage.emptyTitle')}</h2>
                <p className="text-sm text-muted-foreground mb-8">
                    {t('storefront.cartPage.emptyDescription')}
                </p>
                <Link
                    to={`/store/${vendorSlug}/products`}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-all duration-200 hover:bg-primary-hover active:scale-[0.97]"
                >
                    {t('storefront.cartPage.browseProducts')} <ArrowRight className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                </Link>
            </div>
        );
    }

    return (
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
            <h1 className="text-2xl font-bold text-text mb-6">
                {t('storefront.cartPage.title')}
                <span className={`${isRtl ? 'mr-2' : 'ml-2'} text-base font-normal text-muted-foreground`}>
                    ({t('storefront.cartPage.items', { count: items.length })})
                </span>
            </h1>

            {/* Items */}
            <div className="mb-5 overflow-hidden rounded-2xl border border-primary-border bg-card shadow-sm">
                <AnimatePresence initial={false}>
                    {items.map((item, i) => (
                        <motion.div
                            key={item.cart_key}
                            layout
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0, transition: { duration: 0.2 } }}
                            transition={{ duration: 0.22 }}
                            className={`flex items-start gap-4 px-5 py-4 transition-colors duration-200 hover:bg-primary-bg ${
                                i < items.length - 1 ? 'border-b border-primary-border' : ''
                            }`}
                        >
                            {/* Image */}
                            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-primary-border bg-primary-bg">
                                {item.image ? (
                                    <img src={item.image} alt={item.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center">
                                        <Package className="h-6 w-6 text-muted-foreground opacity-30" />
                                    </div>
                                )}
                            </div>

                            {/* Name + options + unit price */}
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-text truncate">{item.name}</p>
                                {item.options?.length > 0 && (
                                    <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                                        {item.options.map((o) => `${o.option_name}: ${o.value}`).join(' · ')}
                                    </p>
                                )}
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    {t('storefront.cartPage.each', { price: formatPrice(item.price, currency) })}
                                </p>
                            </div>

                            {/* Qty controls */}
                            <div className="flex items-center overflow-hidden rounded-xl border border-primary-border bg-card shrink-0">
                                <button
                                    type="button"
                                    onClick={() => updateQty(item.cart_key, item.quantity - 1)}
                                    className="flex h-9 w-9 items-center justify-center text-muted-foreground transition-all duration-150 hover:bg-primary-bg hover:text-text active:scale-90"
                                >
                                    <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="min-w-[2.25rem] text-center text-sm font-bold text-text">
                                    {item.quantity}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => updateQty(item.cart_key, item.quantity + 1)}
                                    className="flex h-9 w-9 items-center justify-center text-muted-foreground transition-all duration-150 hover:bg-primary-bg hover:text-text active:scale-90"
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                </button>
                            </div>

                            {/* Line total */}
                            <p className={`w-20 shrink-0 text-sm font-bold text-primary ${isRtl ? 'text-left' : 'text-right'}`}>
                                {formatPrice(item.price * item.quantity, currency)}
                            </p>

                            {/* Remove */}
                            <button
                                type="button"
                                onClick={() => removeItem(item.cart_key)}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-all duration-200 hover:bg-destructive/10 hover:text-destructive active:scale-90"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>

            {/* Summary */}
            <div className="rounded-2xl border border-primary-border bg-card p-5 shadow-sm">
                <div className="space-y-2 mb-4">
                    <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{t('storefront.cartDrawer.subtotal')}</span>
                        <span className="font-medium text-text">{formatPrice(subtotal, currency)}</span>
                    </div>
                    <div className="flex items-center justify-between border-t border-primary-border pt-3">
                        <span className="font-semibold text-text">{t('storefront.cartDrawer.total')}</span>
                        <span className="text-2xl font-extrabold text-primary">{formatPrice(subtotal, currency)}</span>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => navigate(`/store/${vendorSlug}/checkout`)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-sm font-bold text-primary-foreground shadow-sm transition-all duration-200 hover:bg-primary-hover hover:shadow-md active:scale-[0.98]"
                >
                    {t('storefront.cartDrawer.proceedToCheckout')} <ArrowRight className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                </button>
                <Link
                    to={`/store/${vendorSlug}/products`}
                    className="mt-3 block text-center text-sm text-muted-foreground transition-colors duration-200 hover:text-text"
                >
                    {t('storefront.cartDrawer.continueShopping')}
                </Link>
            </div>
        </div>
    );
}
