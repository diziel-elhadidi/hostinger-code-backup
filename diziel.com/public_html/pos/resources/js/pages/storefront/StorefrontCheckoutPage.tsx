import { useState, useEffect, useRef } from 'react';
import { trackClientEventDeferred } from '@/lib/firebaseClient';
import { useParams, useOutletContext, Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
    ArrowLeft, ArrowRight, Banknote, Lock, Mail, MapPin, Package,
    Phone, ShoppingBag, User, FileText, Loader2, ShieldCheck, Truck, Clock,
} from 'lucide-react';
import storefrontApi from '@/services/storefrontApi';
import { useStorefrontCartStore } from '@/stores/storefrontCartStore';
import { formatPrice } from './components/StorefrontProductCard';

// ── Types ──────────────────────────────────────────────────────────────────────

interface FormState {
    customer_name: string;
    customer_phone: string;
    customer_email: string;
    shipping_address: string;
    note: string;
}

type FormErrors = Partial<Record<keyof FormState, string>>;

// ── Page ───────────────────────────────────────────────────────────────────────

export default function StorefrontCheckoutPage() {
    const { t, i18n } = useTranslation();
    const { vendorSlug } = useParams<{ vendorSlug: string }>();
    const { vendor } = useOutletContext<{ vendor: { currency: string } | undefined }>();
    const navigate = useNavigate();
    const { items, total, clearCart } = useStorefrontCartStore();
    const currency = vendor?.currency ?? 'USD';
    const isRtl = i18n.dir() === 'rtl';

    const [form, setForm] = useState<FormState>({
        customer_name: '',
        customer_phone: '',
        customer_email: '',
        shipping_address: '',
        note: '',
    });
    const [errors, setErrors] = useState<FormErrors>({});
    const checkoutStartedRef = useRef(false);

    useEffect(() => {
        if (!vendorSlug || items.length === 0 || checkoutStartedRef.current) return;
        checkoutStartedRef.current = true;
        trackClientEventDeferred('checkout_started', {
            vendor_slug: vendorSlug,
            value:       total,
        });
    }, [vendorSlug, items.length, total]);

    const mutation = useMutation({
        mutationFn: (payload: object) =>
            storefrontApi.post(`/store/${vendorSlug}/orders`, payload).then((r) => r.data),
        onSuccess: (data) => {
            trackClientEventDeferred('checkout_completed', {
                vendor_slug: vendorSlug!,
                value:       total,
            });
            clearCart();
            navigate(`/store/${vendorSlug}/orders/${data.data.reference}`);
        },
        onError: (err: any) => {
            if (err.response?.status === 422) {
                setErrors(err.response.data.errors ?? {});
            }
        },
    });

    // ── Empty cart guard ──
    if (items.length === 0) {
        return (
            <div className="mx-auto max-w-2xl px-4 py-24 text-center">
                <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-2xl bg-primary-bg">
                    <ShoppingBag className="h-10 w-10 text-primary opacity-60" />
                </div>
                <h2 className="mb-2 text-xl font-bold text-text">{t('storefront.checkout.emptyTitle')}</h2>
                <p className="mb-8 text-sm text-muted-foreground">{t('storefront.checkout.emptyDescription')}</p>
                <Link
                    to={`/store/${vendorSlug}/products`}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-all duration-200 hover:bg-primary-hover active:scale-[0.97]"
                >
                    {t('storefront.cartPage.browseProducts')} <ArrowRight className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                </Link>
            </div>
        );
    }

    // ── Helpers ──
    const patch = (field: keyof FormState) =>
        (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            setForm((f) => ({ ...f, [field]: e.target.value }));
            setErrors((err) => ({ ...err, [field]: undefined }));
        };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const next: FormErrors = {};
        if (!form.customer_name.trim()) next.customer_name = t('storefront.checkout.validation.fullNameRequired');
        if (!form.customer_phone.trim()) next.customer_phone = t('storefront.checkout.validation.phoneRequired');
        if (Object.keys(next).length) { setErrors(next); return; }

        mutation.mutate({
            customer_name: form.customer_name,
            customer_phone: form.customer_phone,
            customer_email: form.customer_email || undefined,
            shipping_address: form.shipping_address || undefined,
            note: form.note || undefined,
            items: items.map((i) => ({
                product_id:       i.product_id,
                quantity:         i.quantity,
                option_value_ids: i.option_value_ids?.length ? i.option_value_ids : undefined,
                variant_id:       i.variant_id ?? undefined,
            })),
        });
    };

    const subtotal = total();

    return (
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8">

            {/* Back link */}
            <Link
                to={`/store/${vendorSlug}/cart`}
                className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors duration-200 hover:text-text"
            >
                <ArrowLeft className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                {t('storefront.checkout.backToCart')}
            </Link>

            <h1 className="mb-7 text-2xl font-bold text-text">{t('storefront.checkout.title')}</h1>

            <form onSubmit={handleSubmit} noValidate>
                <div className="grid gap-6 md:grid-cols-[1fr_340px] items-start">

                    {/* ── LEFT: Form panels ── */}
                    <div className="space-y-5">

                        {/* Contact info */}
                        <FormSection title={t('storefront.checkout.sections.contactInformation')}>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <Field
                                    icon={User}
                                    label={t('storefront.checkout.fields.fullName')}
                                    required
                                    error={errors.customer_name}
                                >
                                    <input
                                        type="text"
                                        value={form.customer_name}
                                        onChange={patch('customer_name')}
                                        placeholder={t('storefront.checkout.placeholders.fullName')}
                                        className={inputCls(!!errors.customer_name)}
                                    />
                                </Field>
                                <Field
                                    icon={Phone}
                                    label={t('storefront.checkout.fields.phone')}
                                    required
                                    error={errors.customer_phone}
                                >
                                    <input
                                        type="tel"
                                        value={form.customer_phone}
                                        onChange={patch('customer_phone')}
                                        placeholder={t('storefront.checkout.placeholders.phone')}
                                        className={inputCls(!!errors.customer_phone)}
                                    />
                                </Field>
                            </div>
                            <Field icon={Mail} label={t('storefront.checkout.fields.email')} hint={t('storefront.checkout.optional')}>
                                <input
                                    type="email"
                                    value={form.customer_email}
                                    onChange={patch('customer_email')}
                                    placeholder={t('storefront.checkout.placeholders.email')}
                                    className={inputCls(false)}
                                />
                            </Field>
                        </FormSection>

                        {/* Delivery */}
                        <FormSection title={t('storefront.checkout.sections.deliveryDetails')}>
                            <Field icon={MapPin} label={t('storefront.checkout.fields.shippingAddress')} hint={t('storefront.checkout.optional')}>
                                <textarea
                                    value={form.shipping_address}
                                    onChange={patch('shipping_address')}
                                    placeholder={t('storefront.checkout.placeholders.shippingAddress')}
                                    rows={3}
                                    className={`${inputCls(false)} resize-none`}
                                />
                            </Field>
                        </FormSection>

                        {/* Payment method */}
                        <FormSection title={t('storefront.checkout.sections.paymentMethod')}>
                            <div className="flex items-center gap-4 rounded-xl border-2 border-primary bg-primary-bg p-4">
                                {/* Radio indicator */}
                                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-primary">
                                    <div className="h-2.5 w-2.5 rounded-full bg-primary" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-semibold text-text">{t('storefront.checkout.payment.cashOnDelivery')}</p>
                                    <p className="text-xs text-muted-foreground">{t('storefront.checkout.payment.payOnArrival')}</p>
                                </div>
                                <Banknote className="h-5 w-5 shrink-0 text-primary" />
                            </div>
                        </FormSection>

                        {/* Order note */}
                        <FormSection title={t('storefront.checkout.sections.orderNote')}>
                            <Field icon={FileText} label={t('storefront.checkout.fields.specialInstructions')} hint={t('storefront.checkout.optional')}>
                                <textarea
                                    value={form.note}
                                    onChange={patch('note')}
                                    placeholder={t('storefront.checkout.placeholders.specialInstructions')}
                                    rows={2}
                                    className={`${inputCls(false)} resize-none`}
                                />
                            </Field>
                        </FormSection>

                        {/* Server error */}
                        {mutation.isError && !Object.keys(errors).length && (
                            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                                {t('storefront.checkout.placeOrderFailed')}
                            </div>
                        )}
                    </div>

                    {/* ── RIGHT: Order summary (sticky on desktop) ── */}
                    <div className="space-y-4 md:sticky md:top-[5.5rem]">

                        {/* Items summary */}
                        <div className="overflow-hidden rounded-2xl border border-primary-border bg-card shadow-sm">
                            <div className="border-b border-primary-border px-5 py-3.5">
                                <h2 className="text-sm font-bold text-text">
                                    {t('storefront.checkout.orderSummary')}
                                    <span className={`${isRtl ? 'mr-1.5' : 'ml-1.5'} font-normal text-muted-foreground`}>
                                        ({t('storefront.checkout.items', { count: items.length })})
                                    </span>
                                </h2>
                            </div>

                            <div className="divide-y divide-primary-border max-h-64 overflow-y-auto">
                                {items.map((item) => (
                                    <div key={item.cart_key} className="flex items-start gap-3 px-5 py-3">
                                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-primary-border bg-primary-bg">
                                            {item.image ? (
                                                <img src={item.image} alt={item.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                                            ) : (
                                                <div className="flex h-full w-full items-center justify-center">
                                                    <Package className="h-4 w-4 text-muted-foreground opacity-30" />
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="truncate text-xs font-semibold text-text">{item.name}</p>
                                            {item.options?.length > 0 && (
                                                <p className="text-[11px] text-muted-foreground truncate">
                                                    {item.options.map((o) => `${o.option_name}: ${o.value}`).join(', ')}
                                                </p>
                                            )}
                                            <p className="text-[11px] text-muted-foreground">× {item.quantity}</p>
                                        </div>
                                        <p className="shrink-0 text-xs font-bold text-text">
                                            {formatPrice(item.price * item.quantity, currency)}
                                        </p>
                                    </div>
                                ))}
                            </div>

                            {/* Totals */}
                            <div className="space-y-2 border-t border-primary-border bg-primary-bg px-5 py-4">
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-muted-foreground">{t('storefront.cartDrawer.subtotal')}</span>
                                    <span className="font-medium text-text">{formatPrice(subtotal, currency)}</span>
                                </div>
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-muted-foreground">{t('storefront.checkout.shipping')}</span>
                                    <span className="font-medium text-primary">{t('storefront.checkout.free')}</span>
                                </div>
                                <div className="flex items-center justify-between border-t border-primary-border pt-2">
                                    <span className="font-semibold text-text">{t('storefront.cartDrawer.total')}</span>
                                    <span className="text-xl font-extrabold text-primary">
                                        {formatPrice(subtotal, currency)}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Submit */}
                        <button
                            type="submit"
                            disabled={mutation.isPending}
                            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-4 text-sm font-bold text-primary-foreground shadow-md transition-all duration-200 hover:bg-primary-hover hover:shadow-lg active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {mutation.isPending ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    {t('storefront.checkout.placingOrder')}
                                </>
                            ) : (
                                <>
                                    <Lock className="h-4 w-4" />
                                    {t('storefront.checkout.placeOrder')}
                                </>
                            )}
                        </button>

                        {/* Trust indicators */}
                        <div className="grid grid-cols-3 gap-2">
                            {TRUST.map(({ icon: Icon, label }) => (
                                <div key={label} className="flex flex-col items-center gap-1 rounded-xl border border-primary-border bg-card p-2.5 text-center">
                                    <Icon className="h-4 w-4 text-primary" />
                                    <span className="text-[10px] font-medium text-muted-foreground leading-tight">{t(label)}</span>
                                </div>
                            ))}
                        </div>

                        <p className="text-center text-[11px] text-muted-foreground">
                            {t('storefront.checkout.termsNotice')}
                        </p>
                    </div>
                </div>
            </form>
        </div>
    );
}

