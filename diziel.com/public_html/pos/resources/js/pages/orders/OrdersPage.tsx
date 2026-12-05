import { useState, useRef, useEffect } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
    Search, X, ChevronLeft, ChevronRight, RotateCcw,
    AlertCircle, Banknote, CreditCard, Wallet, Loader2,
    CheckCircle2, Receipt, Minus, Plus, FileText, SlidersHorizontal,
    Globe, ShoppingBag, TrendingUp, Clock, ChevronDown,
    Hash, BarChart3, Calendar, Filter, Package,
    Eye, Copy, MessageSquare, Printer, Phone,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { useTenantMoney } from '@/contexts/TenantMoneyContext';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/stores/authStore';
import OrderTrackingLink from '@/components/orders/OrderTrackingLink';
import StoreTrackingLink from '@/components/orders/StoreTrackingLink';

// ── Types ─────────────────────────────────────────────────────────────────────

/** API `orders.status` (DB enum). */
type OrderRawStatus = 'pending' | 'paid' | 'partially_refunded' | 'refunded' | 'void' | string;

type FulfillmentStatus = 'preparing' | 'ready' | 'completed' | 'cancelled';
type PayMethod   = 'cash' | 'card' | 'wallet' | 'voucher' | 'other';
type Channel     = 'all' | 'pos' | 'online';

interface OrderPayment { method: PayMethod; amount: number }

interface OrderItem {
    id: string;
    product_id: string;
    product_name: string;
    unit_price: number;
    quantity: number;
    discount: number;
    total: number;
}

interface RefundItem {
    order_item_id: string;
    product_name: string;
    quantity: number;
    amount: number;
}

interface Refund {
    id: string;
    reason: string;
    total: number;
    status: string;
    cashier: { id: string; name: string };
    items: RefundItem[];
    payments: OrderPayment[];
    created_at: string;
}

interface Order {
    id: string;
    reference: string;
    tracking_token?: string | null;
    channel: 'pos' | 'online';
    status: OrderRawStatus;
    fulfillment_status: FulfillmentStatus;
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    note: string | null;
    paid_at: string | null;
    cashier: { id: string; name: string };
    customer: { id: string; name: string; phone: string | null } | null;
    payments: OrderPayment[];
    /** Present on list index when API uses `withCount('items')`. */
    items_count?: number;
    items?: OrderItem[];
    refunds?: Refund[];
    created_at: string;
}

interface PaginatedOrders {
    data: Order[];
    meta: { current_page: number; last_page: number; per_page: number; total: number };
}

interface VendorSettingsResponse {
    data: {
        default_order_status: FulfillmentStatus;
        reservations_enabled: boolean;
    };
}

type StatusFilter = 'all' | 'pending' | 'paid' | 'refunded' | 'partial_refund' | 'cancelled';

