import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BookOpen, Download } from 'lucide-react';
import api from '@/services/api';
import { downloadBlob, XLSX_MIME } from '@/lib/downloadBlob';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

interface LedgerEntry {
    id: string;
    supplier_id: string;
    supplier_name: string | null;
    type: string;
    reference_id: string | null;
    description: string | null;
    debit: number;
    credit: number;
    balance_after: number;
    entry_date: string;
}

interface LedgerResponse {
    data: LedgerEntry[];
    meta?: {
        current_page: number;
        per_page: number;
        total: number;
        last_page: number;
    };
}

const TYPE_OPTIONS = [
    'opening_balance', 'goods_receipt', 'payment', 'adjustment', 'refund',
];

export default function SupplierLedgerPage() {
    const { t } = useTranslation();
    const can = useAuthStore((s) => s.can);
    const [searchParams] = useSearchParams();
    const [supplierId, setSupplierId] = useState(searchParams.get('supplier_id') ?? '');
    const [type, setType] = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [page, setPage] = useState(1);

    const suppliersQ = useQuery({
        queryKey: ['suppliers-simple'],
        queryFn: () => api.get('/suppliers', { params: { per_page: 100 } }).then(r => r.data.data as { id: string; name: string }[]),
        staleTime: 10 * 60_000,
    });

    const ledgerQ = useQuery<LedgerResponse>({
        queryKey: ['supplier-ledger-global', supplierId, type, dateFrom, dateTo, page],
        queryFn: () =>
            api.get('/suppliers/ledger', {
                params: { supplier_id: supplierId || undefined, type: type || undefined, date_from: dateFrom || undefined, date_to: dateTo || undefined, page, per_page: 20 },
            }).then(r => r.data),
        staleTime: 30_000,
        placeholderData: (prev) => prev,
    });

    const entries: LedgerEntry[] = ledgerQ.data?.data ?? [];
    const meta = ledgerQ.data?.meta;
    const totals = useMemo(() => {
        const totalDebit = entries.reduce((sum, row) => sum + (row.debit || 0), 0);
        const totalCredit = entries.reduce((sum, row) => sum + (row.credit || 0), 0);
        const currentBalance = entries.length > 0 ? entries[0].balance_after : 0;
        return { totalDebit, totalCredit, currentBalance };
    }, [entries]);

    const handleExport = () => {
        void downloadBlob(
            '/export/suppliers/ledger',
            {
                supplier_id: supplierId || undefined,
                type: type || undefined,
                date_from: dateFrom || undefined,
                date_to: dateTo || undefined,
            },
            `suppliers-ledger-${dateFrom ?? 'all'}-to-${dateTo ?? 'all'}.xlsx`,
            XLSX_MIME,
        );
    };

    const typeLabel = (t_: string) => {
        const map: Record<string, string> = {
            opening_balance: t('supplierLedger.typeOpeningBalance'),
            goods_receipt:   t('supplierLedger.typeGoodsReceipt'),
            payment:         t('supplierLedger.typePayment'),
            adjustment:      t('supplierLedger.typeAdjustment'),
            refund:          t('supplierLedger.typeRefund'),
        };
        return map[t_] ?? t_;
    };

    return (
        <div className="flex flex-col gap-6 p-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-semibold text-text">{t('supplierLedger.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('supplierLedger.subtitle')}</p>
                </div>
                {can('supplier-ledger.export') && (
                    <button onClick={handleExport} className="flex items-center gap-2 px-4 py-2 rounded-lg border border-primary-border text-sm hover:bg-primary-bg transition-colors">
                        <Download className="w-4 h-4" /> {t('supplierLedger.export')}
                    </button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <SummaryCard label={t('supplierLedger.totalDebit')} value={totals.totalDebit} className="text-destructive" />
                <SummaryCard label={t('supplierLedger.totalCredit')} value={totals.totalCredit} className="text-primary" />
                <SummaryCard label={t('supplierLedger.currentBalance')} value={totals.currentBalance} className="text-primary font-semibold" />
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-3">
                <select
                    value={supplierId}
                    onChange={e => { setSupplierId(e.target.value); setPage(1); }}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                    <option value="">{t('supplierLedger.filterSupplier')}</option>
                    {suppliersQ.data?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>

                <select
                    value={type}
                    onChange={e => { setType(e.target.value); setPage(1); }}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                    <option value="">{t('supplierLedger.filterType')}</option>
                    {TYPE_OPTIONS.map(o => <option key={o} value={o}>{typeLabel(o)}</option>)}
                </select>

                <input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPage(1); }}
                    placeholder={t('supplierLedger.filterDateFrom')}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
                <input type="date" value={dateTo} onChange={e => { setDateTo(e.target.value); setPage(1); }}
                    placeholder={t('supplierLedger.filterDateTo')}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
            </div>

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colDate')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colSupplier')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colType')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colReference')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colDescription')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colDebit')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colCredit')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colBalance')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {ledgerQ.isLoading ? (
                            <tr><td colSpan={8} className="text-center py-12 text-muted-foreground">{t('common.loading')}</td></tr>
                        ) : entries.length === 0 ? (
                            <tr>
                                <td colSpan={8} className="py-16 text-center">
                                    <BookOpen className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                                    <p className="text-muted-foreground text-sm">{t('supplierLedger.noEntries')}</p>
                                </td>
                            </tr>
                        ) : entries.map(e => (
                            <tr key={e.id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                                <td className="px-4 py-3 text-muted-foreground text-xs">{e.entry_date?.slice(0, 16)}</td>
                                <td className="px-4 py-3">
                                    {e.supplier_name ? (
                                        <Link to={`/suppliers/${e.supplier_id}/ledger`} className="text-primary hover:underline">
                                            {e.supplier_name}
                                        </Link>
                                    ) : '—'}
                                </td>
                                <td className="px-4 py-3"><TypeBadge type={e.type} label={typeLabel(e.type)} /></td>
                                <td className="px-4 py-3 text-muted-foreground">{e.reference_id ?? '—'}</td>
                                <td className="px-4 py-3 text-muted-foreground">{e.description ?? '—'}</td>
                                <td className="px-4 py-3 text-end font-mono text-destructive">{e.debit > 0 ? e.debit.toFixed(2) : '—'}</td>
                                <td className="px-4 py-3 text-end font-mono text-primary">{e.credit > 0 ? e.credit.toFixed(2) : '—'}</td>
                                <td className="px-4 py-3 text-end font-mono font-semibold text-primary">{e.balance_after.toFixed(2)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {meta && meta.last_page > 1 && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>{t('common.showingOf', { from: (meta.current_page - 1) * meta.per_page + 1, to: Math.min(meta.current_page * meta.per_page, meta.total), total: meta.total })}</span>
                    <div className="flex gap-2">
                        <button disabled={page === 1} onClick={() => setPage(p => p - 1)}
                            className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-primary-bg disabled:opacity-40">{t('common.prev')}</button>
                        <button disabled={page === meta.last_page} onClick={() => setPage(p => p + 1)}
                            className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-primary-bg disabled:opacity-40">{t('common.next')}</button>
                    </div>
                </div>
            )}
        </div>
    );
}

function SummaryCard({ label, value, className = 'text-text' }: { label: string; value: number; className?: string }) {
    return (
        <div className="rounded-xl border border-primary-border bg-bg p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className={`mt-1 text-lg font-mono ${className}`}>{value.toFixed(2)}</p>
        </div>
    );
}

function TypeBadge({ type, label }: { type: string; label: string }) {
    const variants: Record<string, string> = {
        opening_balance: 'bg-primary-bg text-primary border-primary-border',
        goods_receipt:   'bg-primary-bg text-primary border-primary-border',
        payment:         'bg-primary-bg text-primary border-primary-border',
        adjustment:      'bg-muted text-text border-primary-border',
        refund:          'bg-muted text-destructive border-primary-border',
    };
    return (
        <span className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full border ${variants[type] ?? 'bg-muted text-muted-foreground border-primary-border'}`}>
            {label}
        </span>
    );
}
