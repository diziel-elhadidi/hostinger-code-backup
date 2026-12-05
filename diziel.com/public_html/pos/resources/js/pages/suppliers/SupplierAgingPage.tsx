import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock, Download } from 'lucide-react';
import api from '@/services/api';
import { downloadBlob, XLSX_MIME } from '@/lib/downloadBlob';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

interface AgingRow {
    supplier_id: string;
    supplier_name: string;
    current: number;
    '1_30': number;
    '31_60': number;
    '61_90': number;
    over_90: number;
    total_balance: number;
}

export default function SupplierAgingPage() {
    const { t } = useTranslation();
    const can = useAuthStore((s) => s.can);
    const [searchParams] = useSearchParams();
    const [asOf, setAsOf] = useState('');
    const [supplierId, setSupplierId] = useState(searchParams.get('supplier_id') ?? '');

    const suppliersQ = useQuery({
        queryKey: ['suppliers-simple'],
        queryFn: () => api.get('/suppliers', { params: { per_page: 100 } }).then(r => r.data.data as { id: string; name: string }[]),
        staleTime: 10 * 60_000,
    });

    const agingQ = useQuery({
        queryKey: ['supplier-aging', asOf, supplierId],
        queryFn: () =>
            api.get('/suppliers/aging', {
                params: { as_of: asOf || undefined, supplier_id: supplierId || undefined },
            }).then(r => r.data),
        staleTime: 60_000,
        placeholderData: (prev: any) => prev,
    });

    const rows: AgingRow[] = agingQ.data?.data ?? [];

    const totals = useMemo(() => rows.reduce(
        (acc, r) => ({
            current: acc.current + r.current,
            '1_30': acc['1_30'] + r['1_30'],
            '31_60': acc['31_60'] + r['31_60'],
            '61_90': acc['61_90'] + r['61_90'],
            over_90: acc.over_90 + r.over_90,
            total_balance: acc.total_balance + r.total_balance,
        }),
        { current: 0, '1_30': 0, '31_60': 0, '61_90': 0, over_90: 0, total_balance: 0 }
    ), [rows]);

    const handleExport = () => {
        void downloadBlob(
            '/export/suppliers/aging',
            { as_of: asOf || undefined, supplier_id: supplierId || undefined },
            `suppliers-aging-${asOf || new Date().toISOString().slice(0, 10)}.xlsx`,
            XLSX_MIME,
        );
    };

    return (
        <div className="flex flex-col gap-6 p-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-semibold text-text">{t('supplierAging.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('supplierAging.subtitle')}</p>
                </div>
                {can('supplier-ledger.export') && (
                    <button onClick={handleExport}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg border border-primary-border text-sm hover:bg-primary-bg transition-colors">
                        <Download className="w-4 h-4" /> {t('supplierAging.export')}
                    </button>
                )}
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-3">
                <div className="flex items-center gap-2">
                    <label className="text-sm text-muted-foreground">{t('supplierAging.asOf')}</label>
                    <input type="date" value={asOf} onChange={e => setAsOf(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
                </div>
                <select value={supplierId} onChange={e => setSupplierId(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                    <option value="">{t('supplierAging.filterSupplier')}</option>
                    {suppliersQ.data?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
            </div>

            {/* Note */}
            <p className="text-xs text-muted-foreground italic">{t('supplierAging.agingNote')}</p>

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('supplierAging.colSupplier')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierAging.colCurrent')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierAging.col1_30')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierAging.col31_60')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierAging.col61_90')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierAging.colOver90')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierAging.colTotal')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {agingQ.isLoading ? (
                            <tr><td colSpan={7} className="text-center py-12 text-muted-foreground">Loading…</td></tr>
                        ) : rows.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="py-16 text-center">
                                    <Clock className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                                    <p className="text-muted-foreground text-sm">{t('supplierAging.noData')}</p>
                                </td>
                            </tr>
                        ) : (
                            <>
                                {rows.map(r => (
                                    <tr key={r.supplier_id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                                        <td className="px-4 py-3 font-medium">{r.supplier_name}</td>
                                        <td className="px-4 py-3 text-end font-mono">{r.current > 0 ? r.current.toFixed(2) : '—'}</td>
                                        <td className="px-4 py-3 text-end font-mono">{r['1_30'] > 0 ? r['1_30'].toFixed(2) : '—'}</td>
                                        <td className="px-4 py-3 text-end font-mono">{r['31_60'] > 0 ? r['31_60'].toFixed(2) : '—'}</td>
                                        <td className="px-4 py-3 text-end font-mono text-primary">{r['61_90'] > 0 ? r['61_90'].toFixed(2) : '—'}</td>
                                        <td className="px-4 py-3 text-end font-mono text-destructive">{r.over_90 > 0 ? r.over_90.toFixed(2) : '—'}</td>
                                        <td className="px-4 py-3 text-end font-mono font-semibold text-primary">{r.total_balance.toFixed(2)}</td>
                                    </tr>
                                ))}
                                {/* Totals row */}
                                <tr className="border-t-2 border-primary-border bg-muted font-semibold">
                                    <td className="px-4 py-3">{t('common.total')}</td>
                                    <td className="px-4 py-3 text-end font-mono">{totals.current.toFixed(2)}</td>
                                    <td className="px-4 py-3 text-end font-mono">{totals['1_30'].toFixed(2)}</td>
                                    <td className="px-4 py-3 text-end font-mono">{totals['31_60'].toFixed(2)}</td>
                                    <td className="px-4 py-3 text-end font-mono text-primary">{totals['61_90'].toFixed(2)}</td>
                                    <td className="px-4 py-3 text-end font-mono text-destructive">{totals.over_90.toFixed(2)}</td>
                                    <td className="px-4 py-3 text-end font-mono text-primary">{totals.total_balance.toFixed(2)}</td>
                                </tr>
                            </>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