interface Filters {
    search: string;
    status: StatusFilter;
    date_from: string;
    date_to: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function dateLocale(lang?: string): string {
    return lang === 'ar' ? 'ar-EG' : 'en-US';
}

function fmtDate(s: string, lang?: string) {
    return new Date(s).toLocaleDateString(dateLocale(lang), { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtDateTime(s: string, lang?: string) {
    return new Date(s).toLocaleString(dateLocale(lang), {
        month: 'short', day: 'numeric', year: 'numeric',
        hour: 'numeric', minute: '2-digit',
    });
}

function primaryPayment(payments: OrderPayment[]): OrderPayment | null {
    return payments?.[0] ?? null;
}

function mapOrderListStatusToApiParam(status: StatusFilter): string | undefined {
    if (status === 'all') return undefined;
    if (status === 'partial_refund') return 'partially_refunded';
    if (status === 'cancelled') return 'void';
    return status;
}

function parseApiError(err: unknown, fallback: string): string {
    const resp = (err as any)?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors as Record<string, string[]>)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? fallback;
}

function getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// ── ShimmerBlock ──────────────────────────────────────────────────────────────

function ShimmerBlock({ className }: { className?: string }) {
    return <div className={cn('shimmer rounded', className)} />;
}

// ── Status Configuration ──────────────────────────────────────────────────────

type DisplayPayKey = 'pending' | 'paid' | 'partial_refund' | 'refunded' | 'cancelled';

function normalizePaymentStatusForUi(raw: string): DisplayPayKey {
    switch (raw) {
        case 'pending':            return 'pending';
        case 'paid':               return 'paid';
        case 'partially_refunded': return 'partial_refund';
        case 'refunded':           return 'refunded';
        case 'void':               return 'cancelled';
        default:                   return 'paid';
    }
}

const PAY_STATUS_CONFIG: Record<DisplayPayKey, { pill: string; dot: string; labelKey: string }> = {
    pending:        { pill: 'bg-amber-50/80 text-amber-700 border-amber-200/60 dark:bg-amber-950/25 dark:text-amber-300 dark:border-amber-700/30',       dot: 'bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.5)]',    labelKey: 'orders.statusPending'    },
    paid:           { pill: 'bg-emerald-50/80 text-emerald-700 border-emerald-200/60 dark:bg-emerald-950/25 dark:text-emerald-300 dark:border-emerald-700/30', dot: 'bg-emerald-500 shadow-[0_0_4px_rgba(16,185,129,0.5)]', labelKey: 'orders.statusPaid'       },
    refunded:       { pill: 'bg-muted/60 text-muted-foreground border-primary-border/50',                                                                 dot: 'bg-muted-foreground/60',                                labelKey: 'orders.statusRefunded'   },
    partial_refund: { pill: 'bg-blue-50/80 text-blue-700 border-blue-200/60 dark:bg-blue-950/25 dark:text-blue-300 dark:border-blue-700/30',              dot: 'bg-blue-400 shadow-[0_0_4px_rgba(96,165,250,0.5)]',     labelKey: 'orders.statusPartRefund' },
    cancelled:      { pill: 'bg-red-50/80 text-red-700 border-red-200/60 dark:bg-red-950/25 dark:text-red-300 dark:border-red-700/30',                    dot: 'bg-red-400 shadow-[0_0_4px_rgba(248,113,113,0.5)]',     labelKey: 'orders.statusCancelled'  },
};

const FULFILLMENT_CONFIG: Record<FulfillmentStatus, { pill: string; dot: string; labelKey: string }> = {
    preparing: { pill: 'bg-violet-50/80 text-violet-700 border-violet-200/60 dark:bg-violet-950/25 dark:text-violet-300 dark:border-violet-700/30', dot: 'bg-violet-400 shadow-[0_0_4px_rgba(167,139,250,0.5)]', labelKey: 'orders.fulfillment.preparing' },
    ready:     { pill: 'bg-sky-50/80 text-sky-700 border-sky-200/60 dark:bg-sky-950/25 dark:text-sky-300 dark:border-sky-700/30',                   dot: 'bg-sky-400 shadow-[0_0_4px_rgba(56,189,248,0.5)]',     labelKey: 'orders.fulfillment.ready'     },
    completed: { pill: 'bg-emerald-50/80 text-emerald-700 border-emerald-200/60 dark:bg-emerald-950/25 dark:text-emerald-300 dark:border-emerald-700/30', dot: 'bg-emerald-500 shadow-[0_0_4px_rgba(16,185,129,0.5)]', labelKey: 'orders.fulfillment.completed' },
    cancelled: { pill: 'bg-red-50/80 text-red-700 border-red-200/60 dark:bg-red-950/25 dark:text-red-300 dark:border-red-700/30',                   dot: 'bg-red-400 shadow-[0_0_4px_rgba(248,113,113,0.5)]',    labelKey: 'orders.fulfillment.cancelled' },
};

// ── ChannelBadge ──────────────────────────────────────────────────────────────

function ChannelBadge({ channel }: { channel: 'pos' | 'online' }) {
    const { t } = useTranslation();
    return channel === 'online' ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-bg px-2 py-0.5 text-[10px] font-semibold text-primary">
            <Globe className="w-2.5 h-2.5" />
            {t('orders.channelOnline')}
        </span>
    ) : (
        <span className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
            <Hash className="w-2.5 h-2.5" />
            {t('orders.channelPos')}
        </span>
    );
}

function ChannelTabs({ value, onChange }: { value: Channel; onChange: (c: Channel) => void }) {
    const { t } = useTranslation();
    const tabs: { value: Channel; labelKey: string }[] = [
        { value: 'all',    labelKey: 'orders.channelAll'    },
        { value: 'online', labelKey: 'orders.channelOnline' },
        { value: 'pos',    labelKey: 'orders.channelPos'    },
    ];
    return (
        <div className="flex items-center gap-0.5 rounded-xl border border-primary-border/60 bg-muted/40 dark:bg-black/20 p-0.5 self-start">
            {tabs.map((tab) => (
                <button
                    key={tab.value}
                    type="button"
                    onClick={() => onChange(tab.value)}
                    className={cn(
                        'h-7 rounded-[9px] px-4 text-xs font-semibold transition-all duration-200',
                        value === tab.value
                            ? 'bg-bg dark:bg-card text-text shadow-sm shadow-black/8 dark:shadow-black/30'
                            : 'text-muted-foreground hover:text-text',
                    )}
                >
                    {t(tab.labelKey)}
                </button>
            ))}
        </div>
    );
}

// ── PayMethodBadge ────────────────────────────────────────────────────────────

function PayMethodBadge({ method }: { method: PayMethod }) {
    const { t } = useTranslation();
    const Icon = method === 'card' ? CreditCard : method === 'wallet' ? Wallet : Banknote;
    const methodKey: Record<string, string> = {
        cash: 'orders.cash', card: 'orders.card', wallet: 'orders.wallet', other: 'orders.other',
    };
    return (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Icon className="w-3.5 h-3.5 shrink-0" />
            {t(methodKey[method] ?? 'orders.other')}
        </span>
    );
}

// ── PaymentStatusPill & FulfillmentStatusPill (static display) ────────────────

function PaymentStatusPill({ status }: { status: string }) {
    const { t } = useTranslation();
    const key = normalizePaymentStatusForUi(status);
    const cfg = PAY_STATUS_CONFIG[key];
    return (
        <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold shadow-sm', cfg.pill)}>
            <span className={cn('w-2 h-2 rounded-full shrink-0', cfg.dot)} />
            {t(cfg.labelKey)}
        </span>
    );
}

function FulfillmentStatusPill({ status }: { status: FulfillmentStatus }) {
    const { t } = useTranslation();
    const cfg = FULFILLMENT_CONFIG[status] ?? FULFILLMENT_CONFIG.preparing;
    return (
        <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold shadow-sm', cfg.pill)}>
            <span className={cn('w-2 h-2 rounded-full shrink-0', cfg.dot)} />
            {t(cfg.labelKey)}
        </span>
    );
}

// ── CustomerAvatar ────────────────────────────────────────────────────────────

function CustomerAvatar({ name }: { name: string }) {
    const initials = getInitials(name);
    return (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-primary-bg border border-primary-border text-[10px] font-bold text-primary shrink-0">
            {initials}
        </span>
    );
}

// ── PremiumStatusDropdown ─────────────────────────────────────────────────────

interface StatusOption { value: string; labelKey: string; dotClass: string; }

function PremiumStatusDropdown({
    currentValue,
    currentConfig,
    options,
    canChange,
    loading,
    onSelect,
}: {
    currentValue: string;
    currentConfig: { pill: string; dot: string; labelKey: string };
    options: StatusOption[];
    canChange: boolean;
    loading: boolean;
    onSelect: (v: string) => void;
}) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const h = (e: MouseEvent) => {
            if (!ref.current?.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', h);
        return () => document.removeEventListener('mousedown', h);
    }, [open]);

    return (
        <div
            ref={ref}
            className="relative inline-block"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
        >
            <button
                type="button"
                onClick={() => canChange && !loading && setOpen((o) => !o)}
                className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-all duration-150',
                    currentConfig.pill,
                    canChange && !loading && 'hover:opacity-90 cursor-pointer shadow-sm',
                    (!canChange || loading) && 'cursor-default',
                )}
            >
                {loading
                    ? <Loader2 className="w-2.5 h-2.5 animate-spin shrink-0" />
                    : <span className={cn('w-2 h-2 rounded-full shrink-0', currentConfig.dot)} />}
                {t(currentConfig.labelKey)}
                {canChange && !loading && (
                    <ChevronDown className={cn('w-3 h-3 opacity-50 transition-transform duration-150 shrink-0', open && 'rotate-180')} />
                )}
            </button>
            <AnimatePresence>
                {open && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.94, y: -6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.94, y: -6 }}
                        transition={{ duration: 0.13, ease: 'easeOut' }}
                        className="absolute top-full mt-2 end-0 z-30 min-w-[12rem] rounded-xl border border-primary-border bg-bg shadow-2xl py-1 origin-top-end"
                    >
                        {options.map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                onClick={() => { onSelect(opt.value); setOpen(false); }}
                                className={cn(
                                    'flex items-center gap-3 w-full px-3.5 py-2.5 text-[12px] text-start transition-colors',
                                    opt.value === currentValue
                                        ? 'bg-primary-bg text-primary font-semibold'
                                        : 'text-text hover:bg-muted',
                                )}
                            >
                                <span className={cn('w-2 h-2 rounded-full shrink-0', opt.dotClass)} />
                                {t(opt.labelKey)}
                                {opt.value === currentValue && <CheckCircle2 className="w-3.5 h-3.5 ms-auto text-primary shrink-0" />}
                            </button>
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

// ── FulfillmentStatusDropdown ─────────────────────────────────────────────────

function FulfillmentStatusDropdown({ orderId, value }: { orderId: string; value: FulfillmentStatus }) {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const { mutate, isPending } = useMutation({
        mutationFn: (next: FulfillmentStatus) =>
            api.patch(`/orders/${orderId}/status`, { fulfillment_status: next }),
        onMutate: async (next) => {
            await qc.cancelQueries({ queryKey: ['orders'] });
            const prev = qc.getQueriesData<PaginatedOrders>({ queryKey: ['orders'] });
            qc.setQueriesData<PaginatedOrders>({ queryKey: ['orders'] }, (old) => {
                if (!old) return old;
                return { ...old, data: old.data.map((o) => o.id === orderId ? { ...o, fulfillment_status: next } : o) };
            });
            return { prev };
        },
        onError: (_err, _next, ctx) => {
            ctx?.prev?.forEach(([key, data]) => qc.setQueryData(key, data));
        },
        onSettled: () => {
            void qc.invalidateQueries({ queryKey: ['orders'] });
            void qc.invalidateQueries({ queryKey: ['order', orderId] });
        },
    });

    const options: StatusOption[] = (Object.keys(FULFILLMENT_CONFIG) as FulfillmentStatus[]).map((k) => ({
        value: k,
        labelKey: FULFILLMENT_CONFIG[k].labelKey,
        dotClass: FULFILLMENT_CONFIG[k].dot,
    }));

    return (
        <PremiumStatusDropdown
            currentValue={value}
            currentConfig={FULFILLMENT_CONFIG[value] ?? FULFILLMENT_CONFIG.preparing}
            options={options}
            canChange
            loading={isPending}
            onSelect={(v) => { if (v !== value) mutate(v as FulfillmentStatus); }}
        />
    );
}

// ── PaymentStatusDropdown ─────────────────────────────────────────────────────

function PaymentStatusDropdown({ orderId, status }: { orderId: string; status: string }) {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const [err, setErr] = useState<string | null>(null);
    const { mutate, isPending } = useMutation({
        mutationFn: (next: 'pending' | 'paid') =>
            api.patch(`/orders/${orderId}/status`, { payment_status: next }),
        onMutate: () => setErr(null),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: ['orders'] });
            void qc.invalidateQueries({ queryKey: ['order', orderId] });
        },
        onError: (e) => setErr(parseApiError(e, t('orders.paymentStatusUpdateFailed'))),
    });

    const key = normalizePaymentStatusForUi(status);
    const cfg = PAY_STATUS_CONFIG[key];

    // Only pending and paid are actionable options
    const options: StatusOption[] = [
        { value: 'paid',    labelKey: PAY_STATUS_CONFIG.paid.labelKey,    dotClass: PAY_STATUS_CONFIG.paid.dot    },
        { value: 'pending', labelKey: PAY_STATUS_CONFIG.pending.labelKey, dotClass: PAY_STATUS_CONFIG.pending.dot },
    ];

    const canChange = key === 'pending' || key === 'paid';

    return (
        <div className="flex flex-col gap-0.5" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            <PremiumStatusDropdown
                currentValue={status === 'paid' ? 'paid' : status === 'pending' ? 'pending' : key}
                currentConfig={cfg}
                options={options}
                canChange={canChange}
                loading={isPending}
                onSelect={(v) => {
                    if (v !== status) mutate(v as 'pending' | 'paid');
                }}
            />
            {err && <p className="text-[9px] leading-snug text-destructive">{err}</p>}
        </div>
    );
}

// ── KpiCard ───────────────────────────────────────────────────────────────────

function KpiCard({
    title, value, sub, icon: Icon, loading, accent,
}: {
    title: string;
    value: string;
    sub?: string;
    icon: React.ElementType;
    loading?: boolean;
    accent: 'primary' | 'amber' | 'emerald' | 'sky';
}) {
    const s = {
        primary: { bar: 'bg-primary', barGlow: 'shadow-[0_1px_8px_rgba(var(--primary-rgb),0.25)]',  iconBg: 'bg-primary/10 dark:bg-primary/20',      icon: 'text-primary'                           },
        amber:   { bar: 'bg-amber-400 dark:bg-amber-500',     barGlow: 'shadow-[0_1px_8px_rgba(251,191,36,0.2)]',    iconBg: 'bg-amber-50/80 dark:bg-amber-950/30',   icon: 'text-amber-600 dark:text-amber-400'     },
        emerald: { bar: 'bg-emerald-400 dark:bg-emerald-500', barGlow: 'shadow-[0_1px_8px_rgba(52,211,153,0.2)]',    iconBg: 'bg-emerald-50/80 dark:bg-emerald-950/30',icon: 'text-emerald-600 dark:text-emerald-400' },
        sky:     { bar: 'bg-sky-400 dark:bg-sky-500',         barGlow: 'shadow-[0_1px_8px_rgba(56,189,248,0.2)]',    iconBg: 'bg-sky-50/80 dark:bg-sky-950/30',       icon: 'text-sky-600 dark:text-sky-400'         },
    }[accent];
    return (
        <div className={cn(
            'group relative overflow-hidden rounded-2xl bg-card px-5 py-4',
            'border border-primary-border/50 dark:border-primary-border/30',
            'shadow-[0_1px_4px_rgba(0,0,0,0.05)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.25)]',
            'transition-all duration-200 hover:-translate-y-0.5',
            'hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] dark:hover:shadow-[0_4px_16px_rgba(0,0,0,0.35)]',
        )}>
            <div className={cn('absolute inset-x-0 top-0 h-[3px]', s.bar, s.barGlow)} />
            <div className="flex items-start justify-between gap-3 pt-1.5">
                <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground/80 mb-3">{title}</p>
                    {loading ? (
                        <ShimmerBlock className="h-8 w-24 rounded-lg" />
                    ) : (
                        <p className="text-[28px] font-black text-text tabular-nums leading-none tracking-tight">{value}</p>
                    )}
                    {sub && !loading && (
                        <p className="text-[10px] text-muted-foreground/70 mt-2.5 flex items-center gap-1">
                            <span className="inline-block w-1 h-1 rounded-full bg-muted-foreground/30 shrink-0" />
                            {sub}
                        </p>
                    )}
                </div>
                <div className={cn(
                    'w-11 h-11 rounded-2xl flex items-center justify-center shrink-0',
                    'transition-all duration-200 group-hover:scale-105 group-hover:rotate-3',
                    s.iconBg,
                )}>
                    <Icon className={cn('w-5 h-5', s.icon)} />
                </div>
            </div>
        </div>
    );
}

