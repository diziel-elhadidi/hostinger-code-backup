import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import { formatMoneyAmount, useTenantCurrency } from '@/lib/moneyFormat';
import { getPublicAppUrl } from '@/lib/publicPath';

/** Legacy / same-tab only — not visible to `window.open` tabs (separate sessionStorage). */
export const POS_RECEIPT_SESSION_KEY = 'pos_receipt_print_v1';

const POS_RECEIPT_LOCAL_PREFIX = 'vendora_pos_rcpt:';

/** One-shot receipt payload in localStorage; token is passed as `?k=` on `/pos/receipt`. */
export function posReceiptLocalStorageKey(token: string): string {
    return `${POS_RECEIPT_LOCAL_PREFIX}${token}`;
}

export function newPosReceiptTransferToken(): string {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID();
        }
    } catch {
        /* ignore */
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

export function isPosReceiptTransferToken(k: string): boolean {
    return /^[a-zA-Z0-9_-]{8,128}$/.test(k);
}

export interface ReceiptLine {
    product_name: string;
    quantity: number;
    unit_price: string | number;
    discount?: string | number;
    total: string | number;
}

export interface ReceiptOrderPayload {
    reference: string;
    tracking_token?: string | null;
    subtotal: string | number;
    discount: string | number;
    tax: string | number;
    total: string | number;
    change?: string | number;
    note?: string | null;
    paid_at?: string | null;
    cashier?: { name?: string } | null;
    customer?: { name?: string; phone?: string | null } | null;
    items: ReceiptLine[];
    payments?: { method: string; amount: string | number }[];
    paymentMethod?: 'cash' | 'card';
}

export interface ReceiptLocation {
    branch?: string;
    warehouse?: string;
}

/** UI-only store header; does not change API order shape. */
export interface ReceiptBranding {
    companyName: string;
    vendorSlug?: string | null;
    logoUrl?: string | null;
    phone?: string | null;
    website?: string | null;
    /** Vendor primary / secondary for thermal header accents */
    primaryColor?: string | null;
    secondaryColor?: string | null;
}

export interface PosReceiptSessionPayload {
    v: 1;
    locale: string;
    /** ISO 4217 for amounts on receipt (from vendor). */
    currency?: string;
    order: ReceiptOrderPayload;
    location: ReceiptLocation;
    branding: ReceiptBranding;
}

function toNum(v: string | number | undefined | null): number {
    if (v === undefined || v === null || v === '') return 0;
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const n = parseFloat(String(v));
    return Number.isFinite(n) ? n : 0;
}

/** Compact currency for narrow thermal columns */
function formatReceiptMoney(n: number, locale: string, currency: string): string {
    const cur = currency.length === 3 ? currency.toUpperCase() : 'USD';
    try {
        return new Intl.NumberFormat(locale, {
            style: 'currency',
            currency: cur,
            currencyDisplay: 'narrowSymbol',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(n);
    } catch {
        return formatMoneyAmount(n, cur, locale);
    }
}

function formatDt(iso: string | null | undefined, locale: string): string {
    if (!iso) return '—';
    try {
        return new Date(iso).toLocaleString(locale, {
            dateStyle: 'short',
            timeStyle: 'short',
        });
    } catch {
        return iso;
    }
}

/** Build the full public tracking URL when vendor slug + token are available. */
function buildTrackingUrl(order: Pick<ReceiptOrderPayload, 'reference' | 'tracking_token'>, vendorSlug?: string | null): string {
    if (order.tracking_token && vendorSlug) {
        return getPublicAppUrl(`/track/${vendorSlug}/${order.tracking_token}`);

    }
    return order.reference;
}

function barcodeUrl(text: string): string {
    return `https://bwipjs-api.metafloor.com/?bcid=code128&text=${encodeURIComponent(text)}&includetext=1&scale=2&height=10`;
}

interface Props {
    order: ReceiptOrderPayload | null;
    location?: ReceiptLocation;
    branding?: ReceiptBranding;
    /** ISO 4217; defaults from logged-in vendor when omitted (POS tab only). */
    currency?: string;
    autoPrint?: boolean;
    onAfterPrint?: () => void;
    /** POS: hidden until print. Popup: visible preview on screen. */
    surface?: 'embedded' | 'standalone';
    closeWindowAfterPrint?: boolean;
}

/**
 * Thermal POS receipt — paired with `receipt-*` rules in app.css.
 */
export default function ReceiptPrint({
    order,
    location,
    branding,
    currency: currencyProp,
    autoPrint = false,
    onAfterPrint,
    surface = 'embedded',
    closeWindowAfterPrint = false,
}: Props) {
    const { t, i18n } = useTranslation();
    const tenantCurrency = useTenantCurrency();
    const currencyCode = (currencyProp ?? tenantCurrency).toUpperCase();
    const isArabic = i18n.language?.startsWith('ar');
    const locale = isArabic ? 'ar-EG' : 'en-US';
    const company = branding?.companyName ?? t('common.brand');

    const onAfterPrintRef = useRef(onAfterPrint);
    onAfterPrintRef.current = onAfterPrint;
    const closeRef = useRef(closeWindowAfterPrint);
    closeRef.current = closeWindowAfterPrint;
    // Persists across React Strict Mode's intentional unmount/remount cycle
    // to prevent window.print() from being called twice.
    const printFiredRef = useRef(false);

    useEffect(() => {
        if (!order || !autoPrint) {
            printFiredRef.current = false;
            return;
        }
        if (printFiredRef.current) return;
        printFiredRef.current = true;

        let done = false;
        let fallbackTimer: ReturnType<typeof setTimeout> | undefined;

        const finish = () => {
            if (done) return;
            done = true;
            if (fallbackTimer) clearTimeout(fallbackTimer);
            window.removeEventListener('afterprint', finish);
            onAfterPrintRef.current?.();
            if (closeRef.current) {
                window.setTimeout(() => {
                    try {
                        window.close();
                    } catch {
                        /* ignore */
                    }
                }, 150);
            }
        };

        const printTimer = window.setTimeout(() => {
            if (done) return;
            window.addEventListener('afterprint', finish);
            window.print();
            fallbackTimer = window.setTimeout(finish, 4000);
        }, 120);

        return () => {
            done = true;
            clearTimeout(printTimer);
            if (fallbackTimer) clearTimeout(fallbackTimer);
            window.removeEventListener('afterprint', finish);
        };
    }, [order, autoPrint]);

    if (!order) return null;

    const sub = toNum(order.subtotal);
    const disc = toNum(order.discount);
    const tax = toNum(order.tax);
    const tot = toNum(order.total);
    const chg = toNum(order.change);
    const method = order.paymentMethod ?? order.payments?.[0]?.method ?? 'cash';
    const methodLabel = method === 'card' ? t('pos.card') : t('pos.cash');

    const hasTracking = Boolean(order.tracking_token && branding?.vendorSlug);

    const rootClass =
        surface === 'standalone'
            ? `receipt-thermal receipt-thermal--standalone ${isArabic ? 'receipt-thermal--rtl' : 'receipt-thermal--ltr'}`
            : `pos-print-only receipt-thermal ${isArabic ? 'receipt-thermal--rtl' : 'receipt-thermal--ltr'}`;

    return (
        <div className={rootClass} dir={isArabic ? 'rtl' : 'ltr'}>
            <div className="receipt-thermal-inner">
                {/* Header */}
                <header className="receipt-rt-header">
                    {branding?.logoUrl ? (
                        <img src={branding.logoUrl} alt="" className="receipt-rt-logo" decoding="async" />
                    ) : null}
                    <h1
                        className="receipt-rt-company"
                        style={branding?.primaryColor ? { color: branding.primaryColor } : undefined}
                    >
                        {company}
                    </h1>
                    {location?.branch ? (
                        <p className="receipt-rt-branch">
                            {t('pos.receiptBranch')}: {location.branch}
                        </p>
                    ) : null}
                    {branding?.phone ? <p className="receipt-rt-phone">{branding.phone}</p> : null}
                </header>

                <div className="receipt-rule receipt-rule--heavy" />

                {/* Order meta */}
                <section className="receipt-rt-meta" aria-label="Order">
                    <div className="receipt-rt-meta-row">
                        <span className="receipt-rt-meta-k">{t('pos.receiptOrderNo')}</span>
                        <span className="receipt-rt-meta-v receipt-mono">{order.reference}</span>
                    </div>
                    <div className="receipt-rt-meta-row">
                        <span className="receipt-rt-meta-k">{t('pos.receiptDate')}</span>
                        <span className="receipt-rt-meta-v">{formatDt(order.paid_at, locale)}</span>
                    </div>
                    {order.cashier?.name ? (
                        <div className="receipt-rt-meta-row">
                            <span className="receipt-rt-meta-k">{t('pos.receiptCashier')}</span>
                            <span className="receipt-rt-meta-v">{order.cashier.name}</span>
                        </div>
                    ) : null}
                    <div className="receipt-rt-meta-row">
                        <span className="receipt-rt-meta-k">{t('pos.receiptPayment')}</span>
                        <span className="receipt-rt-meta-v">{methodLabel}</span>
                    </div>
                    {location?.warehouse ? (
                        <div className="receipt-rt-meta-row">
                            <span className="receipt-rt-meta-k">{t('pos.receiptWarehouse')}</span>
                            <span className="receipt-rt-meta-v">{location.warehouse}</span>
                        </div>
                    ) : null}
                    {order.customer?.name ? (
                        <div className="receipt-rt-meta-row">
                            <span className="receipt-rt-meta-k">{t('pos.receiptCustomer')}</span>
                            <span className="receipt-rt-meta-v">
                                {order.customer.name}
                                {order.customer.phone ? ` · ${order.customer.phone}` : ''}
                            </span>
                        </div>
                    ) : null}
                </section>

                <div className="receipt-rule receipt-rule--light" />

                {/* LTR table so columns stay Item | Qty | Price | Total under Arabic page dir */}
                <div className="receipt-rt-table-blk" dir="ltr">
                    <div className="receipt-rt-thead" aria-hidden>
                        <span className="receipt-rt-th receipt-rt-th-item">{t('pos.receiptItem')}</span>
                        <span className="receipt-rt-th receipt-rt-th-qty">{t('pos.receiptQty')}</span>
                        <span className="receipt-rt-th receipt-rt-th-price">{t('pos.receiptPrice')}</span>
                        <span className="receipt-rt-th receipt-rt-th-total">{t('pos.receiptLineTotal')}</span>
                    </div>
                    <div className="receipt-rule receipt-rule--light" />

                    <ul className="receipt-rt-items">
                        {order.items.map((line, idx) => (
                            <li key={idx} className="receipt-rt-item">
                                <div className="receipt-rt-itemrow">
                                    <span className="receipt-rt-cell receipt-rt-cell-name">{line.product_name}</span>
                                    <span className="receipt-rt-cell receipt-rt-cell-qty receipt-mono">{line.quantity}</span>
                                    <span className="receipt-rt-cell receipt-rt-cell-price receipt-mono">
                                        {formatReceiptMoney(toNum(line.unit_price), locale, currencyCode)}
                                    </span>
                                    <span className="receipt-rt-cell receipt-rt-cell-total receipt-mono">
                                        {formatReceiptMoney(toNum(line.total), locale, currencyCode)}
                                    </span>
                                </div>
                                {toNum(line.discount) > 0 ? (
                                    <div className="receipt-rt-item-disc">
                                        {t('pos.discount')}: −{formatReceiptMoney(toNum(line.discount), locale, currencyCode)}
                                    </div>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="receipt-rule receipt-rule--heavy" />

                {/* Totals */}
                <section className="receipt-rt-totals" aria-label="Totals">
                    <div className="receipt-rt-total-row">
                        <span>{t('pos.subtotal')}</span>
                        <span className="receipt-rt-amt receipt-mono">{formatReceiptMoney(sub, locale, currencyCode)}</span>
                    </div>
                    {disc > 0 ? (
                        <div className="receipt-rt-total-row">
                            <span>{t('pos.discount')}</span>
                            <span className="receipt-rt-amt receipt-mono">−{formatReceiptMoney(disc, locale, currencyCode)}</span>
                        </div>
                    ) : null}
                    <div className="receipt-rt-total-row">
                        <span>{t('pos.receiptTaxShort')}</span>
                        <span className="receipt-rt-amt receipt-mono">{formatReceiptMoney(tax, locale, currencyCode)}</span>
                    </div>
                    <div className="receipt-rt-total-row receipt-rt-total-grand">
                        <span>{t('pos.total')}</span>
                        <span className="receipt-rt-amt receipt-mono">{formatReceiptMoney(tot, locale, currencyCode)}</span>
                    </div>
                </section>

                <div className="receipt-rule receipt-rule--light" />

                <div className="receipt-rt-meta-row receipt-rt-payline">
                    <span className="receipt-rt-meta-k">{t('pos.receiptPayment')}</span>
                    <span className="receipt-rt-meta-v">
                        {methodLabel} · {formatReceiptMoney(tot, locale, currencyCode)}
                    </span>
                </div>
                {method === 'cash' && chg > 0 ? (
                    <div className="receipt-rt-total-row receipt-strong">
                        <span>{t('pos.change')}</span>
                        <span className="receipt-rt-amt receipt-mono">{formatReceiptMoney(chg, locale, currencyCode)}</span>
                    </div>
                ) : null}

                {order.note ? (
                    <>
                        <div className="receipt-rule receipt-rule--light" />
                        <p className="receipt-note">
                            {t('common.notes')}: {order.note}
                        </p>
                    </>
                ) : null}

                <footer className="receipt-rt-footer">
                    <div className="receipt-rule receipt-rule--light" />
                    <p className="receipt-rt-thanks">{t('pos.receiptThanks')}</p>
                    <div className="receipt-rt-codes">
                        <img
                            src={barcodeUrl(order.reference)}
                            alt=""
                            className="receipt-rt-barcode"
                            decoding="async"
                        />
                        <QRCodeSVG
                            value={buildTrackingUrl(order, branding?.vendorSlug)}
                            size={88}
                            level="M"
                            marginSize={1}
                            className="receipt-rt-qr"
                        />
                        {hasTracking ? (
                            <p className="receipt-rt-track">{t('pos.receiptTrackOrder')}</p>
                        ) : null}
                    </div>
                    <p className="receipt-rt-site">{branding?.website || company}</p>
                </footer>
            </div>
        </div>
    );
}
