import { useState } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { useQuery } from '@tanstack/react-query';
import { Search, Warehouse, AlertTriangle, Package } from 'lucide-react';
import api from '@/services/api';
import { useTranslation } from 'react-i18next';

interface ProductInfo {
    id: string;
    name: string;
    sku: string;
    unit: string;
    low_stock_threshold: number | null;
}

interface WarehouseInfo {
    id: string;
    name: string;
    code: string;
    type: string;
}

interface BranchInfo { id: string; name: string }

interface BalanceRow {
    id: string;
    on_hand_qty: number;
    reserved_qty: number;
    available_qty: number;
    average_cost: number;
    last_movement_at: string | null;
    product: ProductInfo | null;
    warehouse: WarehouseInfo | null;
    branch: BranchInfo | null;
}

const TYPE_COLORS: Record<string, string> = {
    main: 'bg-primary-bg text-primary border border-primary-border',
    transit: 'bg-muted text-text border border-primary-border',
    damaged: 'bg-muted text-destructive border border-destructive',
    returns: 'bg-muted text-muted-foreground border border-primary-border',
};

function stockStatus(row: BalanceRow): 'out' | 'low' | 'ok' {
    if (row.on_hand_qty <= 0) return 'out';
    if (row.product?.low_stock_threshold != null && row.on_hand_qty <= row.product.low_stock_threshold) return 'low';
    return 'ok';
}

const fieldFocus =
    'focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary';