// ── Subcomponents ──────────────────────────────────────────────────────────────

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div className="rounded-2xl border border-primary-border bg-card p-6 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-text">{title}</h2>
            {children}
        </div>
    );
}

function Field({
    icon: Icon,
    label,
    hint,
    required,
    error,
    children,
}: {
    icon: React.ElementType;
    label: string;
    hint?: string;
    required?: boolean;
    error?: string;
    children: React.ReactNode;
}) {
    return (
        <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {label}
                {required && <span className="text-destructive">*</span>}
                {hint && <span className="font-normal normal-case">{`(${hint})`}</span>}
            </label>
            <div className="relative">
                <Icon className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <div className="[&_input]:ps-10 [&_textarea]:ps-10">
                    {children}
                </div>
            </div>
            {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
        </div>
    );
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function inputCls(hasError: boolean) {
    return [
        'w-full rounded-xl border px-4 py-2.5 text-sm text-text bg-bg',
        'placeholder:text-muted-foreground',
        'focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1',
        'transition-all duration-200',
        hasError
            ? 'border-destructive bg-destructive/5'
            : 'border-primary-border',
    ].join(' ');
}

const TRUST = [
    { icon: ShieldCheck, label: 'storefront.checkout.trust.secure' },
    { icon: Truck, label: 'storefront.checkout.trust.freeShipping' },
    { icon: Clock, label: 'storefront.checkout.trust.support24h' },
];
