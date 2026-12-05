import { Link, useOutletContext, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
    ArrowRight, CheckCircle2, Clock, MapPin, Package,
    RefreshCw, ShoppingBag, XCircle,
} from 'lucide-react';
import storefrontApi from '@/services/storefrontApi';
import { formatPrice } from './components/StorefrontProductCard';

// ── Types ──────────────────────────────────────────────────────────────────────

type Fulfillment = 'preparing' | 'ready' | 'completed' | 'cancelled';

interface TrackingOrder {
    reference: string;
    status: string;
    fulfillment: Fulfillment;
    total: number;
    customer_name: string | null;
    shipping_address: string | null;
    items: { name: string; qty: number; price: number; total: number }[];
    created_at: string;
}

// ── Timeline config ────────────────────────────────────────────────────────────

const STEPS: { key: Fulfillment; labelKey: string; descKey: string }[] = [
    { key: 'preparing', labelKey: 'storefront.orderTracking.steps.received.label', descKey: 'storefront.orderTracking.steps.received.desc' },
    { key: 'ready',     labelKey: 'storefront.orderTracking.steps.ready.label', descKey: 'storefront.orderTracking.steps.ready.desc' },
    { key: 'completed', labelKey: 'storefront.orderTracking.steps.completed.label', descKey: 'storefront.orderTracking.steps.completed.desc' },
];

const STEP_INDEX: Partial<Record<Fulfillment, number>> = {
    preparing: 0,
    ready: 1,
    completed: 2,
};

// ── Page ───────────────────────────────────────────────────────────────────────

