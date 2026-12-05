import { useParams, useOutletContext, Link } from 'react-router-dom';
import { useEffect } from 'react';
import { trackClientEventDeferred } from '@/lib/firebaseClient';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CheckCircle2, Clock, Mail, MapPin, Package, Phone } from 'lucide-react';
import storefrontApi from '@/services/storefrontApi';
import { formatPrice } from './components/StorefrontProductCard';

// ── Types ──────────────────────────────────────────────────────────────────────

interface OrderItem {
    product_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
}

interface Order {
    reference: string;
    status: string;
    customer_name: string | null;
    customer_phone: string | null;
    customer_email: string | null;
    shipping_address: string | null;
    total: number;
    items: OrderItem[];
    created_at: string;
}

// ── Status config ──────────────────────────────────────────────────────────────

const STATUS_CLASS: Record<string, string> = {
    pending: 'bg-amber-100 text-amber-700 border-amber-200',
    confirmed: 'bg-blue-100 text-blue-700 border-blue-200',
    processing: 'bg-purple-100 text-purple-700 border-purple-200',
    completed: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    cancelled: 'bg-red-100 text-red-700 border-red-200',
};

// ── Page ───────────────────────────────────────────────────────────────────────

export default function StorefrontOrderSuccessPage() {
    const { t, i18n } = useTranslation();
    const { vendorSlug, reference } = useParams<{ vendorSlug: string; reference: string }>();
    const { vendor } = useOutletContext<{ vendor: { currency: string } | undefined }>();
    const currency = vendor?.currency ?? 'USD';

    const { data, isLoading, isError } = useQuery<Order>({
        queryKey: ['sf-order', vendorSlug, reference],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/orders/${reference}`).then((r) => r.data.data),
        enabled: !!vendorSlug && !!reference,
        staleTime: 30_000,
    });

    useEffect(() => {
        if (!data || !vendorSlug) return;
        trackClientEventDeferred('purchase', {
            vendor_slug:     vendorSlug,
            value:           data.total,
            transaction_id:  data.reference,
        });
    }, [data, vendorSlug]);

    // ── Loading skeleton ──
    if (isLoading) {
        return (
            <div className="mx-auto max-w-2xl animate-pulse px-4 py-16 space-y-5">
                <div className="mx-auto h-20 w-20 rounded-full bg-primary-bg" />
                <div className="mx-auto h-8 w-1/2 rounded-xl bg-primary-bg" />
                <div className="mx-auto h-4 w-2/3 rounded-lg bg-primary-bg" />
                <div className="mt-6 h-64 rounded-2xl bg-primary-bg" />
            </div>
        );
    }

    // ── Error / not found ──
    if (isError || !data) {
        return (
            <div className="mx-auto max-w-2xl px-4 py-24 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-bg">
                    <Package className="h-8 w-8 text-muted-foreground opacity-40" />
                </div>
                <p className="text-lg font-bold text-text">{t('storefront.orderSuccess.notFoundTitle')}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                    {t('storefront.orderSuccess.notFoundDescription')}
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

    const statusKey = data.status?.toLowerCase() ?? 'pending';
    const isRtl = i18n.dir() === 'rtl';

    return (
        <div className="mx-auto max-w-2xl px-4 sm:px-6 py-12">

            {/* ── Celebration header ── */}
            <div className="mb-8 text-center">
                <motion.div
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', damping: 14, stiffness: 200, delay: 0.05 }}
                    className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-primary-bg"
                >
                    <CheckCircle2 className="h-11 w-11 text-primary" />
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: 0.2 }}
                >
                    <h1 className="text-3xl font-extrabold text-text">{t('storefront.orderSuccess.title')}</h1>
                    <p className="mt-2 text-muted-foreground">
                        {data.customer_name
                            ? t('storefront.orderSuccess.thankYouWithName', { name: data.customer_name })
                            : t('storefront.orderSuccess.thankYou')}
                    </p>
                </motion.div>
            </div>

            {/* ── Order card ── */}
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.3 }}
                className="overflow-hidden rounded-2xl border border-primary-border bg-card shadow-sm"
            >
                {/* Reference + status */}
                <div className="flex items-center justify-between gap-4 border-b border-primary-border px-6 py-4">
                    <div>
                        <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                            {t('storefront.orderSuccess.orderReference')}
                        </p>
                        <p className="font-mono text-sm font-bold text-text">{data.reference}</p>
                    </div>
                    <span
                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                            STATUS_CLASS[statusKey] ?? 'border-primary-border bg-primary-bg text-text'
                        }`}
                    >
                        {t(`storefront.orderSuccess.status.${statusKey}`, { defaultValue: data.status })}
                    </span>
                </div>

                {/* Info banner */}
                <div className="flex items-center gap-2 border-b border-primary-border bg-primary-bg px-6 py-3 text-xs text-muted-foreground">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-primary" />
                    <span>{t('storefront.orderSuccess.keepReferenceHint')}</span>
                </div>

                {/* Items */}
                <div className="divide-y divide-primary-border">
                    {data.items.map((item) => (
                        <div key={item.product_id} className="flex items-center justify-between gap-4 px-6 py-3.5">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-text">{item.name}</p>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    {formatPrice(item.unit_price, currency)} × {item.quantity}
                                </p>
                            </div>
                            <p className="shrink-0 text-sm font-bold text-text">
                                {formatPrice(item.line_total, currency)}
                            </p>
                        </div>
                    ))}
                </div>

                {/* Total */}
                <div className="flex items-center justify-between border-t border-primary-border bg-primary-bg px-6 py-4">
                    <span className="font-semibold text-text">{t('storefront.orderSuccess.orderTotal')}</span>
                    <span className="text-xl font-extrabold text-primary">
                        {formatPrice(data.total, currency)}
                    </span>
                </div>

                {/* Customer info */}
                {(data.customer_phone || data.customer_email || data.shipping_address) && (
                    <div className="space-y-2.5 border-t border-primary-border px-6 py-4">
                        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                            {t('storefront.orderTracking.deliveryDetails')}
                        </p>
                        {data.customer_phone && (
                            <InfoRow icon={Phone} value={data.customer_phone} />
                        )}
                        {data.customer_email && (
                            <InfoRow icon={Mail} value={data.customer_email} />
                        )}
                        {data.shipping_address && (
                            <InfoRow icon={MapPin} value={data.shipping_address} multiline />
                        )}
                    </div>
                )}
            </motion.div>

            {/* ── CTAs ── */}
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.4, delay: 0.5 }}
                className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center"
            >
                <Link
                    to={`/store/${vendorSlug}/products`}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-8 py-3.5 text-sm font-bold text-primary-foreground shadow-md transition-all duration-200 hover:bg-primary-hover hover:shadow-lg active:scale-[0.98] sm:w-auto"
                >
                    {t('storefront.cartDrawer.continueShopping')} <ArrowRight className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                </Link>
                <Link
                    to={`/store/${vendorSlug}/order/${data.reference}`}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-primary-border bg-card px-8 py-3.5 text-sm font-semibold text-text transition-all duration-200 hover:bg-primary-bg sm:w-auto"
                >
                    {t('storefront.orderSuccess.trackOrder')}
                </Link>
            </motion.div>
        </div>
    );
}

// ── Sub-component ──────────────────────────────────────────────────────────────

function InfoRow({
    icon: Icon,
    value,
    multiline,
}: {
    icon: React.ElementType;
    value: string;
    multiline?: boolean;
}) {
    return (
        <div className={`flex gap-2.5 text-sm text-text ${multiline ? 'items-start' : 'items-center'}`}>
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span className={multiline ? 'whitespace-pre-line text-xs' : ''}>{value}</span>
        </div>
    );
}