// ── FilterSelect ─────────────────────────────────────────────────────────────

function FilterSelect({
    value,
    onChange,
    options,
    placeholder,
}: {
    value: string;
    onChange: (v: string) => void;
    options: { value: string; label: string }[];
    placeholder?: string;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const selected = options.find((o) => o.value === value);
    const isDefault = value === options[0]?.value;

    useEffect(() => {
        if (!open) return;
        const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
        document.addEventListener('mousedown', h);
        return () => document.removeEventListener('mousedown', h);
    }, [open]);

    return (
        <div ref={ref} className="relative shrink-0">
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                className={cn(
                    'h-9 flex items-center gap-2 rounded-lg border px-3 pe-2.5 text-sm font-medium transition-all duration-150',
                    'focus:outline-none focus:ring-2 focus:ring-ring',
                    isDefault
                        ? 'border-primary-border bg-bg text-muted-foreground hover:text-text hover:bg-muted'
                        : 'border-primary/50 bg-primary-bg text-primary hover:bg-primary-bg',
                )}
            >
                <span>{selected?.label ?? placeholder}</span>
                <ChevronDown className={cn('w-3.5 h-3.5 opacity-60 transition-transform duration-150', open && 'rotate-180')} />
            </button>
            <AnimatePresence>
                {open && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.94, y: -6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.94, y: -6 }}
                        transition={{ duration: 0.13, ease: 'easeOut' }}
                        className="absolute top-full mt-1.5 start-0 z-30 min-w-[13rem] rounded-xl border border-primary-border bg-bg shadow-xl py-1 origin-top-start"
                    >
                        {options.map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                onClick={() => { onChange(opt.value); setOpen(false); }}
                                className={cn(
                                    'flex items-center justify-between gap-3 w-full px-3.5 py-2 text-sm text-start transition-colors',
                                    opt.value === value
                                        ? 'bg-primary-bg text-primary font-semibold'
                                        : 'text-text hover:bg-muted',
                                )}
                            >
                                {opt.label}
                                {opt.value === value && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                            </button>
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

// ── FilterBar ─────────────────────────────────────────────────────────────────

function FilterBar({
    filters,
    onChange,
    total,
}: {
    filters: Filters;
    onChange: (p: Partial<Filters>) => void;
    total: number;
}) {
    const { t } = useTranslation();
    const statusOptions = [
        { value: 'all',            label: t('orders.allStatuses')      },
        { value: 'pending',        label: t('orders.statusPending')    },
        { value: 'paid',           label: t('orders.statusPaid')       },
        { value: 'partial_refund', label: t('orders.statusPartRefund') },
        { value: 'refunded',       label: t('orders.statusRefunded')   },
        { value: 'cancelled',      label: t('orders.statusCancelled')  },
    ];

    const dirty = filters.search || filters.status !== 'all' || filters.date_from || filters.date_to;

    return (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:flex-wrap">
            {/* Search — prominent, full width on mobile */}
            <div className="relative flex-1 sm:flex-none">
                <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60 pointer-events-none" />
                <input
                    type="text"
                    placeholder={t('orders.searchPlaceholder')}
                    value={filters.search}
                    onChange={(e) => onChange({ search: e.target.value })}
                    className={cn(
                        'h-9 w-full sm:w-80 rounded-xl border bg-bg ps-10 pe-9 text-sm text-text',
                        'placeholder:text-muted-foreground/50',
                        'transition-all duration-200',
                        'focus:outline-none focus:ring-2 focus:ring-ring/40 focus:border-primary/40',
                        'focus:shadow-[0_0_0_4px_rgba(var(--ring-rgb,59,130,246),0.08)]',
                        'sm:focus:w-96',
                        filters.search
                            ? 'border-primary/40 shadow-[0_0_0_3px_rgba(var(--ring-rgb,59,130,246),0.06)]'
                            : 'border-primary-border/60 shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
                    )}
                />
                <AnimatePresence>
                    {filters.search && (
                        <motion.button
                            initial={{ opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.8 }}
                            transition={{ duration: 0.1 }}
                            onClick={() => onChange({ search: '' })}
                            className="absolute end-2.5 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded-full bg-muted text-muted-foreground hover:text-text hover:bg-muted-foreground/20 transition-colors"
                        >
                            <X className="w-3 h-3" />
                        </motion.button>
                    )}
                </AnimatePresence>
            </div>

            {/* Grouped filters */}
            <div className="flex items-center gap-1.5 flex-wrap">
                <FilterSelect
                    value={filters.status}
                    onChange={(v) => onChange({ status: v as StatusFilter })}
                    options={statusOptions}
                />

                {/* Date range */}
                <div className={cn(
                    'flex items-center gap-1 rounded-xl border px-2.5 h-9 transition-colors',
                    (filters.date_from || filters.date_to)
                        ? 'border-primary/40 bg-primary-bg/30 text-primary'
                        : 'border-primary-border/60 bg-bg',
                )}>
                    <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <input
                        type="date"
                        value={filters.date_from}
                        onChange={(e) => onChange({ date_from: e.target.value })}
                        className="bg-transparent text-sm text-text focus:outline-none w-[8.5rem]"
                        title={t('orders.filterDateFrom')}
                    />
                    <span className="text-xs text-muted-foreground/50 px-0.5">—</span>
                    <input
                        type="date"
                        value={filters.date_to}
                        onChange={(e) => onChange({ date_to: e.target.value })}
                        className="bg-transparent text-sm text-text focus:outline-none w-[8.5rem]"
                        title={t('orders.filterDateTo')}
                    />
                </div>

                <AnimatePresence>
                    {dirty && (
                        <motion.button
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            transition={{ duration: 0.12 }}
                            onClick={() => onChange({ search: '', status: 'all', date_from: '', date_to: '' })}
                            className="h-9 px-3 rounded-xl text-xs font-medium text-muted-foreground hover:text-text hover:bg-muted border border-primary-border/50 transition-colors flex items-center gap-1.5"
                        >
                            <X className="w-3 h-3" />
                            {t('common.clear')}
                        </motion.button>
                    )}
                </AnimatePresence>
            </div>

            <span className="hidden sm:block ms-auto text-xs font-medium text-muted-foreground/70 tabular-nums shrink-0">
                {t('orders.count', { count: total })}
            </span>
        </div>
    );
}

// ── SkeletonRow (div-based) ───────────────────────────────────────────────────

const GRID_COLS = '2fr 1.6fr 1.3fr 1.3fr 1.1fr 0.7fr 1.1fr 1fr';

function SkeletonRow() {
    return (
        <div
            className="hidden md:grid gap-0 px-5 py-[18px] border-b border-primary-border/40"
            style={{ gridTemplateColumns: GRID_COLS }}
        >
            <div className="pe-4 flex flex-col gap-2"><ShimmerBlock className="h-4 w-28" /><ShimmerBlock className="h-[18px] w-14 rounded-full" /></div>
            <div className="pe-4 flex items-center gap-2"><ShimmerBlock className="w-7 h-7 rounded-full shrink-0" /><ShimmerBlock className="h-3 w-20" /></div>
            <div className="pe-3 flex items-center"><ShimmerBlock className="h-[22px] w-20 rounded-full" /></div>
            <div className="pe-3 flex items-center"><ShimmerBlock className="h-[22px] w-20 rounded-full" /></div>
            <div className="pe-3 flex items-center"><ShimmerBlock className="h-3 w-16" /></div>
            <div className="pe-3 flex items-center"><ShimmerBlock className="h-3 w-6" /></div>
            <div className="pe-3 flex items-center justify-end"><ShimmerBlock className="h-3 w-14" /></div>
            <div className="flex items-center justify-end"><ShimmerBlock className="h-3 w-20" /></div>
        </div>
    );
}

function SkeletonMobileCard() {
    return (
        <div className="md:hidden px-4 py-4 border-b border-primary-border/40">
            <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex flex-col gap-2"><ShimmerBlock className="h-4 w-24" /><ShimmerBlock className="h-3 w-20" /></div>
                <div className="flex flex-col items-end gap-1.5"><ShimmerBlock className="h-5 w-16" /><ShimmerBlock className="h-[18px] w-12 rounded-full" /></div>
            </div>
            <div className="flex gap-2"><ShimmerBlock className="h-[22px] w-16 rounded-full" /><ShimmerBlock className="h-[22px] w-20 rounded-full" /></div>
        </div>
    );
}

// ── RowQuickActions ───────────────────────────────────────────────────────────

function RowQuickActions({
    order,
    onView,
}: {
    order: Order;
    onView: () => void;
}) {
    const { t } = useTranslation();
    const [copied, setCopied] = useState(false);

    function handleCopy(e: React.MouseEvent) {
        e.stopPropagation();
        navigator.clipboard.writeText(order.reference).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        }).catch(() => {});
    }

    return (
        <div className="absolute end-0 inset-y-0 flex items-center pe-4 gap-1.5 opacity-0 group-hover:opacity-100 transition-all duration-200 translate-x-2 group-hover:translate-x-0 pointer-events-none group-hover:pointer-events-auto">
            <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onView(); }}
                title={t('common.view')}
                className="w-7 h-7 flex items-center justify-center rounded-lg bg-bg border border-primary-border text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors shadow-sm"
            >
                <Eye className="w-3.5 h-3.5" />
            </button>
            <button
                type="button"
                onClick={handleCopy}
                title={copied ? t('common.copied') : t('common.copy')}
                className={cn(
                    'w-7 h-7 flex items-center justify-center rounded-lg border transition-colors shadow-sm',
                    copied
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-950/30 dark:border-emerald-800/50 dark:text-emerald-400'
                        : 'bg-bg border-primary-border text-muted-foreground hover:text-text hover:bg-muted',
                )}
            >
                {copied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            {order.customer?.phone && (
                <a
                    href={`https://wa.me/${order.customer.phone.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    title="WhatsApp"
                    className="w-7 h-7 flex items-center justify-center rounded-lg bg-bg border border-primary-border text-muted-foreground hover:text-emerald-600 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors shadow-sm"
                >
                    <MessageSquare className="w-3.5 h-3.5" />
                </a>
            )}
        </div>
    );
}

// ── OrdersTable (div-based grid, no <table>) ──────────────────────────────────

const COLS = [
    { key: 'order',       labelKey: 'orders.colOrder'         },
    { key: 'customer',    labelKey: 'orders.colCustomer'      },
    { key: 'payStatus',   labelKey: 'orders.colPaymentStatus' },
    { key: 'fulfillment', labelKey: 'orders.colFulfillment'   },
    { key: 'payment',     labelKey: 'orders.colPayment'       },
    { key: 'items',       labelKey: 'orders.colItems'         },
    { key: 'total',       labelKey: 'orders.colTotal'         },
    { key: 'date',        labelKey: 'orders.colDate'          },
] as const;

function OrdersTable({
    orders,
    loading,
    selected,
    highlightIds,
    onRowClick,
}: {
    orders: Order[];
    loading: boolean;
    selected: string | null;
    highlightIds: Set<string>;
    onRowClick: (o: Order) => void;
}) {
    const { t, i18n } = useTranslation();
    const { format: fmtCurrency } = useTenantMoney();
    const canUpdateFulfillment = useAuthStore((s) => s.can('orders.create'));

    return (
        <div className="overflow-x-auto">
            <div className="min-w-[860px]">
                {/* Header */}
                <div
                    className="hidden md:grid gap-0 border-b border-primary-border/50 px-5 py-3 bg-muted/30 dark:bg-black/15"
                    style={{ gridTemplateColumns: GRID_COLS }}
                >
                    {COLS.map((col) => (
                        <div
                            key={col.key}
                            className={cn(
                                'text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground/60',
                                (col.key === 'total' || col.key === 'date') && 'text-end',
                            )}
                        >
                            {t(col.labelKey)}
                        </div>
                    ))}
                </div>

                {/* Rows */}
                {loading ? (
                    <>
                        {Array.from({ length: 8 }).map((_, i) => (
                            <div key={i}>
                                <SkeletonRow />
                                <SkeletonMobileCard />
                            </div>
                        ))}
                    </>
                ) : orders.length === 0 ? (
                    <div className="empty-state py-20">
                        <Receipt className="w-8 h-8 text-muted-foreground/50 empty-state-icon" />
                        <p className="empty-state-title">{t('orders.noOrders')}</p>
                        <p className="empty-state-body">{t('common.tryAdjustingFilters')}</p>
                    </div>
                ) : (
                    orders.map((o, index) => {
                        const pay = primaryPayment(o.payments);
                        const isSelected = selected === o.id;
                        const isHighlighted = highlightIds.has(o.id);

                        return (
                            <motion.div
                                key={o.id}
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.18, delay: index * 0.025, ease: 'easeOut' }}
                            >
                                {/* Desktop row */}
                                <div
                                    onClick={() => onRowClick(o)}
                                    className={cn(
                                        'group hidden md:grid gap-0 px-5 py-[18px] border-b border-primary-border/40 cursor-pointer relative',
                                        'transition-all duration-200',
                                        isSelected
                                            ? 'bg-primary-bg/40 dark:bg-primary-bg/20 shadow-[inset_0_-1px_0_rgba(0,0,0,0.03)]'
                                            : 'hover:bg-primary-bg/15 dark:hover:bg-primary-bg/10 hover:shadow-[inset_0_-1px_0_rgba(0,0,0,0.02)]',
                                        isHighlighted && 'bg-primary-bg/30 dark:bg-primary-bg/20',
                                    )}
                                    style={{ gridTemplateColumns: GRID_COLS }}
                                >
                                    {/* Accent indicator stripe */}
                                    <div className={cn(
                                        'absolute start-0 inset-y-2 w-[3px] rounded-e-full transition-all duration-250',
                                        isSelected || isHighlighted
                                            ? 'bg-primary opacity-100 scale-y-100'
                                            : 'bg-primary opacity-0 scale-y-50 group-hover:opacity-40 group-hover:scale-y-100',
                                    )} />

                                    {/* col: Order */}
                                    <div className="flex flex-col gap-2 pe-4 min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="font-mono font-semibold text-[13px] text-text tracking-tight">{o.reference}</span>
                                            {isHighlighted && (
                                                <span className="rounded-full bg-primary px-2 py-px text-[9px] font-bold uppercase tracking-wide text-primary-foreground animate-pulse">
                                                    {t('orders.badgeNew')}
                                                </span>
                                            )}
                                        </div>
                                        <ChannelBadge channel={o.channel} />
                                    </div>

                                    {/* col: Customer */}
                                    <div className="flex items-center gap-2.5 pe-4 min-w-0">
                                        {o.customer ? (
                                            <>
                                                <CustomerAvatar name={o.customer.name} />
                                                <div className="min-w-0">
                                                    <p className="text-xs font-semibold text-text truncate leading-snug">{o.customer.name}</p>
                                                    {o.customer.phone && (
                                                        <p className="text-[10px] text-muted-foreground truncate mt-0.5">{o.customer.phone}</p>
                                                    )}
                                                </div>
                                            </>
                                        ) : (
                                            <span className="text-xs text-muted-foreground/70 italic">{t('orders.walkIn')}</span>
                                        )}
                                    </div>

                                    {/* col: Payment Status */}
                                    <div className="flex items-center pe-3">
                                        {canUpdateFulfillment
                                            ? <PaymentStatusDropdown orderId={o.id} status={o.status} />
                                            : <PaymentStatusPill status={o.status} />}
                                    </div>

                                    {/* col: Fulfillment Status */}
                                    <div className="flex items-center pe-3">
                                        {canUpdateFulfillment
                                            ? <FulfillmentStatusDropdown orderId={o.id} value={o.fulfillment_status ?? 'preparing'} />
                                            : <FulfillmentStatusPill status={o.fulfillment_status ?? 'preparing'} />}
                                    </div>

                                    {/* col: Payment Method */}
                                    <div className="flex items-center pe-3">
                                        {pay
                                            ? <PayMethodBadge method={pay.method} />
                                            : <span className="text-muted-foreground/40 text-sm">—</span>}
                                    </div>

                                    {/* col: Items */}
                                    <div className="flex items-center pe-3">
                                        <span className="text-sm font-semibold text-text tabular-nums">
                                            {typeof o.items_count === 'number'
                                                ? o.items_count
                                                : o.items != null
                                                  ? o.items.length
                                                  : '—'}
                                        </span>
                                    </div>

                                    {/* col: Total */}
                                    <div className="flex items-center justify-end pe-3">
                                        <span className="text-sm font-bold text-text tabular-nums tracking-tight">
                                            {fmtCurrency(o.total)}
                                        </span>
                                    </div>

                                    {/* col: Date */}
                                    <div className="flex items-center justify-end">
                                        <span className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                                            {fmtDate(o.created_at, i18n.language)}
                                        </span>
                                    </div>

                                    {/* Quick actions — appear on hover */}
                                    <RowQuickActions order={o} onView={() => onRowClick(o)} />
                                </div>

                                {/* Mobile card */}
                                <div
                                    onClick={() => onRowClick(o)}
                                    className={cn(
                                        'md:hidden px-4 py-4 border-b border-primary-border/40 cursor-pointer',
                                        'transition-all duration-200 active:scale-[0.99] select-none',
                                        isSelected
                                            ? 'bg-primary-bg/30 border-s-2 border-s-primary'
                                            : 'hover:bg-primary-bg/15',
                                    )}
                                >
                                    <div className="flex items-start justify-between gap-3 mb-3">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2 mb-1.5">
                                                <span className="font-mono font-bold text-[13px] text-text">{o.reference}</span>
                                                {isHighlighted && (
                                                    <span className="rounded-full bg-primary px-2 py-px text-[9px] font-bold uppercase text-primary-foreground animate-pulse">
                                                        {t('orders.badgeNew')}
                                                    </span>
                                                )}
                                            </div>
                                            {o.customer ? (
                                                <div className="flex items-center gap-1.5">
                                                    <CustomerAvatar name={o.customer.name} />
                                                    <p className="text-xs font-medium text-text truncate">{o.customer.name}</p>
                                                </div>
                                            ) : (
                                                <p className="text-xs text-muted-foreground/70 italic">{t('orders.walkIn')}</p>
                                            )}
                                        </div>
                                        <div className="flex flex-col items-end gap-2 shrink-0">
                                            <span className="text-base font-bold text-text tabular-nums tracking-tight">{fmtCurrency(o.total)}</span>
                                            <ChannelBadge channel={o.channel} />
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <PaymentStatusPill status={o.status} />
                                        <FulfillmentStatusPill status={o.fulfillment_status ?? 'preparing'} />
                                    </div>
                                    <p className="text-[10px] text-muted-foreground mt-2.5 tabular-nums">
                                        {fmtDateTime(o.created_at, i18n.language)}
                                    </p>
                                </div>
                            </motion.div>
                        );
                    })
                )}
            </div>
        </div>
    );
}

// ── Pagination ────────────────────────────────────────────────────────────────

function buildPageNumbers(page: number, totalPages: number): (number | '…')[] {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages: (number | '…')[] = [1];
    if (page > 3) pages.push('…');
    for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) pages.push(i);
    if (page < totalPages - 2) pages.push('…');
    pages.push(totalPages);
    return pages;
}

function Pagination({ page, total, pageSize, onChange }: {
    page: number; total: number; pageSize: number; onChange: (p: number) => void;
}) {
    const { t } = useTranslation();
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const from = Math.min((page - 1) * pageSize + 1, total);
    const to   = Math.min(page * pageSize, total);
    const pages = buildPageNumbers(page, totalPages);

    const navBtn = cn(
        'flex items-center justify-center w-8 h-8 rounded-xl text-xs font-semibold transition-all duration-150',
        'border border-primary-border/50 text-muted-foreground bg-bg',
        'hover:text-text hover:bg-muted hover:border-primary-border',
        'disabled:opacity-25 disabled:pointer-events-none',
    );

    return (
        <div className="flex items-center justify-between gap-4 pt-2.5">
            {/* Count info */}
            <p className="text-xs text-muted-foreground/70 tabular-nums shrink-0">
                {total === 0 ? t('common.noResults') : t('common.showingOf', { from, to, total })}
            </p>

            {totalPages > 1 && (
                <div className="flex items-center gap-1">
                    <button disabled={page === 1} onClick={() => onChange(page - 1)} className={navBtn}>
                        <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                    </button>

                    {pages.map((p, i) =>
                        p === '…' ? (
                            <span key={`e${i}`} className="w-7 text-center text-xs text-muted-foreground/40 select-none">·</span>
                        ) : (
                            <motion.button
                                key={p}
                                onClick={() => onChange(p as number)}
                                whileTap={{ scale: 0.92 }}
                                className={cn(
                                    'flex items-center justify-center w-8 h-8 rounded-xl text-xs font-semibold transition-all duration-150',
                                    p === page
                                        ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/20'
                                        : 'text-muted-foreground hover:text-text hover:bg-muted border border-transparent hover:border-primary-border/50',
                                )}
                            >
                                {p}
                            </motion.button>
                        )
                    )}

                    <button disabled={page >= totalPages} onClick={() => onChange(page + 1)} className={navBtn}>
                        <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                    </button>
                </div>
            )}
        </div>
    );
}

// ── OrderSettingsModal ────────────────────────────────────────────────────────

function OrderSettingsModal({
    open,
    onClose,
}: {
    open: boolean;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const canManage = useAuthStore((s) => s.can('branding.manage'));
    const [draft, setDraft] = useState<FulfillmentStatus>('preparing');
    const [reservationsEnabled, setReservationsEnabled] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const { data, isLoading } = useQuery<VendorSettingsResponse>({
        queryKey: ['vendor-settings'],
        queryFn: () => api.get('/vendor/settings').then((r) => r.data),
        enabled: open,
    });

    useEffect(() => {
        if (!open) return;
        if (!data?.data?.default_order_status) return;
        setDraft(data.data.default_order_status);
        setReservationsEnabled(!!data.data.reservations_enabled);
    }, [open, data?.data?.default_order_status, data?.data?.reservations_enabled]);

    const { mutate, isPending } = useMutation({
        mutationFn: (payload: { default_order_status: FulfillmentStatus; reservations_enabled: boolean }) =>
            api.put('/vendor/settings', payload),
        onSuccess: () => {
            setError(null);
            void qc.invalidateQueries({ queryKey: ['vendor-settings'] });
            onClose();
        },
        onError: (e) => {
            setError(parseApiError(e, t('orders.settingsSaveFailed')));
        },
    });

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel">
                <div className="modal-header">
                    <div>
                        <h3 className="modal-title">{t('orders.settingsTitle')}</h3>
                        <p className="modal-subtitle">{t('orders.settingsSubtitle')}</p>
                    </div>
                    <button type="button" onClick={onClose} className="modal-close">
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <div className="modal-body">
                    {isLoading ? (
                        <div className="flex h-20 items-center justify-center text-sm text-muted-foreground">
                            <Loader2 className="me-2 h-4 w-4 animate-spin" />
                            {t('common.loading')}
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <label className="block">
                                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    {t('orders.defaultOrderStatus')}
                                </span>
                                <select
                                    value={draft}
                                    onChange={(e) => setDraft(e.target.value as FulfillmentStatus)}
                                    disabled={!canManage || isPending}
                                    className="w-full"
                                >
                                    <option value="preparing">{t('orders.fulfillment.preparing')}</option>
                                    <option value="ready">{t('orders.fulfillment.ready')}</option>
                                    <option value="completed">{t('orders.fulfillment.completed')}</option>
                                    <option value="cancelled">{t('orders.fulfillment.cancelled')}</option>
                                </select>
                            </label>
                            <div className="rounded-lg border border-primary-border bg-card p-3">
                                <label className="inline-flex w-full cursor-pointer items-start justify-between gap-3 text-sm">
                                    <span className="flex flex-col">
                                        <span className="font-medium text-text">{t('reservations.enableReservations')}</span>
                                        <span className="text-xs text-muted-foreground mt-0.5">{t('reservations.enableReservationsHint')}</span>
                                    </span>
                                    <button
                                        type="button"
                                        role="switch"
                                        aria-checked={reservationsEnabled}
                                        disabled={!canManage || isPending}
                                        onClick={() => setReservationsEnabled((p) => !p)}
                                        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-60 ${reservationsEnabled ? 'bg-primary' : 'bg-muted'}`}
                                    >
                                        <span
                                            className={`pointer-events-none absolute top-1/2 block h-4 w-4 -translate-y-1/2 rounded-full bg-card shadow-sm transition-[inset-inline-start] duration-200 ease-out ${reservationsEnabled ? 'start-[calc(100%-1rem-0.125rem)]' : 'start-0.5'}`}
                                        />
                                    </button>
                                </label>
                            </div>
                            {!canManage && <p className="text-xs text-muted-foreground">{t('orders.settingsReadOnly')}</p>}
                            {error && <p className="text-xs text-destructive">{error}</p>}
                        </div>
                    )}
                </div>

                <div className="modal-footer">
                    <button type="button" onClick={onClose} className="btn btn-ghost">
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={() => mutate({ default_order_status: draft, reservations_enabled: reservationsEnabled })}
                        disabled={
                            !canManage || isPending || isLoading ||
                            (draft === (data?.data.default_order_status ?? 'preparing') &&
                             reservationsEnabled === (data?.data.reservations_enabled ?? false))
                        }
                        className="btn btn-primary"
                    >
                        {isPending ? t('common.saving') : t('common.save')}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── RefundModal ───────────────────────────────────────────────────────────────

interface RefundLineState {
    order_item_id: string;
    product_name: string;
    unit_price: number;
    max_qty: number;
    selected: boolean;
    qty: number;
}

function RefundModal({
    order,
    onClose,
    onSuccess,
}: {
    order: Order;
    onClose: () => void;
    onSuccess: () => void;
}) {
    const { t } = useTranslation();
    const { format: fmtCurrency } = useTenantMoney();
    const [lines, setLines] = useState<RefundLineState[]>(
        (order.items ?? []).map((i) => ({
            order_item_id: i.id,
            product_name:  i.product_name,
            unit_price:    Number(i.unit_price),
            max_qty:       Number(i.quantity),
            selected:      true,
            qty:           Number(i.quantity),
        }))
    );
    const [reason, setReason] = useState('');
    const [method, setMethod] = useState<PayMethod>('cash');
    const [error, setError]   = useState<string | null>(null);
    const reasonRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => { reasonRef.current?.focus(); }, []);

    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [onClose]);

    const selected    = lines.filter((l) => l.selected);
    const refundTotal = selected.reduce((s, l) => s + l.unit_price * l.qty, 0);

    const { mutate, isPending } = useMutation({
        mutationFn: () =>
            api.post(`/orders/${order.id}/refunds`, {
                reason,
                payment_method: method,
                items: selected.map((l) => ({ order_item_id: l.order_item_id, quantity: l.qty })),
            }),
        onSuccess: () => onSuccess(),
        onError: (err) => setError(parseApiError(err, t('orders.somethingWrong'))),
    });

    function toggle(id: string) {
        setLines((ls) => ls.map((l) => l.order_item_id === id ? { ...l, selected: !l.selected } : l));
    }

    function setQty(id: string, qty: number) {
        setLines((ls) => ls.map((l) =>
            l.order_item_id === id ? { ...l, qty: Math.max(1, Math.min(qty, l.max_qty)) } : l
        ));
    }

    function submit() {
        setError(null);
        if (!reason.trim())        { setError(t('orders.reasonRequired')); return; }
        if (selected.length === 0) { setError(t('orders.selectItem')); return; }
        mutate();
    }

    const methodKeys: Record<string, string> = {
        cash: 'orders.cash', card: 'orders.card', wallet: 'orders.wallet', other: 'orders.other',
    };

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel modal-panel-lg max-h-[90dvh] flex flex-col">
                <div className="modal-header shrink-0">
                    <div className="flex items-center gap-2">
                        <RotateCcw className="w-4 h-4 text-muted-foreground" />
                        <h2 className="modal-title">{t('orders.refundTitle')}</h2>
                        <span className="text-xs text-muted-foreground">— {order.reference}</span>
                    </div>
                    <button onClick={onClose} className="modal-close">
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
                    {/* Items */}
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                            {t('orders.sectionItems')}
                        </p>
                        <div className="space-y-1">
                            {lines.map((l) => (
                                <div
                                    key={l.order_item_id}
                                    className={cn(
                                        'flex items-center gap-3 rounded-lg px-3 py-2.5 border transition-colors',
                                        l.selected ? 'border-primary-border bg-muted' : 'border-transparent opacity-50'
                                    )}
                                >
                                    <input
                                        type="checkbox"
                                        checked={l.selected}
                                        onChange={() => toggle(l.order_item_id)}
                                        className="w-4 h-4 rounded border-primary-border accent-foreground cursor-pointer shrink-0"
                                    />
                                    <span className="flex-1 text-sm text-text truncate">{l.product_name}</span>
                                    <span className="text-xs text-muted-foreground tabular-nums shrink-0">{fmtCurrency(l.unit_price)}</span>
                                    {l.selected && (
                                        <div className="flex items-center gap-1 shrink-0">
                                            <button
                                                onClick={() => setQty(l.order_item_id, l.qty - 1)}
                                                disabled={l.qty <= 1}
                                                className="w-6 h-6 rounded bg-bg border border-primary-border text-muted-foreground hover:text-text disabled:opacity-30 flex items-center justify-center transition-colors"
                                            >
                                                <Minus className="w-2.5 h-2.5" />
                                            </button>
                                            <span className="w-6 text-center text-xs font-semibold text-text tabular-nums">{l.qty}</span>
                                            <button
                                                onClick={() => setQty(l.order_item_id, l.qty + 1)}
                                                disabled={l.qty >= l.max_qty}
                                                className="w-6 h-6 rounded bg-bg border border-primary-border text-muted-foreground hover:text-text disabled:opacity-30 flex items-center justify-center transition-colors"
                                            >
                                                <Plus className="w-2.5 h-2.5" />
                                            </button>
                                            <span className="text-[10px] text-muted-foreground ms-1">/ {l.max_qty}</span>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    {selected.length > 0 && (
                        <div className="flex justify-between items-center px-3 py-2.5 rounded-lg bg-muted">
                            <span className="text-xs text-muted-foreground">{t('orders.estimatedRefund')}</span>
                            <span className="text-sm font-semibold text-text tabular-nums">{fmtCurrency(refundTotal)}</span>
                        </div>
                    )}

                    {/* Method */}
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                            {t('orders.refundVia')}
                        </p>
                        <div className="flex gap-1.5">
                            {(['cash', 'card', 'wallet', 'other'] as PayMethod[]).map((m) => (
                                <button
                                    key={m}
                                    onClick={() => setMethod(m)}
                                    className={cn(
                                        'flex-1 h-9 rounded-lg border text-xs font-medium transition-all',
                                        method === m
                                            ? 'border-primary-border bg-primary-bg text-primary ring-1 ring-primary-border'
                                            : 'border-primary-border text-muted-foreground hover:text-text hover:bg-muted'
                                    )}
                                >
                                    {t(methodKeys[m])}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Reason */}
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                            {t('orders.reasonLabel')}
                        </p>
                        <textarea
                            ref={reasonRef}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder={t('orders.reasonPlaceholder')}
                            rows={3}
                            className="w-full resize-none"
                        />
                    </div>

                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <p>{error}</p>
                        </div>
                    )}
                </div>

                <div className="modal-footer">
                    <button onClick={onClose} className="btn btn-ghost">
                        {t('common.cancel')}
                    </button>
                    <button
                        onClick={submit}
                        disabled={isPending || selected.length === 0}
                        className="btn btn-primary flex-1"
                    >
                        {isPending
                            ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('common.processing')}</>
                            : t('orders.refundAmount', { amount: fmtCurrency(refundTotal) })}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── OrderSlideOver ────────────────────────────────────────────────────────────

function DetailRow({ label, value, bold }: { label: React.ReactNode; value: React.ReactNode; bold?: boolean }) {
    return (
        <div className="flex items-center justify-between py-2 border-b border-primary-border/40 last:border-0">
            <span className="text-xs text-muted-foreground shrink-0">{label}</span>
            <span className={cn('text-xs text-text text-end ms-4', bold && 'font-semibold')}>{value}</span>
        </div>
    );
}

function OrderTimeline({
    createdAt,
    paidAt,
    fulfillment,
    lang,
}: {
    createdAt: string;
    paidAt: string | null;
    fulfillment: FulfillmentStatus;
    lang: string;
}) {
    const { t } = useTranslation();
    const steps = [
        { key: 'created',     label: t('orders.sectionDetails'), time: createdAt,  done: true },
        { key: 'paid',        label: t('orders.statusPaid'),     time: paidAt,     done: !!paidAt },
        { key: 'fulfillment', label: t(FULFILLMENT_CONFIG[fulfillment]?.labelKey ?? 'orders.fulfillment.preparing'), time: null, done: fulfillment === 'completed' },
    ] as const;

    return (
        <div className="flex items-start gap-0 relative">
            {steps.map((step, idx) => (
                <div key={step.key} className={cn('flex-1 flex flex-col items-center', idx !== steps.length - 1 && 'relative')}>
                    <div className="flex items-center w-full">
                        <div className={cn(
                            'w-3 h-3 rounded-full shrink-0 z-10 border-2',
                            step.done
                                ? 'bg-primary border-primary'
                                : 'bg-bg border-primary-border',
                        )} />
                        {idx < steps.length - 1 && (
                            <div className={cn('flex-1 h-px', step.done ? 'bg-primary' : 'bg-primary-border')} />
                        )}
                    </div>
                    <div className="w-full pt-1.5 pe-1">
                        <p className={cn('text-[10px] font-semibold', step.done ? 'text-text' : 'text-muted-foreground')}>
                            {step.label}
                        </p>
                        {step.time && (
                            <p className="text-[9px] text-muted-foreground mt-0.5">
                                {fmtDate(step.time, lang)}
                            </p>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
}

function OrderSlideOver({
    orderId,
    open,
    onClose,
}: {
    orderId: string | null;
    open: boolean;
    onClose: () => void;
}) {
    const { t, i18n } = useTranslation();
    const { format: fmtCurrency } = useTenantMoney();
    const canUpdateFulfillment = useAuthStore((s) => s.can('orders.create'));
    const [showRefund, setShowRefund]   = useState(false);
    const [refundDone, setRefundDone]   = useState(false);
    const [printingPdf, setPrintingPdf] = useState(false);
    const qc = useQueryClient();
    const isRtl = i18n.dir() === 'rtl';

    const handlePrintInvoice = async () => {
        if (!orderId) return;
        setPrintingPdf(true);
        try {
            const res = await api.get(`/orders/${orderId}/invoice`, { responseType: 'blob' });
            const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
            const a   = document.createElement('a');
            a.href = url;
            a.download = `invoice-${order?.reference ?? orderId}.pdf`;
            a.click();
            URL.revokeObjectURL(url);
        } catch {
            // silently fail
        } finally {
            setPrintingPdf(false);
        }
    };

    const { data, isLoading } = useQuery<{ data: Order }>({
        queryKey: ['order', orderId],
        queryFn:  () => api.get(`/orders/${orderId}`).then((r) => r.data),
        enabled:  !!orderId,
        staleTime: 30 * 1000,
    });

    const order = data?.data;

    useEffect(() => {
        if (!open) return;
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !showRefund) { e.stopPropagation(); onClose(); }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [open, onClose, showRefund]);

    useEffect(() => { setShowRefund(false); setRefundDone(false); }, [orderId]);

    function handleRefundSuccess() {
        setShowRefund(false);
        setRefundDone(true);
        qc.invalidateQueries({ queryKey: ['orders'] });
        qc.invalidateQueries({ queryKey: ['order', orderId] });
    }

    const canRefund = order &&
        order.status !== 'refunded' &&
        order.status !== 'void' &&
        order.status !== 'cancelled';

    return (
        <>
            <AnimatePresence>
                {open && (
                    <>
                        {/* Backdrop */}
                        <motion.div
                            key="orders-backdrop"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            onClick={onClose}
                            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
                        />

                        {/* Drawer — RTL-aware spring slide */}
                        <motion.div
                            key="orders-drawer"
                            initial={{ x: isRtl ? '-100%' : '100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: isRtl ? '-100%' : '100%' }}
                            transition={{ type: 'spring', damping: 30, stiffness: 340, mass: 0.9 }}
                            className={cn(
                                'fixed inset-y-0 z-50 w-full sm:w-[460px] flex flex-col',
                                'bg-bg dark:bg-card',
                                'shadow-[−8px_0_32px_rgba(0,0,0,0.12)] dark:shadow-[-8px_0_48px_rgba(0,0,0,0.5)]',
                                isRtl ? 'left-0 border-e border-primary-border/50' : 'right-0 border-s border-primary-border/50',
                            )}
                        >
                {/* Header — elevated surface */}
                <div className="flex items-start justify-between px-5 pt-5 pb-4 border-b border-primary-border/40 bg-card/50 dark:bg-black/20 shrink-0">
                    <div className="min-w-0 pe-4 flex-1">
                        {order ? (
                            <>
                                <div className="flex items-center gap-2.5 mb-0.5">
                                    <h2 className="text-base font-bold text-text leading-none tracking-tight">{order.reference}</h2>
                                    <ChannelBadge channel={order.channel} />
                                </div>
                                <p className="text-[11px] text-muted-foreground/70 mb-3.5">
                                    {fmtDateTime(order.created_at, i18n.language)}
                                </p>
                                {/* Status dropdowns side-by-side */}
                                <div className="grid grid-cols-2 gap-2">
                                    <div className="flex flex-col gap-1.5">
                                        <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground/60">
                                            {t('orders.colPaymentStatus')}
                                        </p>
                                        {canUpdateFulfillment
                                            ? <PaymentStatusDropdown orderId={order.id} status={order.status} />
                                            : <PaymentStatusPill status={order.status} />}
                                    </div>
                                    <div className="flex flex-col gap-1.5">
                                        <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground/60">
                                            {t('orders.colFulfillment')}
                                        </p>
                                        {canUpdateFulfillment
                                            ? <FulfillmentStatusDropdown orderId={order.id} value={order.fulfillment_status ?? 'preparing'} />
                                            : <FulfillmentStatusPill status={order.fulfillment_status ?? 'preparing'} />}
                                    </div>
                                </div>
                            </>
                        ) : (
                            <ShimmerBlock className="h-5 w-32 rounded-lg" />
                        )}
                    </div>
                    <button
                        onClick={onClose}
                        className="shrink-0 w-7 h-7 flex items-center justify-center rounded-xl text-muted-foreground hover:text-text hover:bg-muted/80 transition-colors"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto scrollbar-thin">
                    {isLoading || !order ? (
                        <div className="p-5 space-y-3">
                            {Array.from({ length: 6 }).map((_, i) => (
                                <ShimmerBlock key={i} className="h-8 rounded-xl" />
                            ))}
                        </div>
                    ) : (
                        <div className="p-4 space-y-3">
                            {/* Refund done banner */}
                            {refundDone && (
                                <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200/60 dark:bg-emerald-950/20 dark:border-emerald-700/30">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">{t('orders.refundIssued')}</p>
                                </div>
                            )}

                            {/* Timeline */}
                            <section className="rounded-xl border border-primary-border/40 bg-card/60 dark:bg-black/15 p-3.5">
                                <OrderTimeline
                                    createdAt={order.created_at}
                                    paidAt={order.paid_at}
                                    fulfillment={order.fulfillment_status ?? 'preparing'}
                                    lang={i18n.language}
                                />
                            </section>

                            {/* Customer */}
                            {order.customer && (
                                <section className="rounded-xl border border-primary-border/40 bg-card/60 dark:bg-black/10 p-3">
                                    <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground/50 mb-2.5">
                                        {t('orders.labelCustomer')}
                                    </p>
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <CustomerAvatar name={order.customer.name} />
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-text">{order.customer.name}</p>
                                                {order.customer.phone && (
                                                    <p className="text-xs text-muted-foreground mt-0.5">{order.customer.phone}</p>
                                                )}
                                            </div>
                                        </div>
                                        {order.customer.phone && (
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <a
                                                    href={`tel:${order.customer.phone}`}
                                                    onClick={(e) => e.stopPropagation()}
                                                    title={t('common.call')}
                                                    className="w-8 h-8 flex items-center justify-center rounded-lg border border-primary-border text-muted-foreground hover:text-primary hover:border-primary/40 hover:bg-primary-bg/50 transition-colors"
                                                >
                                                    <Phone className="w-3.5 h-3.5" />
                                                </a>
                                                <a
                                                    href={`https://wa.me/${order.customer.phone.replace(/\D/g, '')}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={(e) => e.stopPropagation()}
                                                    title="WhatsApp"
                                                    className="w-8 h-8 flex items-center justify-center rounded-lg border border-primary-border text-muted-foreground hover:text-emerald-600 hover:border-emerald-300 dark:hover:border-emerald-700 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 transition-colors"
                                                >
                                                    <MessageSquare className="w-3.5 h-3.5" />
                                                </a>
                                            </div>
                                        )}
                                    </div>
                                </section>
                            )}

                            {/* Details */}
                            <section>
                                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground/50 mb-1.5 px-0.5">
                                    {t('orders.sectionDetails')}
                                </p>
                                <div className="rounded-xl border border-primary-border/40 bg-card/60 dark:bg-black/10 px-3">
                                    <DetailRow label={t('orders.labelCashier')} value={order.cashier.name} />
                                    {!order.customer && (
                                        <DetailRow
                                            label={t('orders.labelCustomer')}
                                            value={<span className="text-muted-foreground italic text-xs">{t('orders.walkIn')}</span>}
                                        />
                                    )}
                                    {order.note && <DetailRow label={t('orders.labelNote')} value={order.note} />}
                                </div>
                            </section>

                            {/* Tracking link */}
                            <OrderTrackingLink
                                reference={order.reference}
                                trackingToken={order.tracking_token}
                            />

                            {/* Items */}
                            {order.items && order.items.length > 0 && (
                                <section>
                                    <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground/50 mb-1.5 px-0.5">
                                        {t('orders.sectionItems')}
                                    </p>
                                    <div className="rounded-xl border border-primary-border/40 bg-card/60 dark:bg-black/10 px-3 divide-y divide-primary-border/30">
                                        {order.items.map((item) => (
                                            <div key={item.id} className="flex items-start justify-between py-2.5 gap-3">
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-xs font-semibold text-text truncate">{item.product_name}</p>
                                                    <p className="text-[11px] text-muted-foreground/70 mt-0.5">
                                                        {item.quantity} × {fmtCurrency(item.unit_price)}
                                                        {Number(item.discount) > 0 && (
                                                            <span className="ms-1.5 text-amber-600 dark:text-amber-400">
                                                                − {fmtCurrency(item.discount)}
                                                            </span>
                                                        )}
                                                    </p>
                                                </div>
                                                <span className="text-xs font-bold text-text tabular-nums shrink-0">
                                                    {fmtCurrency(item.total)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </section>
                            )}

                            {/* Summary */}
                            <section>
                                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground/50 mb-1.5 px-0.5">
                                    {t('orders.sectionSummary')}
                                </p>
                                <div className="rounded-xl border border-primary-border/40 bg-card/60 dark:bg-black/10 overflow-hidden">
                                    <div className="px-3">
                                        <DetailRow label={t('orders.labelSubtotal')} value={fmtCurrency(order.subtotal)} />
                                        {Number(order.discount) > 0 && (
                                            <DetailRow
                                                label={t('orders.labelDiscount')}
                                                value={<span className="text-amber-600 dark:text-amber-400 font-semibold">− {fmtCurrency(order.discount)}</span>}
                                            />
                                        )}
                                        <DetailRow label={t('orders.labelTax')} value={fmtCurrency(order.tax)} />
                                    </div>
                                    <div className="flex items-center justify-between px-3 py-3 bg-primary-bg/30 dark:bg-primary/5 border-t border-primary-border/30">
                                        <span className="text-sm font-bold text-text">{t('orders.labelTotal')}</span>
                                        <span className="text-[17px] font-black text-primary tabular-nums tracking-tight">{fmtCurrency(order.total)}</span>
                                    </div>
                                </div>
                            </section>

                            {/* Payments */}
                            {order.payments && order.payments.length > 0 && (
                                <section>
                                    <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground/50 mb-1.5 px-0.5">
                                        {t('orders.sectionPayments')}
                                    </p>
                                    <div className="rounded-xl border border-primary-border/40 bg-card/60 dark:bg-black/10 px-3">
                                        {order.payments.map((p, i) => (
                                            <DetailRow
                                                key={i}
                                                label={<PayMethodBadge method={p.method} />}
                                                value={fmtCurrency(p.amount)}
                                            />
                                        ))}
                                    </div>
                                </section>
                            )}

                            {/* Refunds */}
                            {order.refunds && order.refunds.length > 0 && (
                                <section>
                                    <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground/50 mb-1.5 px-0.5">
                                        {t('orders.sectionRefunds')}
                                    </p>
                                    <div className="space-y-1.5">
                                        {order.refunds.map((r) => (
                                            <div
                                                key={r.id}
                                                className="rounded-xl border border-primary-border/40 bg-red-50/30 dark:bg-red-950/10 px-3 py-2.5 space-y-1"
                                            >
                                                <div className="flex items-center justify-between">
                                                    <span className="text-sm font-semibold text-text">{fmtCurrency(r.total)}</span>
                                                    <span className="text-[11px] text-muted-foreground">{fmtDate(r.created_at, i18n.language)}</span>
                                                </div>
                                                <p className="text-[11px] text-muted-foreground">{r.reason}</p>
                                            </div>
                                        ))}
                                    </div>
                                </section>
                            )}
                        </div>
                    )}
                </div>

                {/* Footer */}
                {order && (
                    <div className="shrink-0 px-4 py-3.5 border-t border-primary-border/40 bg-card/50 dark:bg-black/20">
                        {/* Primary CTA row */}
                        <div className="flex items-center gap-2 mb-2.5">
                            {canUpdateFulfillment && order.fulfillment_status !== 'completed' && order.fulfillment_status !== 'cancelled' && (
                                <FulfillmentStatusDropdown orderId={order.id} value={order.fulfillment_status ?? 'preparing'} />
                            )}
                            {canUpdateFulfillment && (order.status === 'pending') && (
                                <div className="flex-1" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                                    <PaymentStatusDropdown orderId={order.id} status={order.status} />
                                </div>
                            )}
                        </div>
                        {/* Secondary actions */}
                        <div className="flex items-center gap-2">
                            <button
                                onClick={handlePrintInvoice}
                                disabled={printingPdf}
                                className="flex-1 h-9 rounded-xl border border-primary-border text-xs font-semibold text-muted-foreground hover:text-text hover:bg-muted transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                            >
                                {printingPdf
                                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    : <Printer className="w-3.5 h-3.5" />}
                                {printingPdf ? t('orders.generatingPdf') : t('orders.printInvoice')}
                            </button>
                            {canRefund && order.items && (
                                <button
                                    onClick={() => setShowRefund(true)}
                                    className="flex-1 h-9 rounded-xl border border-primary-border text-xs font-semibold text-muted-foreground hover:text-destructive hover:border-destructive/40 hover:bg-destructive/5 transition-colors flex items-center justify-center gap-2"
                                >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    {t('orders.issueRefund')}
                                </button>
                            )}
                        </div>
                    </div>
                )}
                        </motion.div>
                    </>
                    )}
            </AnimatePresence>

            {showRefund && order?.items && (
                <RefundModal
                    order={order}
                    onClose={() => setShowRefund(false)}
                    onSuccess={handleRefundSuccess}
                />
            )}
        </>
    );
}

// ── Page ──────────────────────────────────────────────────────────────────────

const PAGE_SIZE = 20;

export default function OrdersPage() {
    const { t } = useTranslation();
    const { format: fmtCurrency } = useTenantMoney();
    const [searchParams] = useSearchParams();
    const [filters, setFilters] = useState<Filters>({
        search: searchParams.get('search') ?? '', status: 'all', date_from: '', date_to: '',
    });
    const [channel, setChannel]         = useState<Channel>('all');
    const [page, setPage]               = useState(1);
    const [selectedId, setSelectedId]   = useState<string | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [highlightIds, setHighlightIds] = useState<Set<string>>(() => new Set());

    const debouncedSearch = useDebouncedValue(filters.search);

    useEffect(() => {
        try {
            const raw = sessionStorage.getItem('highlight_order_ids');
            if (!raw) return;
            const ids = JSON.parse(raw) as string[];
            sessionStorage.removeItem('highlight_order_ids');
            if (Array.isArray(ids) && ids.length) {
                setHighlightIds((prev) => new Set([...prev, ...ids]));
                setSelectedId((prev) => prev ?? ids[0] ?? null);
            }
        } catch {
            /* ignore */
        }
    }, []);

    useEffect(() => {
        const h = searchParams.get('highlight');
        if (!h) return;
        setHighlightIds((prev) => new Set(prev).add(h));
        setSelectedId(h);
    }, [searchParams]);

    useEffect(() => {
        if (!highlightIds.size) return;
        const timer = window.setTimeout(() => setHighlightIds(new Set()), 25_000);
        return () => window.clearTimeout(timer);
    }, [highlightIds]);

    // Main orders query
    const { data, isLoading, isError } = useQuery<PaginatedOrders>({
        queryKey: ['orders', debouncedSearch, filters.status, filters.date_from, filters.date_to, channel, page],
        queryFn: () =>
            api.get('/orders', {
                params: {
                    search:    debouncedSearch || undefined,
                    status:    mapOrderListStatusToApiParam(filters.status),
                    channel:   channel !== 'all' ? channel : undefined,
                    date_from: filters.date_from || undefined,
                    date_to:   filters.date_to   || undefined,
                    per_page:  PAGE_SIZE,
                    page,
                },
            }).then((r) => r.data),
        staleTime: 60 * 1000,
        placeholderData: (prev) => prev,
    });

    // KPI queries
    const { data: pendingMeta } = useQuery<PaginatedOrders>({
        queryKey: ['orders-kpi-pending'],
        queryFn: () => api.get('/orders', { params: { status: 'pending', per_page: 1 } }).then((r) => r.data),
        staleTime: 3 * 60 * 1000,
    });

    const { data: onlineMeta } = useQuery<PaginatedOrders>({
        queryKey: ['orders-kpi-online'],
        queryFn: () => api.get('/orders', { params: { channel: 'online', per_page: 1 } }).then((r) => r.data),
        staleTime: 3 * 60 * 1000,
    });

    function handleFilterChange(patch: Partial<Filters>) {
        setFilters((f) => ({ ...f, ...patch }));
        setPage(1);
    }

    function handleChannelChange(c: Channel) {
        setChannel(c);
        setPage(1);
    }

    const orders       = data?.data ?? [];
    const totalOrders  = data?.meta.total ?? 0;
    const pendingCount = pendingMeta?.meta.total ?? 0;
    const onlineCount  = onlineMeta?.meta.total ?? 0;
    const pageRevenue  = orders.reduce((s, o) => s + Number(o.total), 0);

    return (
        <>
            <div className="space-y-4">
                {/* Page header */}
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-bold text-text tracking-tight leading-tight">{t('orders.title')}</h1>
                        <p className="text-xs text-muted-foreground/70 mt-0.5 tabular-nums">{t('orders.count', { count: totalOrders })}</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-primary-border/60 bg-bg px-3 text-xs font-semibold text-muted-foreground hover:text-text hover:bg-muted transition-all duration-150 shrink-0"
                    >
                        <SlidersHorizontal className="h-3 w-3" />
                        {t('orders.settingsButton')}
                    </button>
                </div>

                {/* Error state */}
                {isError && (
                    <div className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-xs text-destructive/80">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        {t('orders.loadError')}
                    </div>
                )}

                {/* KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    {([
                        { title: t('orders.kpiTotal'),   value: String(totalOrders),     icon: ShoppingBag, loading: isLoading,    accent: 'primary'  as const },
                        { title: t('orders.kpiPending'), value: String(pendingCount),    icon: Clock,       loading: !pendingMeta, accent: 'amber'    as const },
                        { title: t('orders.kpiOnline'),  value: String(onlineCount),     icon: Globe,       loading: !onlineMeta,  accent: 'sky'      as const },
                        { title: t('orders.kpiRevenue'), value: fmtCurrency(pageRevenue),icon: TrendingUp,  loading: isLoading,    accent: 'emerald'  as const, sub: t('common.thisPage') },
                    ] as const).map((card, i) => (
                        <motion.div
                            key={card.title}
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.25, delay: i * 0.06, ease: 'easeOut' }}
                        >
                            <KpiCard {...card} />
                        </motion.div>
                    ))}
                </div>

                {/* Store tracking link */}
                <StoreTrackingLink />

                {/* Channel Tabs + Filters — sticky toolbar */}
                <div className="sticky top-0 z-10 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-2.5 bg-bg/95 dark:bg-bg/98 backdrop-blur-xl border-b border-primary-border/40 shadow-[0_1px_0_0_rgba(0,0,0,0.03)] dark:shadow-[0_1px_0_0_rgba(0,0,0,0.15)]">
                    <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-3">
                            <ChannelTabs value={channel} onChange={handleChannelChange} />
                            <span className="sm:hidden text-xs font-medium text-muted-foreground/70 tabular-nums">
                                {t('orders.count', { count: totalOrders })}
                            </span>
                        </div>
                        <FilterBar filters={filters} onChange={handleFilterChange} total={totalOrders} />
                    </div>
                </div>

                {/* Table */}
                <div className={cn(
                    'rounded-2xl border border-primary-border/50 bg-card overflow-hidden',
                    'shadow-[0_2px_8px_rgba(0,0,0,0.04)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.3)]',
                )}>
                    <OrdersTable
                        orders={orders}
                        loading={isLoading}
                        selected={selectedId}
                        highlightIds={highlightIds}
                        onRowClick={(o) => {
                            setHighlightIds((prev) => {
                                if (!prev.has(o.id)) return prev;
                                const next = new Set(prev);
                                next.delete(o.id);
                                return next;
                            });
                            setSelectedId((prev) => prev === o.id ? null : o.id);
                        }}
                    />
                    <div className="px-5 pb-4 pt-2 border-t border-primary-border/30">
                        <Pagination
                            page={page}
                            total={totalOrders}
                            pageSize={PAGE_SIZE}
                            onChange={setPage}
                        />
                    </div>
                </div>
            </div>

            <OrderSlideOver
                orderId={selectedId}
                open={selectedId !== null}
                onClose={() => setSelectedId(null)}
            />
            <OrderSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </>
    );
}
