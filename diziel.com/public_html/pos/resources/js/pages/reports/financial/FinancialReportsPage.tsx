import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
    ChevronLeft, ChevronRight, Download, Loader2, ChevronDown,
} from 'lucide-react';
import { useTenantMoney } from '@/contexts/TenantMoneyContext';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { downloadBlob, XLSX_MIME } from '@/lib/downloadBlob';

type TabId = 'pnl' | 'sales' | 'inventory' | 'fifo';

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

function fmtNum(n: number, d = 2) {
    return new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
}

const fmtDollar = (v: number) => `$${v}`;

function openPrintableReport(
    title: string,
    headers: string[],
    rows: Array<Array<string | number>>,
    filtersSummary: string,
) {
    const head = headers.map((h) => `<th style="border:1px solid #ddd;padding:8px;text-align:left">${h}</th>`).join('');
    const body = rows.map((r) => `<tr>${r.map((v) => `<td style="border:1px solid #eee;padding:8px">${String(v ?? '')}</td>`).join('')}</tr>`).join('');
    const w = window.open('', '_blank');
    if (!w) return;
    const generatedAt = new Date().toLocaleString();
    w.document.write(`
    <html><head><title>${title}</title></head>
    <body style="font-family:Arial,sans-serif;padding:16px">
      <h2>${title}</h2>
      <p style="margin:4px 0 8px;color:#555"><strong>Filters:</strong> ${filtersSummary}</p>
      <table style="border-collapse:collapse;width:100%">
        <thead><tr>${head}</tr></thead>
        <tbody>${body}</tbody>
      </table>
      <p style="margin-top:12px;color:#666;font-size:12px">Generated at: ${generatedAt}</p>
    </body></html>
  `);
    w.document.close();
    w.focus();
    w.print();
}

interface Branch { id: string; name: string }

