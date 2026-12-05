import { useState, useRef, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    ShoppingCart, TrendingUp, RotateCcw, DollarSign,
    Loader2, ChevronLeft, ChevronRight, BarChart2,
    Download, ChevronDown,
} from 'lucide-react';
import {
    AreaChart, Area, XAxis, YAxis, CartesianGrid,
    Tooltip, ResponsiveContainer, type TooltipProps,
} from 'recharts';
import { useTenantMoney } from '@/contexts/TenantMoneyContext';
import { formatPlainNumber } from '@/lib/moneyFormat';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { downloadBlob, XLSX_MIME } from '@/lib/downloadBlob';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Summary {
    total_orders: number;
    total_sales: number;
    total_refunds: number;
    net_revenue: number;
    avg_order_value: number;
}

interface SalesDay { date: string; orders_count: number; total_sales: number }

interface SummaryResponse {
    data: { period: any; summary: Summary; sales_per_day: SalesDay[] };
}

interface SaleRow {
    id: string; reference: string; status: string;
    total: number; discount: number; tax: number;
    payment_method: string | null;
    customer: { id: string; name: string } | null;
    branch:   { id: string; name: string } | null;
    paid_at: string | null;
}

interface SalesResponse {
    data: SaleRow[];
    meta: { current_page: number; last_page: number; per_page: number; total: number };
}

interface ProductRow {
    product_id: string; product_name: string;
    total_qty: number; total_revenue: number; share: number;
}

interface ProductsResponse { data: ProductRow[] }

interface Branch { id: string; name: string }

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtNum(n: number, locale: string) { return formatPlainNumber(n, locale); }

type Preset = 'today' | 'week' | 'month' | '30d';
function dateRange(preset: Preset) {
    const today = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    if (preset === 'today') return { date_from: iso(today), date_to: iso(today) };
    if (preset === 'week') {
        const mon = new Date(today);
        mon.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        return { date_from: iso(mon), date_to: iso(today) };
    }
    if (preset === '30d') {
        const d30 = new Date(today); d30.setDate(today.getDate() - 29);
        return { date_from: iso(d30), date_to: iso(today) };
    }
    return { date_from: iso(new Date(today.getFullYear(), today.getMonth(), 1)), date_to: iso(today) };
}

function fmtDate(s: string, locale: string) {
    return new Date(s).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}
