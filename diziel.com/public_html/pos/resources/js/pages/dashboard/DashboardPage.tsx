import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    ShoppingCart, TrendingUp, RotateCcw, DollarSign,
    AlertCircle, User, BarChart2,
} from 'lucide-react';
import {
    AreaChart, Area, XAxis, YAxis, CartesianGrid,
    Tooltip, ResponsiveContainer, type TooltipProps,
} from 'recharts';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { useTenantMoney } from '@/contexts/TenantMoneyContext';
import { formatPlainNumber } from '@/lib/moneyFormat';
import { useTranslation } from 'react-i18next';

// ── Types ─────────────────────────────────────────────────────────────────────

interface DashboardSummary {
    total_orders:    number;
    total_sales:     number;
    total_refunds:   number;
    net_revenue:     number;
    avg_order_value: number;
}

interface TopProduct {
    product_id:    string;
    product_name:  string;
    total_qty:     number;
    total_revenue: number;
}

interface TopCustomer {
    customer_id:   string;
    customer_name: string;
    orders_count:  number;
    total_spent:   number;
}

interface SalesDay {
    date:         string;
    orders_count: number;
    total_sales:  number;
}

interface DashboardData {
    period:        { date_from: string; date_to: string };
    summary:       DashboardSummary;
    top_products:  TopProduct[];
    top_customers: TopCustomer[];
    sales_per_day: SalesDay[];
}

// ── Empty state ───────────────────────────────────────────────────────────────

const EMPTY: DashboardData = {
    period:        { date_from: '', date_to: '' },
    summary:       { total_orders: 0, total_sales: 0, total_refunds: 0, net_revenue: 0, avg_order_value: 0 },
    top_products:  [],
    top_customers: [],
    sales_per_day: [],
};

// ── Date presets ──────────────────────────────────────────────────────────────

type Preset = 'today' | 'week' | 'month';

/** Calendar YYYY-MM-DD in the user's local timezone (avoid UTC shift from toISOString). */
function formatLocalDate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');

    return `${y}-${m}-${day}`;
}

function getDateRange(preset: Preset) {
    const today = new Date();
    const fmt = formatLocalDate;

    if (preset === 'today') return { date_from: fmt(today), date_to: fmt(today) };

    if (preset === 'week') {
        const mon = new Date(today);
        mon.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        return { date_from: fmt(mon), date_to: fmt(today) };
    }

    return {
        date_from: fmt(new Date(today.getFullYear(), today.getMonth(), 1)),
        date_to: fmt(today),
    };
}

// ── Formatters ────────────────────────────────────────────────────────────────

function fmtNumber(n: number, locale: string) {
    return formatPlainNumber(n, locale);
}

// ── KPI config ────────────────────────────────────────────────────────────────

const KPI_CONFIG = [
    { key: 'total_orders'    as const, labelKey: 'dashboard.kpiTotalOrders', icon: ShoppingCart, format: 'number'   as const },
    { key: 'total_sales'     as const, labelKey: 'dashboard.kpiTotalSales',  icon: TrendingUp,   format: 'currency' as const },
    { key: 'avg_order_value' as const, labelKey: 'dashboard.kpiAvgOrder',    icon: BarChart2,    format: 'currency' as const },
    { key: 'net_revenue'     as const, labelKey: 'dashboard.kpiNetRevenue',  icon: DollarSign,   format: 'currency' as const },
    { key: 'total_refunds'   as const, labelKey: 'dashboard.kpiRefunds',     icon: RotateCcw,    format: 'currency' as const },
];

// ── Theme-aware chart colors ──────────────────────────────────────────────────

function useRechartsColors() {
    const read = (v: string) =>
        typeof document !== 'undefined'
            ? getComputedStyle(document.documentElement).getPropertyValue(v).trim()
            : '';
    const snapshot = () => ({
        primary: read('--primary'),
        border:  read('--border'),
        mutedFg: read('--muted-foreground'),
    });
    const [c, setC] = useState(snapshot);
    useEffect(() => {
        setC(snapshot());
        const obs = new MutationObserver(() => setC(snapshot()));
        obs.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class', 'data-theme'],
        });
        return () => obs.disconnect();
    }, []);
    return c;
}

// ── KpiCard ───────────────────────────────────────────────────────────────────

function KpiCard({ label, value, icon: Icon, format, loading, locale }: {
    label: string; value: number; icon: React.ElementType;
    format: 'currency' | 'number'; loading: boolean; locale: string;
}) {
    const { format: fmtMoney } = useTenantMoney();
    return (
        <div className="rounded-xl bg-card p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
                <p className="label-overline">{label}</p>
                <div className="icon-box">
                    <Icon className="w-4 h-4" />
                </div>
            </div>
            {loading ? (
                <div className="h-8 w-28 rounded-lg shimmer" />
            ) : (
                <span className="stat-value">
                    {format === 'currency' ? fmtMoney(value) : fmtNumber(value, locale)}
                </span>
            )}
        </div>
    );
}