export default function StorefrontOrderTrackingPage() {
    const { t, i18n } = useTranslation();
    const { vendorSlug, reference } = useParams<{ vendorSlug: string; reference: string }>();
    const { vendor } = useOutletContext<{ vendor: { currency: string } | undefined }>();
    const currency = vendor?.currency ?? 'USD';

    const { data, isLoading, isError, dataUpdatedAt } = useQuery<TrackingOrder>({
        queryKey: ['sf-order-track', vendorSlug, reference],
        queryFn: () =>
            storefrontApi
                .get(`/store/${vendorSlug}/orders/${reference}`)
                .then((r) => r.data.data as TrackingOrder),
        enabled: !!vendorSlug && !!reference,
        staleTime: 0,
        refetchInterval: 15_000,   // auto-refresh every 15 s
    });

    // ── Loading skeleton ──
    if (isLoading) {
        return (
            <div className="mx-auto max-w-2xl animate-pulse px-4 py-16 space-y-5">
                <div className="h-7 w-48 rounded-xl bg-primary-bg" />
                <div className="h-4 w-32 rounded-lg bg-primary-bg" />
                <div className="mt-4 h-28 rounded-2xl bg-primary-bg" />
                <div className="h-40 rounded-2xl bg-primary-bg" />
            </div>
        );
    }

    // ── Not found ──
    if (isError || !data) {
        return (
            <div className="mx-auto max-w-2xl px-4 py-24 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-bg">
                    <Package className="h-8 w-8 text-muted-foreground opacity-40" />
                </div>
                <p className="text-lg font-bold text-text">{t('storefront.orderTracking.notFoundTitle')}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                    {t('storefront.orderTracking.notFoundDescription')}
                </p>
                <Link
                    to={`/store/${vendorSlug}/products`}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-all duration-200 hover:bg-primary-hover"
                >
                    {t('storefront.cartDrawer.continueShopping')} <ArrowRight className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                </Link>
            </div>
        );
    }

    const isCancelled = data.fulfillment === 'cancelled' || data.status === 'cancelled';
    const currentStep = isCancelled ? -1 : (STEP_INDEX[data.fulfillment] ?? 0);
    const updatedTime = new Date(dataUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const isRtl = i18n.dir() === 'rtl';

    return (
        <div className="mx-auto max-w-2xl px-4 sm:px-6 py-10 space-y-5">

            {/* ── Header ── */}
            <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
            >
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-text">{t('storefront.orderTracking.title')}</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            {t('storefront.orderTracking.reference')}:&nbsp;
                            <span className="font-mono font-semibold text-text">{data.reference}</span>
                        </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                            <RefreshCw className="h-3 w-3 animate-[spin_3s_linear_infinite] opacity-50" />
                            {t('storefront.orderTracking.autoRefreshing')}
                        </div>
                        <p className="text-[10px] text-muted-foreground">{t('storefront.orderTracking.lastUpdated', { time: updatedTime })}</p>
                    </div>
                </div>
            </motion.div>

            {/* ── Timeline ── */}
            <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.1 }}
                className="overflow-hidden rounded-2xl border border-primary-border bg-card p-6 shadow-sm"
            >
                <p className="mb-5 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    {t('storefront.orderTracking.status')}
                </p>

                {isCancelled ? (
                    <CancelledBanner />
                ) : (
                    <Timeline currentStep={currentStep} />
                )}
            </motion.div>

            {/* ── Items ── */}
            <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.2 }}
                className="overflow-hidden rounded-2xl border border-primary-border bg-card shadow-sm"
            >
                <div className="border-b border-primary-border px-5 py-3.5">
                    <p className="text-sm font-bold text-text">
                        {t('storefront.orderTracking.orderItems')}
                        <span className="ml-1.5 font-normal text-muted-foreground">
                            ({data.items.length})
                        </span>
                    </p>
                </div>
                <div className="divide-y divide-primary-border">
                    {data.items.map((item, i) => (
                        <div key={i} className="flex items-center justify-between gap-4 px-5 py-3.5">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-text">{item.name}</p>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    {formatPrice(item.price, currency)} × {item.qty}
                                </p>
                            </div>
                            <p className="shrink-0 text-sm font-bold text-text">
                                {formatPrice(item.total, currency)}
                            </p>
                        </div>
                    ))}
                </div>
                <div className="flex items-center justify-between border-t border-primary-border bg-primary-bg px-5 py-4">
                    <span className="font-semibold text-text">{t('storefront.cartDrawer.total')}</span>
                    <span className="text-lg font-extrabold text-primary">
                        {formatPrice(data.total, currency)}
                    </span>
                </div>
            </motion.div>

            {/* ── Delivery info ── */}
            {(data.customer_name || data.shipping_address) && (
                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: 0.3 }}
                    className="rounded-2xl border border-primary-border bg-card p-5 shadow-sm space-y-3"
                >
                    <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                        {t('storefront.orderTracking.deliveryDetails')}
                    </p>
                    {data.customer_name && (
                        <div className="flex items-center gap-2.5 text-sm text-text">
                            <ShoppingBag className="h-4 w-4 shrink-0 text-muted-foreground" />
                            {data.customer_name}
                        </div>
                    )}
                    {data.shipping_address && (
                        <div className="flex items-start gap-2.5 text-sm text-text">
                            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                            <span className="whitespace-pre-line text-xs">{data.shipping_address}</span>
                        </div>
                    )}
                </motion.div>
            )}

            {/* ── Notice ── */}
            <div className="flex items-center gap-2 rounded-xl border border-primary-border bg-primary-bg px-4 py-3 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5 shrink-0 text-primary" />
                {t('storefront.orderTracking.autoRefreshNotice')}
            </div>

            {/* ── CTA ── */}
            <div className="text-center">
                <Link
                    to={`/store/${vendorSlug}/products`}
                    className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-text"
                >
                    {t('storefront.cartDrawer.continueShopping')} <ArrowRight className={`h-3.5 w-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                </Link>
            </div>
        </div>
    );
}

// ── Timeline component ─────────────────────────────────────────────────────────

function Timeline({ currentStep }: { currentStep: number }) {
    const { t } = useTranslation();
    return (
        <div className="flex items-start">
            {STEPS.map((step, i) => {
                const done    = i < currentStep;
                const active  = i === currentStep;
                const pending = i > currentStep;

                return (
                    <div key={step.key} className="flex flex-1 items-start">
                        {/* Step */}
                        <div className="flex flex-col items-center">
                            {/* Circle */}
                            <div
                                className={[
                                    'relative flex h-9 w-9 items-center justify-center rounded-full border-2 transition-all duration-500',
                                    done   ? 'border-primary bg-primary'      : '',
                                    active ? 'border-primary bg-primary-bg'   : '',
                                    pending? 'border-primary-border bg-card'  : '',
                                ].join(' ')}
                            >
                                {done ? (
                                    <CheckCircle2 className="h-4 w-4 text-primary-foreground" />
                                ) : active ? (
                                    <>
                                        <span className="absolute inset-0 rounded-full bg-primary opacity-20 animate-ping" />
                                        <span className="h-3 w-3 rounded-full bg-primary" />
                                    </>
                                ) : (
                                    <span className="h-3 w-3 rounded-full bg-primary-border" />
                                )}
                            </div>

                            {/* Label */}
                            <div className="mt-2 w-20 text-center">
                                <p className={`text-xs font-semibold leading-tight ${
                                    done || active ? 'text-text' : 'text-muted-foreground'
                                }`}>
                                    {t(step.labelKey)}
                                </p>
                                <p className="mt-0.5 text-[10px] text-muted-foreground leading-tight">
                                    {t(step.descKey)}
                                </p>
                            </div>
                        </div>

                        {/* Connector line (not after last step) */}
                        {i < STEPS.length - 1 && (
                            <div className="mx-1 mt-4 flex-1">
                                <div
                                    className={`h-0.5 w-full rounded-full transition-all duration-700 ${
                                        done ? 'bg-primary' : 'bg-primary-border'
                                    }`}
                                />
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

// ── Cancelled banner ───────────────────────────────────────────────────────────

function CancelledBanner() {
    const { t } = useTranslation();
    return (
        <div className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3.5">
            <XCircle className="h-5 w-5 shrink-0 text-destructive" />
            <div>
                <p className="text-sm font-semibold text-destructive">{t('storefront.orderTracking.cancelledTitle')}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                    {t('storefront.orderTracking.cancelledDescription')}
                </p>
            </div>
        </div>
    );
}