function fmtDateTime(s: string, locale: string) {
    const d = new Date(s);
    return d.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
        + ' ' + d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

const STATUS_COLORS: Record<string, string> = {
    paid:               'bg-primary-bg text-primary border-primary-border',
    partially_refunded: 'bg-muted text-text border-primary-border',
    refunded:           'bg-muted text-destructive border-destructive',
    void:               'bg-muted text-muted-foreground border-primary-border',
};

// METHOD_LABELS is now computed from translations inside component

// ── Chart Tooltip ─────────────────────────────────────────────────────────────

function ChartTooltip({ active, payload, label, locale }: TooltipProps<number, string> & { locale: string }) {
    const { t } = useTranslation();
    const { formatShort: fmtShort } = useTenantMoney();
    if (!active || !payload?.length) return null;
    return (
        <div className="rounded-lg bg-muted px-3 py-2 shadow-md text-xs">
            <p className="font-medium mb-1">{label}</p>
            <p className="text-primary">{fmtShort(payload[0]?.value ?? 0)} {t('reports.tooltipRevenue')}</p>
            <p className="text-muted-foreground">{fmtNum(payload[1]?.value ?? 0, locale)} {t('reports.tooltipOrders')}</p>
        </div>
    );
}

// ── KPI Card ──────────────────────────────────────────────────────────────────

function KpiCard({ icon: Icon, label, value, sub }: {
    icon: React.ElementType; label: string; value: string; sub?: string;
}) {
    return (
        <div className="rounded-xl bg-card p-5 flex items-start gap-4">
            <div className="icon-box shrink-0">
                <Icon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
                <p className="label-overline">{label}</p>
                <p className="stat-value mt-1">{value}</p>
                {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
            </div>
        </div>
    );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function ReportsPage() {
    const { t, i18n } = useTranslation();
    const locale = i18n.resolvedLanguage || i18n.language || 'en';
    const { format: fmt, formatShort: fmtShort } = useTenantMoney();
    const xTickFmt = useMemo(() => (v: string) => fmtDate(v, locale), [locale]);
    const [preset, setPreset]               = useState<Preset>('month');
    const [dateFrom, setDateFrom]           = useState(() => dateRange('month').date_from);
    const [dateTo, setDateTo]               = useState(() => dateRange('month').date_to);
    const [branchId, setBranchId]           = useState('');
    const [paymentMethod, setPaymentMethod] = useState('');
    const [salesPage, setSalesPage]         = useState(1);
    const [exporting, setExporting]         = useState<string | null>(null);
    const [exportOpen, setExportOpen]       = useState(false);
    const exportRef                         = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!exportOpen) return;
        const close = (e: MouseEvent) => {
            if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false);
        };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [exportOpen]);

    const activeParams = {
        date_from:      dateFrom || undefined,
        date_to:        dateTo   || undefined,
        branch_id:      branchId || undefined,
        payment_method: paymentMethod || undefined,
    };

    const handleExport = async (type: 'sales' | 'products') => {
        setExporting(`xlsx-${type}`);
        setExportOpen(false);
        try {
            await downloadBlob(
                `/export/reports/${type}`,
                activeParams,
                `${type}-${dateFrom ?? 'all'}-to-${dateTo ?? 'all'}.xlsx`,
                XLSX_MIME,
            );
        } finally {
            setExporting(null);
        }
    };

    const handlePdfExport = async (type: 'sales' | 'orders') => {
        setExporting(`pdf-${type}`);
        setExportOpen(false);
        try {
            await downloadBlob(
                `/export/pdf/${type}`,
                activeParams,
                `${type}-report-${dateFrom ?? 'all'}-to-${dateTo ?? 'all'}.pdf`,
                'application/pdf',
            );
        } finally {
            setExporting(null);
        }
    };

    const applyPreset = (p: Preset) => {
        setPreset(p);
        const r = dateRange(p);
        setDateFrom(r.date_from);
        setDateTo(r.date_to);
        setSalesPage(1);
    };

    const sharedParams = {
        date_from:      dateFrom || undefined,
        date_to:        dateTo   || undefined,
        branch_id:      branchId || undefined,
        payment_method: paymentMethod || undefined,
    };

    // Branches for filter
    const { data: branchesData } = useQuery<{ data: Branch[] }>({
        queryKey: ['branches-list'],
        queryFn:  () => api.get('/branches').then(r => r.data),
        staleTime: 10 * 60_000,
    });
    const branches = branchesData?.data ?? [];

    // Summary
    const { data: summaryData, isLoading: summaryLoading } = useQuery<SummaryResponse>({
        queryKey: ['reports-summary', sharedParams],
        queryFn:  () => api.get('/reports/summary', { params: sharedParams }).then(r => r.data),
    });

    // Sales list
    const { data: salesData, isLoading: salesLoading } = useQuery<SalesResponse>({
        queryKey: ['reports-sales', sharedParams, salesPage],
        queryFn:  () => api.get('/reports/sales', { params: { ...sharedParams, page: salesPage, per_page: 15 } }).then(r => r.data),
    });

    // Products
    const { data: productsData, isLoading: productsLoading } = useQuery<ProductsResponse>({
        queryKey: ['reports-products', sharedParams],
        queryFn:  () => api.get('/reports/products', { params: sharedParams }).then(r => r.data),
    });

    const summary     = summaryData?.data?.summary;
    const salesPerDay = summaryData?.data?.sales_per_day ?? [];
    const sales       = salesData?.data ?? [];
    const salesMeta   = salesData?.meta;
    const products    = productsData?.data ?? [];

    const METHOD_LABELS: Record<string, string> = {
        cash: t('reports.cash'),
        card: t('reports.card'),
        other: t('reports.other'),
    };
    const selectCls = 'h-9 px-3 rounded-lg border border-primary-border bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer';
    const inputCls  = 'h-9 w-full sm:w-40 px-3 rounded-lg border border-primary-border bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring';

    return (
        <div className="flex h-full flex-col overflow-auto overflow-x-hidden">
            {/* Header */}
            <div className="shrink-0 border-b border-primary-border/40 px-3 py-4 sm:px-4 md:px-6 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-lg font-semibold">{t('reports.title')}</h1>
                    <p className="text-sm text-muted-foreground">{t('reports.subtitle')}</p>
                </div>

                {/* Export dropdown */}
                <div className="relative shrink-0" ref={exportRef}>
                    <button
                        onClick={() => setExportOpen(v => !v)}
                        disabled={exporting !== null}
                        className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-primary-border bg-bg text-sm font-medium hover:bg-accent transition-colors disabled:opacity-60"
                    >
                        {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                        {t('reports.export')}
                        <ChevronDown size={13} className={cn('transition-transform', exportOpen && 'rotate-180')} />
                    </button>
                    {exportOpen && (
                        <div className="absolute end-0 top-full mt-1.5 w-52 bg-popover border border-primary-border rounded-lg shadow-lg z-20 py-1">
                            {/* Excel section */}
                            <p className="px-3.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t('reports.excel')}</p>
                            {([
                                { key: 'sales' as const,    label: t('reports.xlsSalesOrders') },
                                { key: 'products' as const, label: t('reports.xlsTopProducts') },
                            ]).map(({ key, label }) => (
                                <button
                                    key={key}
                                    onClick={() => handleExport(key)}
                                    disabled={exporting !== null}
                                    className="w-full text-start px-3.5 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2 disabled:opacity-50"
                                >
                                    <span className="text-[10px] font-bold text-primary bg-primary-bg px-1 rounded border border-primary-border">XLS</span>
                                    {label}
                                    {exporting === `xlsx-${key}` && <Loader2 size={11} className="ms-auto animate-spin" />}
                                </button>
                            ))}

                            <div className="my-1 border-t border-primary-border/40" />

                            {/* PDF section */}
                            <p className="px-3.5 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">PDF</p>
                            {([
                                { key: 'sales' as const,  label: t('reports.pdfSalesReport') },
                                { key: 'orders' as const, label: t('reports.pdfOrdersList')  },
                            ]).map(({ key, label }) => (
                                <button
                                    key={key}
                                    onClick={() => handlePdfExport(key)}
                                    disabled={exporting !== null}
                                    className="w-full text-start px-3.5 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2 disabled:opacity-50"
                                >
                                    <span className="text-[10px] font-bold text-destructive bg-muted px-1 rounded border border-primary-border">PDF</span>
                                    {label}
                                    {exporting === `pdf-${key}` && <Loader2 size={11} className="ms-auto animate-spin" />}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Filter bar */}
            <div className="shrink-0 border-b border-primary-border/40 px-3 py-3 sm:px-4 md:px-6 flex flex-wrap items-center gap-3">
                {/* Preset buttons */}
                <div className="segment-control">
                    {(['today', 'week', 'month', '30d'] as Preset[]).map(p => (
                        <button
                            key={p}
                            onClick={() => applyPreset(p)}
                            className={cn('segment-btn', preset === p && 'active')}
                        >
                            {p === 'today' ? t('reports.presetToday') : p === 'week' ? t('reports.presetWeek') : p === 'month' ? t('reports.presetMonth') : t('reports.preset30d')}
                        </button>
                    ))}
                </div>

                {/* Custom date range */}
                <div className="grid w-full grid-cols-1 gap-2 sm:w-auto sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                    <input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPreset('month'); setSalesPage(1); }} className={inputCls} />
                    <span className="text-xs text-muted-foreground">–</span>
                    <input type="date" value={dateTo}   onChange={e => { setDateTo(e.target.value);   setPreset('month'); setSalesPage(1); }} className={inputCls} />
                </div>

                {/* Branch */}
                {branches.length > 1 && (
                    <select value={branchId} onChange={e => { setBranchId(e.target.value); setSalesPage(1); }} className={selectCls}>
                        <option value="">{t('reports.allBranches')}</option>
                        {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                )}

                {/* Payment method */}
                <select value={paymentMethod} onChange={e => { setPaymentMethod(e.target.value); setSalesPage(1); }} className={selectCls}>
                    <option value="">{t('reports.allMethods')}</option>
                    <option value="cash">{t('reports.cash')}</option>
                    <option value="card">{t('reports.card')}</option>
                    <option value="other">{t('reports.other')}</option>
                </select>
            </div>

            {/* Content */}
            <div className="flex-1 space-y-6 px-3 py-4 sm:px-4 md:px-6">

                {/* ── KPI Cards ── */}
                <section>
                    {summaryLoading ? (
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            {[...Array(4)].map((_, i) => (
                                <div key={i} className="rounded-xl bg-card p-5 h-24 animate-pulse shimmer" />
                            ))}
                        </div>
                    ) : summary ? (
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <KpiCard icon={ShoppingCart} label={t('reports.kpiTotalOrders')} value={fmtNum(summary.total_orders, locale)} />
                            <KpiCard icon={DollarSign}   label={t('reports.kpiTotalSales')}  value={fmt(summary.total_sales)} />
                            <KpiCard icon={TrendingUp}   label={t('reports.kpiNetRevenue')}  value={fmt(summary.net_revenue)} sub={t('reports.afterRefunds', { amount: fmt(summary.total_refunds) })} />
                            <KpiCard icon={RotateCcw}    label={t('reports.kpiAvgOrder')}    value={fmt(summary.avg_order_value)} />
                        </div>
                    ) : null}
                </section>

                {/* ── Revenue Chart ── */}
                <section>
                    <h2 className="text-sm font-semibold mb-4">{t('reports.revenueOverTime')}</h2>
                    <div className="rounded-xl bg-card p-5">
                        {summaryLoading ? (
                            <div className="h-48 flex items-center justify-center">
                                <Loader2 size={20} className="animate-spin text-muted-foreground" />
                            </div>
                        ) : salesPerDay.length === 0 ? (
                            <div className="h-48 flex flex-col items-center justify-center text-center">
                                <BarChart2 size={28} className="text-muted-foreground mb-2" />
                                <p className="text-sm text-muted-foreground">{t('reports.noSalesData')}</p>
                            </div>
                        ) : (
                            <div className="h-[220px] w-full min-w-0">
                                <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={salesPerDay} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%"  stopColor="hsl(var(--primary))" stopOpacity={0.15} />
                                            <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                                    <XAxis dataKey="date" tickFormatter={xTickFmt} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} />
                                    <YAxis tickFormatter={fmtShort} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} width={60} />
                                    <Tooltip content={<ChartTooltip locale={locale} />} />
                                    <Area type="monotone" dataKey="total_sales"  stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#salesGrad)" dot={false} />
                                    <Area type="monotone" dataKey="orders_count" stroke="transparent" fill="transparent" />
                                </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </div>
                </section>

                {/* ── Two-column: Top Products + Orders ── */}
                <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">

                    {/* Top Products */}
                    <section className="xl:col-span-2">
                        <h2 className="text-sm font-semibold mb-4">{t('reports.topProducts')}</h2>
                        <div className="rounded-xl bg-card overflow-hidden">
                            {productsLoading ? (
                                <div className="h-48 flex items-center justify-center">
                                    <Loader2 size={18} className="animate-spin text-muted-foreground" />
                                </div>
                            ) : products.length === 0 ? (
                                <div className="h-48 flex flex-col items-center justify-center text-center px-4">
                                    <p className="text-sm text-muted-foreground">{t('reports.noProductData')}</p>
                                </div>
                            ) : (
                                <div className="divide-y divide-primary-border/50">
                                    {products.slice(0, 10).map((p, i) => (
                                        <div key={p.product_id} className="px-4 py-3 flex items-center gap-3">
                                            <span className="text-xs font-mono text-muted-foreground w-5 shrink-0">{i + 1}</span>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium truncate">{p.product_name}</p>
                                                <div className="mt-1 h-1.5 rounded-full bg-muted overflow-hidden">
                                                    <div className="h-full rounded-full bg-primary-light" style={{ width: `${p.share}%` }} />
                                                </div>
                                            </div>
                                            <div className="text-end shrink-0">
                                                <p className="text-sm font-semibold">{fmt(p.total_revenue)}</p>
                                                <p className="text-xs text-muted-foreground">{t('reports.soldQty', { qty: fmtNum(p.total_qty, locale) })}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </section>

                    {/* Orders List */}
                    <section className="xl:col-span-3">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-sm font-semibold">
                                {t('reports.ordersSection')}
                                {salesMeta && <span className="ms-2 text-muted-foreground font-normal">{t('reports.ordersTotal', { count: fmtNum(salesMeta.total, locale) })}</span>}
                            </h2>
                        </div>
                        <div className="rounded-xl bg-card overflow-hidden">
                            {salesLoading ? (
                                <div className="h-48 flex items-center justify-center">
                                    <Loader2 size={18} className="animate-spin text-muted-foreground" />
                                </div>
                            ) : sales.length === 0 ? (
                                <div className="h-48 flex items-center justify-center">
                                    <p className="text-sm text-muted-foreground">{t('reports.noOrders')}</p>
                                </div>
                            ) : (
                                <>
                                    <div className="overflow-x-auto">
                                        <table className="w-full min-w-[720px] text-sm">
                                            <thead>
                                                <tr className="border-b border-primary-border/40 bg-muted/50">
                                                    <th className="text-start px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('reports.colRef')}</th>
                                                    <th className="text-start px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('reports.colCustomer')}</th>
                                                    <th className="text-start px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('reports.colMethod')}</th>
                                                    <th className="text-end px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('reports.colTotal')}</th>
                                                    <th className="text-start px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden lg:table-cell">{t('reports.colDate')}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-primary-border/50">
                                                {sales.map(o => (
                                                    <tr key={o.id} className="hover:bg-primary-bg transition-colors">
                                                        <td className="px-4 py-2.5">
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-mono text-xs">{o.reference}</span>
                                                                <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full border font-medium', STATUS_COLORS[o.status] ?? 'bg-muted text-muted-foreground border-primary-border')}>
                                                                    {o.status.replace(/_/g, ' ')}
                                                                </span>
                                                            </div>
                                                        </td>
                                                        <td className="max-w-40 truncate px-3 py-2.5 text-xs text-muted-foreground">
                                                            {o.customer?.name ?? '—'}
                                                        </td>
                                                        <td className="px-3 py-2.5">
                                                            <span className="text-xs text-muted-foreground">
                                                                {o.payment_method ? METHOD_LABELS[o.payment_method] ?? o.payment_method : '—'}
                                                            </span>
                                                        </td>
                                                        <td className="px-4 py-2.5 text-end font-semibold text-sm">{fmt(o.total)}</td>
                                                        <td className="px-3 py-2.5 text-xs text-muted-foreground hidden lg:table-cell whitespace-nowrap">
                                                            {o.paid_at ? fmtDateTime(o.paid_at, locale) : '—'}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    {salesMeta && salesMeta.last_page > 1 && (
                                        <div className="px-4 py-3 border-t border-primary-border/40 flex items-center justify-between">
                                            <span className="pagination-info">{t('common.page', { page: salesMeta.current_page, total: salesMeta.last_page })}</span>
                                            <div className="flex gap-1.5">
                                                <button onClick={() => setSalesPage(p => p - 1)} disabled={salesMeta.current_page === 1}
                                                    className="pagination-btn">
                                                    <ChevronLeft size={13} className="rtl:rotate-180" />
                                                </button>
                                                <button onClick={() => setSalesPage(p => p + 1)} disabled={salesMeta.current_page === salesMeta.last_page}
                                                    className="pagination-btn">
                                                    <ChevronRight size={13} className="rtl:rotate-180" />
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </section>
                </div>
            </div>
        </div>
    );
}