// ── PresetTabs ────────────────────────────────────────────────────────────────

const PRESET_KEYS: { key: Preset; labelKey: string }[] = [
    { key: 'today', labelKey: 'dashboard.today'     },
    { key: 'week',  labelKey: 'dashboard.thisWeek'  },
    { key: 'month', labelKey: 'dashboard.thisMonth' },
];

function PresetTabs({ value, onChange }: { value: Preset; onChange: (p: Preset) => void }) {
    const { t } = useTranslation();
    return (
        <div className="segment-control sm:w-auto w-full">
            {PRESET_KEYS.map(({ key, labelKey }) => (
                <button
                    key={key}
                    onClick={() => onChange(key)}
                    className={cn('segment-btn', value === key && 'active')}
                >
                    {t(labelKey)}
                </button>
            ))}
        </div>
    );
}

// ── ChartTooltip ──────────────────────────────────────────────────────────────

function ChartTooltip({ active, payload, label, locale }: TooltipProps<number, string> & { locale: string }) {
    const { t } = useTranslation();
    const { formatShort } = useTenantMoney();
    if (!active || !payload?.length) return null;
    return (
        <div className="rounded-lg bg-popover px-3 py-2.5 shadow-lg text-xs border border-primary-border/30 entry-scale-in">
            <p className="text-muted-foreground mb-1.5 label-overline">{label}</p>
            <p className="font-semibold text-text text-sm">{formatShort(payload[0].value ?? 0)}</p>
            {payload[1] && (
                <p className="text-muted-foreground mt-1">{fmtNumber(payload[1].value ?? 0, locale)} {t('dashboard.ordersLabel')}</p>
            )}
        </div>
    );
}

// ── SalesChart ────────────────────────────────────────────────────────────────

function SalesChart({ data, loading, locale }: { data: SalesDay[]; loading: boolean; locale: string }) {
    const { t } = useTranslation();
    const colors = useRechartsColors();
    const tickFmt = useMemo(
        () => (v: number) => v >= 1000
            ? `${formatPlainNumber(Math.round(v / 1000), locale)}k`
            : formatPlainNumber(v, locale),
        [locale],
    );
    const formatted = data.map((d) => ({
        ...d,
        label: new Date(d.date + 'T00:00:00').toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
    }));

    return (
        <div className="rounded-xl bg-card p-5 flex flex-col gap-4">
            <p className="label-overline">{t('dashboard.salesOverTime')}</p>
            {loading ? (
                <div className="h-[220px] rounded-xl shimmer" />
            ) : formatted.length === 0 ? (
                <div className="h-[220px] flex items-center justify-center">
                    <p className="text-xs text-muted-foreground">{t('dashboard.noSalesData')}</p>
                </div>
            ) : (
                <div className="h-[220px] w-full min-w-0 min-h-[220px]">
                    <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={formatted} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                            <defs>
                                <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%"  stopColor={colors.primary} stopOpacity={0.15} />
                                    <stop offset="95%" stopColor={colors.primary} stopOpacity={0}    />
                                </linearGradient>
                            </defs>
                            <CartesianGrid vertical={false} stroke={colors.border} strokeDasharray="3 3" />
                            <XAxis
                                dataKey="label"
                                tick={{ fontSize: 11, fill: colors.mutedFg }}
                                axisLine={false} tickLine={false}
                                interval="preserveStartEnd"
                            />
                            <YAxis
                                tick={{ fontSize: 11, fill: colors.mutedFg }}
                                axisLine={false} tickLine={false}
                                tickFormatter={tickFmt}
                            />
                            <Tooltip
                                content={<ChartTooltip locale={locale} />}
                                cursor={{ stroke: colors.border, strokeWidth: 1 }}
                            />
                            <Area
                                type="monotone" dataKey="total_sales"
                                stroke={colors.primary} strokeWidth={1.5}
                                fill="url(#salesGradient)" dot={false}
                                activeDot={{ r: 3, fill: colors.primary, strokeWidth: 0 }}
                            />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            )}
        </div>
    );
}

// ── TopProductsList ───────────────────────────────────────────────────────────