export default function WarehouseStockPage() {
    const { t } = useTranslation();
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebouncedValue(search);
    const [branchFilter, setBranchFilter] = useState('');
    const [warehouseFilter, setWarehouseFilter] = useState('');
    const [lowStockOnly, setLowStockOnly] = useState(false);
    const [page, setPage] = useState(1);

    const { data: branchData } = useQuery({
        queryKey: ['branches-simple'],
        queryFn: () => api.get('/branches').then((r) => r.data),
        staleTime: 10 * 60_000,
    });

    const { data: warehouseData } = useQuery({
        queryKey: ['warehouses-simple', branchFilter],
        queryFn: () =>
            api.get('/warehouses', { params: { branch_id: branchFilter || undefined, per_page: 200 } }).then((r) => r.data),
        staleTime: 10 * 60_000,
    });

    const { data, isLoading } = useQuery({
        queryKey: ['warehouse-stock', page, debouncedSearch, branchFilter, warehouseFilter, lowStockOnly],
        queryFn: () =>
            api.get('/inventory/warehouses', {
                params: {
                    page,
                    search: debouncedSearch || undefined,
                    branch_id: branchFilter || undefined,
                    warehouse_id: warehouseFilter || undefined,
                    low_stock: lowStockOnly ? true : undefined,
                    per_page: 50,
                },
            }).then((r) => r.data),
        staleTime: 30_000,
        placeholderData: (prev) => prev,
    });

    const rows: BalanceRow[] = data?.data ?? [];
    const meta = data?.meta ?? {};
    const branches = branchData?.data ?? [];
    const warehouses = warehouseData?.data ?? [];

    return (
        <div className="p-6 max-w-7xl mx-auto">
            <div className="flex items-center justify-between mb-6">
                <div>
                    <h1 className="text-2xl font-bold text-text">{t('warehouseStockPage.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('warehouseStockPage.subtitle')}</p>
                </div>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-3 mb-4">
                <div className="relative flex-1 min-w-48">
                    <Search className="absolute start-3 top-2.5 w-4 h-4 text-muted-foreground" />
                    <input
                        type="text"
                        placeholder={t('warehouseStockPage.searchPlaceholder')}
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                        className={`w-full ps-9 pe-4 py-2 text-sm border border-primary-border rounded-lg bg-bg text-text ${fieldFocus}`}
                    />
                </div>
                <select
                    value={branchFilter}
                    onChange={(e) => { setBranchFilter(e.target.value); setWarehouseFilter(''); setPage(1); }}
                    className={`border border-primary-border rounded-lg px-3 py-2 text-sm bg-bg text-text ${fieldFocus}`}
                >
                    <option value="">{t('common.allBranches')}</option>
                    {branches.map((b: any) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                </select>
                <select
                    value={warehouseFilter}
                    onChange={(e) => { setWarehouseFilter(e.target.value); setPage(1); }}
                    className={`border border-primary-border rounded-lg px-3 py-2 text-sm bg-bg text-text ${fieldFocus}`}
                >
                    <option value="">{t('warehouseStockPage.allWarehouses')}</option>
                    {warehouses.map((w: any) => (
                        <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
                    ))}
                </select>
                <label className="flex items-center gap-2 px-3 py-2 border border-primary-border rounded-lg cursor-pointer hover:bg-primary-bg text-sm text-text">
                    <input
                        type="checkbox"
                        checked={lowStockOnly}
                        onChange={(e) => { setLowStockOnly(e.target.checked); setPage(1); }}
                        className="rounded border-primary-border text-primary focus:ring-primary"
                    />
                    <AlertTriangle className="w-3.5 h-3.5 text-primary" />
                    {t('warehouseStockPage.lowStockOnly')}
                </label>
            </div>

            {/* Table */}
            <div className="bg-muted rounded-xl border border-primary-border overflow-hidden">
                {isLoading ? (
                    <div className="p-12 text-center text-muted-foreground text-sm">{t('warehouseStockPage.loading')}</div>
                ) : rows.length === 0 ? (
                    <div className="p-12 text-center bg-bg">
                        <Package className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                        <p className="text-muted-foreground text-sm">{t('warehouseStockPage.noRows')}</p>
                    </div>
                ) : (
                    <table className="w-full text-sm bg-bg">
                        <thead>
                            <tr className="border-b border-primary-border/40 bg-muted">
                                <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('warehouseStockPage.colProduct')}</th>
                                <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('warehouseStockPage.colWarehouse')}</th>
                                <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('warehouseStockPage.colBranch')}</th>
                                <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('warehouseStockPage.colOnHand')}</th>
                                <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('warehouseStockPage.colReserved')}</th>
                                <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('warehouseStockPage.colAvailable')}</th>
                                <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('warehouseStockPage.colAvgCost')}</th>
                                <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('warehouseStockPage.colStatus')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-primary-border/50">
                            {rows.map((row) => {
                                const status = stockStatus(row);
                                return (
                                    <tr key={row.id} className="hover:bg-primary-bg transition-colors">
                                        <td className="px-4 py-3">
                                            <div className="font-medium text-text">{row.product?.name}</div>
                                            <div className="text-xs text-muted-foreground font-mono">{row.product?.sku}</div>
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex items-center gap-2">
                                                <span className={`text-xs px-1.5 py-0.5 rounded font-mono font-medium ${TYPE_COLORS[row.warehouse?.type ?? 'main']}`}>
                                                    {row.warehouse?.code}
                                                </span>
                                                <span className="text-text">{row.warehouse?.name}</span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-muted-foreground">{row.branch?.name}</td>
                                        <td className="px-4 py-3 text-end font-mono font-medium text-text">
                                            {row.on_hand_qty.toFixed(2)}
                                            <span className="text-muted-foreground text-xs ms-1">{row.product?.unit}</span>
                                        </td>
                                        <td className="px-4 py-3 text-end font-mono text-muted-foreground">
                                            {row.reserved_qty > 0 ? row.reserved_qty.toFixed(2) : '—'}
                                        </td>
                                        <td className="px-4 py-3 text-end font-mono font-medium">
                                            <span className={row.available_qty <= 0 ? 'text-destructive' : 'text-text'}>
                                                {row.available_qty.toFixed(2)}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-end font-mono text-muted-foreground">
                                            {row.average_cost > 0 ? row.average_cost.toFixed(4) : '—'}
                                        </td>
                                        <td className="px-4 py-3">
                                            {status === 'out' && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-muted text-destructive border border-destructive">
                                                    {t('warehouseStockPage.outOfStock')}
                                                </span>
                                            )}
                                            {status === 'low' && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-primary-bg text-primary border border-primary-border">
                                                    <AlertTriangle className="w-3 h-3" /> {t('warehouseStockPage.lowStock')}
                                                </span>
                                            )}
                                            {status === 'ok' && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-muted text-text border border-primary-border">
                                                    {t('warehouseStockPage.ok')}
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            {meta.last_page > 1 && (
                <div className="flex items-center justify-between mt-4">
                    <p className="text-sm text-muted-foreground">
                        {t('warehouseStockPage.pagination', { page: meta.current_page, totalPages: meta.last_page, total: meta.total })}
                    </p>
                    <div className="flex gap-2">
                        <button
                            disabled={page === 1}
                            onClick={() => setPage((p) => p - 1)}
                            className="px-3 py-1.5 text-sm border border-primary-border rounded-lg bg-bg hover:bg-primary-bg hover:text-primary disabled:opacity-40 transition-colors"
                        >
                            {t('common.prev')}
                        </button>
                        <button
                            disabled={page === meta.last_page}
                            onClick={() => setPage((p) => p + 1)}
                            className="px-3 py-1.5 text-sm border border-primary-border rounded-lg bg-bg hover:bg-primary-bg hover:text-primary disabled:opacity-40 transition-colors"
                        >
                            {t('common.next')}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