export default function FinancialReportsPage() {
    const { format: fmtMoney } = useTenantMoney();
    const { t } = useTranslation();
    const can = useAuthStore((s) => s.can);
    const [tab, setTab] = useState<TabId>('pnl');
    const [preset, setPreset] = useState<Preset>('month');
    const [dateFrom, setDateFrom] = useState(() => dateRange('month').date_from);
    const [dateTo, setDateTo] = useState(() => dateRange('month').date_to);
    const [branchId, setBranchId] = useState('');
    const [warehouseId, setWarehouseId] = useState('');
    const [productId, setProductId] = useState('');
    const [salesPage, setSalesPage] = useState(1);
    const [invPage, setInvPage] = useState(1);
    const [fifoPage, setFifoPage] = useState(1);
    const [exportOpen, setExportOpen] = useState(false);
    const [exporting, setExporting] = useState<string | null>(null);
    const [inventorySnapshotAt, setInventorySnapshotAt] = useState<string | null>(null);

    const filterParams = useMemo(() => ({
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        branch_id: branchId || undefined,
        warehouse_id: warehouseId || undefined,
        product_id: productId || undefined,
    }), [dateFrom, dateTo, branchId, warehouseId, productId]);

    const filtersSummary = useMemo(() => [
        filterParams.date_from && `${t('financialReports.dateFrom')}: ${filterParams.date_from}`,
        filterParams.date_to && `${t('financialReports.dateTo')}: ${filterParams.date_to}`,
        filterParams.branch_id && `${t('financialReports.branch')}: ${filterParams.branch_id}`,
        filterParams.warehouse_id && `${t('financialReports.warehouse')}: ${filterParams.warehouse_id}`,
        filterParams.product_id && `${t('financialReports.product')}: ${filterParams.product_id}`,
    ].filter(Boolean).join(' · '), [filterParams, t]);

    useEffect(() => {
        setWarehouseId('');
    }, [branchId]);

    const { data: branchesData } = useQuery({
        queryKey: ['financial-reports-branches'],
        queryFn: () => api.get('/branches').then((r) => r.data.data as Branch[]),
        staleTime: 10 * 60_000,
    });
    const branches = branchesData ?? [];

    const { data: warehousesData } = useQuery({
        queryKey: ['financial-reports-warehouses', branchId],
        queryFn: () => api.get('/warehouses', { params: { branch_id: branchId || undefined, per_page: 200 } }).then((r) => r.data.data),
        staleTime: 10 * 60_000,
    });
    const warehouses = warehousesData ?? [];

    const { data: productsData } = useQuery({
        queryKey: ['products-lookup'],
        queryFn: () => api.get('/products', { params: { per_page: 500 } }).then((r) => r.data.data),
        staleTime: 10 * 60_000,
    });
    const products = productsData ?? [];

    const { data: summaryRes, isLoading: summaryLoading } = useQuery({
        queryKey: ['financial-summary', filterParams],
        queryFn: () => api.get('/reports/financial/summary', { params: filterParams }).then((r) => r.data.data),
        placeholderData: (prev: any) => prev,
    });

    const { data: pnlRes, isLoading: pnlLoading } = useQuery({
        queryKey: ['financial-pnl', filterParams],
        queryFn: () => api.get('/reports/financial/pnl', { params: filterParams }).then((r) => r.data.data),
        enabled: tab === 'pnl',
        placeholderData: (prev: any) => prev,
    });

    const { data: salesRes, isLoading: salesLoading } = useQuery({
        queryKey: ['financial-sales', filterParams, salesPage],
        queryFn: () => api.get('/reports/financial/sales', { params: { ...filterParams, page: salesPage, per_page: 25 } }).then((r) => r.data),
        enabled: tab === 'sales',
        placeholderData: (prev: any) => prev,
    });

    const { data: invRes, isLoading: invLoading } = useQuery({
        queryKey: ['financial-inventory', filterParams, invPage],
        queryFn: () => api.get('/reports/financial/inventory', { params: { ...filterParams, page: invPage, per_page: 25 } }).then((r) => r.data),
        enabled: tab === 'inventory',
        placeholderData: (prev: any) => prev,
    });

    const { data: fifoRes, isLoading: fifoLoading } = useQuery({
        queryKey: ['financial-fifo', filterParams, fifoPage],
        queryFn: () => api.get('/reports/financial/fifo-profit', { params: { ...filterParams, page: fifoPage, per_page: 25 } }).then((r) => r.data),
        enabled: tab === 'fifo',
        placeholderData: (prev: any) => prev,
    });

    useEffect(() => {
        if (tab === 'inventory' && invRes && !invLoading) {
            setInventorySnapshotAt(new Date().toISOString());
        }
    }, [tab, invRes, invLoading]);

    const applyPreset = (p: Preset) => {
        setPreset(p);
        const r = dateRange(p);
        setDateFrom(r.date_from);
        setDateTo(r.date_to);
        setSalesPage(1); setInvPage(1); setFifoPage(1);
    };

    const selectCls = 'h-9 w-full sm:w-auto px-3 rounded-lg border border-primary-border bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer max-w-full sm:max-w-xs';
    const inputCls = 'h-9 w-full sm:w-40 px-3 rounded-lg border border-primary-border bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring';

    const chartTop = useMemo(() => {
        const rows = summaryRes?.top_profitable_products ?? [];
        return rows.slice(0, 8).map((r: { product_name: string; profit: number }) => ({
            name: r.product_name?.slice(0, 18) + (r.product_name?.length > 18 ? '…' : ''),
            profit: r.profit,
        }));
    }, [summaryRes]);

    const handleExportXlsx = async (kind: 'pnl' | 'sales' | 'inventory' | 'fifo-profit') => {
        if (!can('reports.export')) return;
        setExporting(kind);
        setExportOpen(false);
        try {
            const map = {
                pnl: '/export/reports/financial/pnl',
                sales: '/export/reports/financial/sales',
                inventory: '/export/reports/financial/inventory',
                'fifo-profit': '/export/reports/financial/fifo-profit',
            } as const;
            await downloadBlob(
                map[kind],
                filterParams as Record<string, string | undefined>,
                `financial-${kind}-${dateFrom}-to-${dateTo}.xlsx`,
                XLSX_MIME,
            );
        } finally {
            setExporting(null);
        }
    };

    const printCurrentTab = () => {
        if (tab === 'pnl' && pnlRes) {
            openPrintableReport(
                t('financialReports.tabPnl'),
                [t('financialReports.metric'), t('financialReports.value')],
                [
                    [t('financialReports.revenue'), pnlRes.revenue],
                    [t('financialReports.cogs'), pnlRes.cost_of_goods_sold],
                    [t('financialReports.grossProfit'), pnlRes.gross_profit],
                    [t('financialReports.grossMargin'), pnlRes.gross_margin ?? '—'],
                    [t('financialReports.revenueBasis'), pnlRes.revenue_basis],
                ],
                filtersSummary,
            );
        } else if (tab === 'sales' && salesRes?.data) {
            openPrintableReport(
                t('financialReports.tabSales'),
                [t('financialReports.colOrder'), t('financialReports.colProduct'), t('financialReports.colQty'), t('financialReports.colRevenue'), t('financialReports.colCost'), t('financialReports.colProfit'), t('financialReports.colMargin')],
                (salesRes.data as any[]).map((r: any) => [
                    r.order_id, r.product?.name, r.qty, r.revenue, r.total_cost, r.profit, r.margin_percent ?? '—',
                ]),
                filtersSummary,
            );
        } else if (tab === 'inventory' && invRes?.data) {
            openPrintableReport(
                t('financialReports.tabInventory'),
                [t('financialReports.colProduct'), t('financialReports.colWarehouse'), t('financialReports.colQtyOnHand'), t('financialReports.colAvgCost'), t('financialReports.colTotalValue')],
                (invRes.data as any[]).map((r: any) => [
                    r.product?.name, r.warehouse?.name, r.qty_on_hand, r.average_cost, r.total_value,
                ]),
                filtersSummary,
            );
        } else if (tab === 'fifo' && fifoRes?.data) {
            openPrintableReport(
                t('financialReports.tabFifo'),
                [t('financialReports.colOrder'), t('financialReports.colProduct'), t('financialReports.colQty'), t('financialReports.colLineRevenue'), t('financialReports.colFifoCost'), t('financialReports.colProfit')],
                (fifoRes.data as any[]).map((r: any) => [
                    r.order_id, r.product?.name, r.qty, r.line_revenue, r.actual_fifo_cost, r.profit,
                ]),
                filtersSummary,
            );
        }
    };

    const tabs: { id: TabId; label: string }[] = [
        { id: 'pnl', label: t('financialReports.tabPnl') },
        { id: 'sales', label: t('financialReports.tabSales') },
        { id: 'inventory', label: t('financialReports.tabInventory') },
        { id: 'fifo', label: t('financialReports.tabFifo') },
    ];

    return (
        <div className="flex h-full flex-col overflow-auto overflow-x-hidden">
            <div className="shrink-0 border-b border-primary-border/40 px-3 py-4 sm:px-4 md:px-6 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-lg font-semibold">{t('financialReports.title')}</h1>
                    <p className="text-sm text-muted-foreground">{t('financialReports.subtitle')}</p>
                </div>
                <div className="flex items-center gap-2">
                    {can('reports.export') && (
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setExportOpen((v) => !v)}
                                disabled={exporting !== null}
                                className="btn btn-ghost"
                            >
                                {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                                {t('financialReports.export')}
                                <ChevronDown size={13} className={cn('transition-transform', exportOpen && 'rotate-180')} />
                            </button>
                            {exportOpen && (
                                <div className="absolute end-0 top-full mt-1.5 w-56 bg-popover border border-primary-border rounded-lg shadow-lg z-20 py-1">
                                    {([
                                        { k: 'pnl' as const, lab: t('financialReports.exportPnl') },
                                        { k: 'sales' as const, lab: t('financialReports.exportSales') },
                                        { k: 'inventory' as const, lab: t('financialReports.exportInventory') },
                                        { k: 'fifo-profit' as const, lab: t('financialReports.exportFifo') },
                                    ]).map(({ k, lab }) => (
                                        <button
                                            key={k}
                                            type="button"
                                            onClick={() => handleExportXlsx(k)}
                                            className="w-full text-start px-3.5 py-2 text-sm hover:bg-accent"
                                        >
                                            {lab}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={printCurrentTab}
                        className="btn btn-ghost"
                    >
                        {t('financialReports.printPdf')}
                    </button>
                </div>
            </div>

            <div className="shrink-0 border-b border-primary-border/40 px-3 py-3 sm:px-4 md:px-6 flex flex-wrap items-center gap-3">
                <div className="segment-control">
                    {(['today', 'week', 'month', '30d'] as Preset[]).map((p) => (
                        <button
                            key={p}
                            type="button"
                            onClick={() => applyPreset(p)}
                            className={cn('segment-btn', preset === p && 'active')}
                        >
                            {t(`financialReports.preset.${p}`)}
                        </button>
                    ))}
                </div>
                <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setSalesPage(1); setInvPage(1); setFifoPage(1); }} className={inputCls} />
                <span className="text-xs text-muted-foreground">–</span>
                <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setSalesPage(1); setInvPage(1); setFifoPage(1); }} className={inputCls} />
                {branches.length > 0 && (
                    <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setSalesPage(1); setInvPage(1); setFifoPage(1); }} className={selectCls}>
                        <option value="">{t('financialReports.allBranches')}</option>
                        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                )}
                <select value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setSalesPage(1); setInvPage(1); setFifoPage(1); }} className={selectCls}>
                    <option value="">{t('financialReports.allWarehouses')}</option>
                    {warehouses.map((w: { id: string; name: string }) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
                <select value={productId} onChange={(e) => { setProductId(e.target.value); setSalesPage(1); setInvPage(1); setFifoPage(1); }} className={selectCls}>
                    <option value="">{t('financialReports.allProducts')}</option>
                    {products.map((p: { id: string; name: string }) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
            </div>

            {/* Summary strip */}
            <div className="border-b border-primary-border/40 bg-muted/50 px-3 py-4 sm:px-4 md:px-6">
                {summaryLoading ? (
                    <div className="h-16 flex items-center justify-center text-muted-foreground text-sm">
                        <Loader2 className="animate-spin me-2" size={16} />
                        {t('financialReports.loading')}
                    </div>
                ) : summaryRes ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="rounded-xl border border-primary-border bg-card p-4">
                            <p className="text-xs text-muted-foreground font-medium">{t('financialReports.totalRevenue')}</p>
                            <p className="text-xl font-semibold mt-1">{fmtMoney(Number(summaryRes.total_revenue))}</p>
                            <p className="text-[10px] text-muted-foreground mt-1">{summaryRes.revenue_basis === 'line_items' ? t('financialReports.basisLine') : t('financialReports.basisOrder')}</p>
                        </div>
                        <div className="rounded-xl border border-primary-border bg-card p-4">
                            <p className="text-xs text-muted-foreground font-medium">{t('financialReports.totalCogs')}</p>
                            <p className="text-xl font-semibold mt-1">{fmtMoney(Number(summaryRes.total_cogs))}</p>
                        </div>
                        <div className="rounded-xl border border-primary-border bg-card p-4">
                            <p className="text-xs text-muted-foreground font-medium">{t('financialReports.totalProfit')}</p>
                            <p className="text-xl font-semibold mt-1 text-primary">{fmtMoney(Number(summaryRes.total_profit))}</p>
                        </div>
                    </div>
                ) : null}
            </div>

            <div className="flex gap-1 overflow-x-auto border-b border-primary-border/40 px-3 pt-4 sm:px-4 md:px-6">
                {tabs.map(({ id, label }) => (
                    <button
                        key={id}
                        type="button"
                        onClick={() => setTab(id)}
                        className={cn(
                            'relative px-4 py-2.5 text-sm font-medium rounded-t-lg border border-transparent border-b-0 transition-colors',
                            tab === id
                                ? 'bg-bg text-text -mb-px border-primary-border border-b-bg after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary'
                                : 'text-muted-foreground hover:text-text',
                        )}
                    >
                        {label}
                    </button>
                ))}
            </div>

            <div className="flex-1 space-y-6 px-3 py-4 sm:px-4 md:px-6">
                {tab === 'pnl' && (
                    <section className="space-y-4">
                        {pnlLoading ? (
                            <div className="flex justify-center py-16 text-muted-foreground"><Loader2 className="animate-spin" /></div>
                        ) : pnlRes ? (
                            <>
                            <div className="flex flex-wrap items-center gap-2 max-w-3xl">
                                <span className="text-xs font-medium text-muted-foreground">{t('financialReports.revenueBasisLabel')}:</span>
                                <span className={cn(
                                    'text-xs font-semibold px-2.5 py-1 rounded-md border',
                                    pnlRes.revenue_basis === 'line_items'
                                        ? 'bg-muted text-text border-primary-border'
                                        : 'bg-primary-bg text-primary border-primary-border',
                                )}>
                                    {pnlRes.revenue_basis === 'line_items' ? t('financialReports.basisLine') : t('financialReports.basisOrder')}
                                </span>
                                <span className="text-xs text-muted-foreground">{t('financialReports.revenueBasisHint')}</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-3xl">
                                <div className="rounded-xl bg-card p-5 space-y-2">
                                    <p className="text-sm text-muted-foreground">{t('financialReports.revenue')}</p>
                                    <p className="text-2xl font-semibold">{fmtMoney(Number(pnlRes.revenue))}</p>
                                </div>
                                <div className="rounded-xl bg-card p-5 space-y-2">
                                    <p className="text-sm text-muted-foreground">{t('financialReports.cogs')}</p>
                                    <p className="text-2xl font-semibold">{fmtMoney(Number(pnlRes.cost_of_goods_sold))}</p>
                                </div>
                                <div className="rounded-xl bg-card p-5 space-y-2">
                                    <p className="text-sm text-muted-foreground">{t('financialReports.grossProfit')}</p>
                                    <p className="text-2xl font-semibold text-primary">{fmtMoney(Number(pnlRes.gross_profit))}</p>
                                </div>
                                <div className="rounded-xl bg-card p-5 space-y-2">
                                    <p className="text-sm text-muted-foreground">{t('financialReports.grossMargin')}</p>
                                    <p className="text-2xl font-semibold">{pnlRes.gross_margin != null ? `${fmtNum(Number(pnlRes.gross_margin), 2)}%` : '—'}</p>
                                </div>
                                <p className="md:col-span-2 text-xs text-muted-foreground leading-relaxed">
                                    {t('financialReports.pnlExplain')}
                                </p>
                            </div>
                            </>
                        ) : null}
                    </section>
                )}

                {tab === 'sales' && (
                    <section>
                        <div className="bg-card rounded-xl overflow-hidden">
                            {salesLoading ? (
                                <div className="py-16 flex justify-center"><Loader2 className="animate-spin text-muted-foreground" /></div>
                            ) : (
                                <>
                                    <div className="overflow-x-auto">
                                        <table className="w-full min-w-[980px] text-sm">
                                            <thead>
                                                <tr className="border-b border-primary-border/40 bg-muted">
                                                    <th className="text-start px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colOrder')}</th>
                                                    <th className="text-start px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colProduct')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colQty')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colSalePrice')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colRevenue')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colUnitCost')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colCost')}</th>
                                                    <th className="text-end px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colProfit')}</th>
                                                    <th className="text-end px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colMargin')}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-primary-border/50">
                                                {(salesRes?.data ?? []).map((r: any) => (
                                                    <tr key={r.id} className="hover:bg-primary-bg">
                                                        <td className="px-4 py-2 font-mono text-xs">{r.order_id}</td>
                                                        <td className="px-3 py-2 max-w-[160px] truncate">{r.product?.name}</td>
                                                        <td className="px-3 py-2 text-end">{fmtNum(r.qty, 2)}</td>
                                                        <td className="px-3 py-2 text-end">{fmtMoney(r.sale_price)}</td>
                                                        <td className="px-3 py-2 text-end font-medium">{fmtMoney(r.revenue)}</td>
                                                        <td className="px-3 py-2 text-end text-muted-foreground">{fmtNum(r.unit_cost, 4)}</td>
                                                        <td className="px-3 py-2 text-end">{fmtMoney(r.total_cost)}</td>
                                                        <td className="px-4 py-2 text-end font-medium text-primary">{fmtMoney(r.profit)}</td>
                                                        <td className="px-4 py-2 text-end text-muted-foreground">{r.margin_percent != null ? `${fmtNum(r.margin_percent, 2)}%` : '—'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    {salesRes?.meta && salesRes.meta.last_page > 1 && (
                                        <div className="px-4 py-3 border-t border-primary-border/40 flex items-center justify-between">
                                            <span className="text-xs text-muted-foreground">{t('common.page', { page: salesRes.meta.current_page, total: salesRes.meta.last_page })}</span>
                                            <div className="flex gap-1">
                                                <button type="button" disabled={salesRes.meta.current_page === 1} onClick={() => setSalesPage((p) => p - 1)} className="h-7 w-7 rounded border border-primary-border flex items-center justify-center disabled:opacity-40"><ChevronLeft size={13} className="rtl:rotate-180" /></button>
                                                <button type="button" disabled={salesRes.meta.current_page === salesRes.meta.last_page} onClick={() => setSalesPage((p) => p + 1)} className="h-7 w-7 rounded border border-primary-border flex items-center justify-center disabled:opacity-40"><ChevronRight size={13} className="rtl:rotate-180" /></button>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </section>
                )}

                {tab === 'inventory' && (
                    <section className="space-y-2">
                        {inventorySnapshotAt && (
                            <p className="text-xs text-muted-foreground">
                                {t('financialReports.valuationSnapshot', {
                                    time: new Date(inventorySnapshotAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
                                })}
                            </p>
                        )}
                        <div className="bg-card rounded-xl overflow-hidden">
                            {invLoading ? (
                                <div className="py-16 flex justify-center"><Loader2 className="animate-spin text-muted-foreground" /></div>
                            ) : (
                                <>
                                    <div className="overflow-x-auto">
                                        <table className="w-full min-w-[760px] text-sm">
                                            <thead>
                                                <tr className="border-b border-primary-border/40 bg-muted">
                                                    <th className="text-start px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colProduct')}</th>
                                                    <th className="text-start px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colWarehouse')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colQtyOnHand')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colAvgCost')}</th>
                                                    <th className="text-end px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colTotalValue')}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-primary-border/50">
                                                {(invRes?.data ?? []).map((r: any) => (
                                                    <tr key={`${r.product?.id}-${r.warehouse?.id}`} className="hover:bg-primary-bg">
                                                        <td className="px-4 py-2">{r.product?.name}</td>
                                                        <td className="px-3 py-2 text-muted-foreground">{r.warehouse?.name}</td>
                                                        <td className="px-3 py-2 text-end">{fmtNum(r.qty_on_hand, 4)}</td>
                                                        <td className="px-3 py-2 text-end">{fmtNum(r.average_cost, 4)}</td>
                                                        <td className="px-4 py-2 text-end font-medium">{fmtMoney(r.total_value)}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    {invRes?.meta && invRes.meta.last_page > 1 && (
                                        <div className="px-4 py-3 border-t border-primary-border/40 flex items-center justify-between">
                                            <span className="text-xs text-muted-foreground">{t('common.page', { page: invRes.meta.current_page, total: invRes.meta.last_page })}</span>
                                            <div className="flex gap-1">
                                                <button type="button" disabled={invRes.meta.current_page === 1} onClick={() => setInvPage((p) => p - 1)} className="h-7 w-7 rounded border border-primary-border flex items-center justify-center disabled:opacity-40"><ChevronLeft size={13} className="rtl:rotate-180" /></button>
                                                <button type="button" disabled={invRes.meta.current_page === invRes.meta.last_page} onClick={() => setInvPage((p) => p + 1)} className="h-7 w-7 rounded border border-primary-border flex items-center justify-center disabled:opacity-40"><ChevronRight size={13} className="rtl:rotate-180" /></button>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </section>
                )}

                {tab === 'fifo' && (
                    <section className="space-y-6">
                        <div className="bg-card rounded-xl overflow-hidden">
                            {fifoLoading ? (
                                <div className="py-16 flex justify-center"><Loader2 className="animate-spin text-muted-foreground" /></div>
                            ) : (
                                <>
                                    <div className="overflow-x-auto">
                                        <table className="w-full min-w-[880px] text-sm">
                                            <thead>
                                                <tr className="border-b border-primary-border/40 bg-muted">
                                                    <th className="text-start px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colOrder')}</th>
                                                    <th className="text-start px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colProduct')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colQty')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colSalePrice')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colLineRevenue')}</th>
                                                    <th className="text-end px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colFifoCost')}</th>
                                                    <th className="text-end px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase">{t('financialReports.colProfit')}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-primary-border/50">
                                                {(fifoRes?.data ?? []).map((r: any) => (
                                                    <tr key={r.id} className="hover:bg-primary-bg">
                                                        <td className="px-4 py-2 font-mono text-xs">{r.order_id}</td>
                                                        <td className="px-3 py-2 max-w-[180px] truncate">{r.product?.name}</td>
                                                        <td className="px-3 py-2 text-end">{fmtNum(r.qty, 2)}</td>
                                                        <td className="px-3 py-2 text-end">{fmtMoney(r.sale_price)}</td>
                                                        <td className="px-3 py-2 text-end">{fmtMoney(r.line_revenue)}</td>
                                                        <td className="px-3 py-2 text-end">{fmtMoney(r.actual_fifo_cost)}</td>
                                                        <td className="px-4 py-2 text-end font-medium text-primary">{fmtMoney(r.profit)}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    {fifoRes?.meta && fifoRes.meta.last_page > 1 && (
                                        <div className="px-4 py-3 border-t border-primary-border/40 flex items-center justify-between">
                                            <span className="text-xs text-muted-foreground">{t('common.page', { page: fifoRes.meta.current_page, total: fifoRes.meta.last_page })}</span>
                                            <div className="flex gap-1">
                                                <button type="button" disabled={fifoRes.meta.current_page === 1} onClick={() => setFifoPage((p) => p - 1)} className="h-7 w-7 rounded border border-primary-border flex items-center justify-center disabled:opacity-40"><ChevronLeft size={13} className="rtl:rotate-180" /></button>
                                                <button type="button" disabled={fifoRes.meta.current_page === fifoRes.meta.last_page} onClick={() => setFifoPage((p) => p + 1)} className="h-7 w-7 rounded border border-primary-border flex items-center justify-center disabled:opacity-40"><ChevronRight size={13} className="rtl:rotate-180" /></button>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <div>
                                <h3 className="text-sm font-semibold mb-3">{t('financialReports.topProfitable')}</h3>
                                <div className="rounded-xl bg-card divide-y divide-primary-border/50">
                                    {(summaryRes?.top_profitable_products ?? []).slice(0, 8).map((r: any) => (
                                        <div key={r.product_id} className="px-4 py-2.5 flex justify-between text-sm">
                                            <span className="truncate pe-2">{r.product_name}</span>
                                            <span className="font-medium text-primary shrink-0">{fmtMoney(r.profit)}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div>
                                <h3 className="text-sm font-semibold mb-3">{t('financialReports.worstMargin')}</h3>
                                <div className="rounded-xl bg-card divide-y divide-primary-border/50">
                                    {(summaryRes?.worst_margin_products ?? []).slice(0, 8).map((r: any) => (
                                        <div key={r.product_id} className="px-4 py-2.5 flex justify-between text-sm">
                                            <span className="truncate pe-2">{r.product_name}</span>
                                            <span className="text-destructive shrink-0">{r.margin_percent != null ? `${fmtNum(r.margin_percent, 2)}%` : '—'}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </section>
                )}

                {chartTop.length > 0 && tab !== 'fifo' && (
                    <section>
                        <h3 className="text-sm font-semibold mb-3">{t('financialReports.chartTopProfit')}</h3>
                        <div className="bg-card rounded-xl p-4">
                            <div className="h-56 w-full min-w-0 min-h-[14rem]">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={chartTop} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                                    <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={48} />
                                    <YAxis tick={{ fontSize: 10 }} tickFormatter={fmtDollar} width={48} />
                                    <Tooltip formatter={fmtMoney} />
                                    <Bar dataKey="profit" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                            </div>
                        </div>
                    </section>
                )}

                <p className="text-[11px] text-muted-foreground leading-relaxed max-w-3xl border-t border-primary-border/40 pt-6 mt-4">
                    {t('financialReports.refundNote')}
                </p>
            </div>
        </div>
    );
}