function TopProductsList({ data, loading, locale }: { data: TopProduct[]; loading: boolean; locale: string }) {
    const { t } = useTranslation();
    const { formatShort } = useTenantMoney();
    const max = data[0]?.total_revenue ?? 1;

    return (
        <div className="rounded-xl bg-card p-5 flex flex-col gap-4">
            <p className="label-overline">{t('dashboard.topProducts')}</p>
            {loading ? (
                <div className="space-y-3">
                    {Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="h-8 rounded-md shimmer" style={{ animationDelay: `${i * 80}ms` }} />
                    ))}
                </div>
            ) : data.length === 0 ? (
                <div className="empty-state py-8">
                    <BarChart2 className="w-7 h-7 text-muted-foreground/40" />
                    <p className="empty-state-title">{t('dashboard.noDataPeriod')}</p>
                </div>
            ) : (
                <ol className="space-y-3">
                    {data.map((p, i) => (
                        <li key={p.product_id} className="flex items-center gap-3">
                            <span className="text-[11px] font-medium text-muted-foreground w-4 shrink-0 text-end">
                                {i + 1}
                            </span>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-xs font-medium text-text truncate pe-2">
                                        {p.product_name}
                                    </span>
                                    <div className="shrink-0 text-end">
                                        <span className="text-xs font-semibold text-text">
                                            {formatShort(p.total_revenue)}
                                        </span>
                                        <span className="text-[10px] text-muted-foreground ms-1.5">
                                            ×{fmtNumber(p.total_qty, locale)}
                                        </span>
                                    </div>
                                </div>
                                <div className="h-1 rounded-full bg-muted overflow-hidden">
                                    <div
                                        className="h-full rounded-full transition-all duration-700"
                                        style={{ width: `${(p.total_revenue / max) * 100}%`, background: 'linear-gradient(90deg, var(--primary-muted), var(--primary-light))' }}
                                    />
                                </div>
                            </div>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}

// ── TopCustomersList ──────────────────────────────────────────────────────────

function TopCustomersList({ data, loading, locale }: { data: TopCustomer[]; loading: boolean; locale: string }) {
    const { t } = useTranslation();
    const { formatShort } = useTenantMoney();
    const max = data[0]?.total_spent ?? 1;

    return (
        <div className="rounded-xl bg-card p-5 flex flex-col gap-4">
            <p className="label-overline">{t('dashboard.topCustomers')}</p>
            {loading ? (
                <div className="space-y-3">
                    {Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="h-8 rounded-md shimmer" style={{ animationDelay: `${i * 80}ms` }} />
                    ))}
                </div>
            ) : data.length === 0 ? (
                <div className="empty-state py-8">
                    <User className="w-7 h-7 text-muted-foreground/40" />
                    <p className="empty-state-title">{t('dashboard.noCustomerOrders')}</p>
                </div>
            ) : (
                <ol className="space-y-3">
                    {data.map((c, i) => (
                        <li key={c.customer_id} className="flex items-center gap-3">
                            <span className="text-[11px] font-medium text-muted-foreground w-4 shrink-0 text-end">
                                {i + 1}
                            </span>
                            <div className="w-8 h-8 rounded-full bg-primary-bg text-primary flex items-center justify-center shrink-0 text-xs font-bold">
                                {c.customer_name.charAt(0).toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-xs font-medium text-text truncate pe-2">
                                        {c.customer_name}
                                    </span>
                                    <div className="shrink-0 text-end">
                                        <span className="text-xs font-semibold text-text">
                                            {formatShort(c.total_spent)}
                                        </span>
                                        <span className="text-[10px] text-muted-foreground ms-1.5">
                                            {fmtNumber(c.orders_count, locale)} {t('dashboard.ordersLabel')}
                                        </span>
                                    </div>
                                </div>
                                <div className="h-1 rounded-full bg-muted overflow-hidden">
                                    <div
                                        className="h-full rounded-full transition-all duration-700"
                                        style={{ width: `${(c.total_spent / max) * 100}%`, background: 'linear-gradient(90deg, var(--primary-muted), var(--primary-light))' }}
                                    />
                                </div>
                            </div>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
    const { t, i18n } = useTranslation();
    const locale = i18n.resolvedLanguage || i18n.language || 'en';
    const [preset, setPreset] = useState<Preset>('month');
    const range = getDateRange(preset);

    const { data, isLoading, isError } = useQuery<DashboardData>({
        queryKey: ['dashboard', preset],
        queryFn: () => api.get('/dashboard', { params: range }).then(r => r.data),
        staleTime: 5 * 60 * 1000,
        placeholderData: (prev) => prev,
    });

    const d = data ?? EMPTY;

    return (
        <div className="space-y-6 entry-fade-in">
            {/* Page header */}
            <div className="page-header">
                <div>
                    <h1 className="page-title">{t('nav.dashboard')}</h1>
                    {d.period.date_from && (
                        <p className="page-subtitle">
                            {d.period.date_from} — {d.period.date_to}
                        </p>
                    )}
                </div>
                <PresetTabs value={preset} onChange={setPreset} />
            </div>

            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                    <span>{t('common.loadError')}</span>
                </div>
            )}

            {/* KPI cards */}
            <div className="kpi-grid">
                {KPI_CONFIG.map(({ key, labelKey, icon, format }) => (
                    <KpiCard
                        key={key}
                        label={t(labelKey)}
                        value={d.summary[key]}
                        icon={icon}
                        format={format}
                        loading={isLoading}
                        locale={locale}
                    />
                ))}
            </div>

            {/* Sales chart */}
            <SalesChart data={d.sales_per_day} loading={isLoading} locale={locale} />

            {/* Top products + top customers */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <TopProductsList  data={d.top_products}  loading={isLoading} locale={locale} />
                <TopCustomersList data={d.top_customers} loading={isLoading} locale={locale} />
            </div>
        </div>
    );
}
