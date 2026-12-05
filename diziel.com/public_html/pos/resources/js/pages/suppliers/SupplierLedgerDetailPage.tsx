import { useState } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Download, CreditCard } from 'lucide-react';
import api from '@/services/api';
import { downloadBlob, XLSX_MIME } from '@/lib/downloadBlob';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from 'react-i18next';

interface LedgerEntry {
    id: string;
    type: string;
    reference_id: string | null;
    description: string | null;
    debit: number;
    credit: number;
    balance_after: number;
    entry_date: string;
}

interface LedgerResponse {
    supplier: { id: string; name: string };
    opening_balance: number;
    current_balance: number;
    totals: { total_debit: number; total_credit: number };
    entries: LedgerEntry[];
    meta: { current_page: number; last_page: number; total: number; per_page: number };
}

const TYPE_OPTIONS = ['opening_balance', 'goods_receipt', 'payment', 'adjustment', 'refund'];

export default function SupplierLedgerDetailPage() {
    const { id: supplierId } = useParams<{ id: string }>();
    const [searchParams, setSearchParams] = useSearchParams();
    const { t } = useTranslation();
    const can = useAuthStore((s) => s.can);
    const qc = useQueryClient();

    const [type, setType] = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [page, setPage] = useState(1);
    const [showPayment, setShowPayment] = useState(searchParams.get('openPayment') === '1');
    const [payForm, setPayForm] = useState({ amount: '', payment_method: '', reference: '', notes: '', paid_at: '' });
    const [payErrors, setPayErrors] = useState<Record<string, string[]>>({});

    const ledgerQ = useQuery({
        queryKey: ['supplier-ledger', supplierId, type, dateFrom, dateTo, page],
        queryFn: () =>
            api.get(`/suppliers/${supplierId}/ledger`, {
                params: { type: type || undefined, date_from: dateFrom || undefined, date_to: dateTo || undefined, page, per_page: 20 },
            }).then(r => r.data.data as LedgerResponse),
        enabled: !!supplierId,
        staleTime: 30_000,
        placeholderData: (prev) => prev,
    });

    const data = ledgerQ.data;
    const entries: LedgerEntry[] = data?.entries ?? [];
    const meta = data?.meta;

    const recordPayment = useMutation({
        mutationFn: (body: typeof payForm) =>
            api.post(`/suppliers/${supplierId}/payments`, {
                ...body,
                amount: parseFloat(body.amount),
                paid_at: body.paid_at || undefined,
            }),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['supplier-ledger', supplierId] });
            closePayment();
            setPayForm({ amount: '', payment_method: '', reference: '', notes: '', paid_at: '' });
            setPayErrors({});
        },
        onError: (err: any) => setPayErrors(err.response?.data?.errors ?? {}),
    });

    const handleExport = () => {
        void downloadBlob(
            `/export/suppliers/${supplierId}/ledger`,
            {
                type: type || undefined,
                date_from: dateFrom || undefined,
                date_to: dateTo || undefined,
            },
            `supplier-ledger-${supplierId}-${dateFrom ?? 'all'}-to-${dateTo ?? 'all'}.xlsx`,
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

    const openPayment = () => {
        setShowPayment(true);
        const next = new URLSearchParams(searchParams);
        next.set('openPayment', '1');
        setSearchParams(next, { replace: true });
    };

    const closePayment = () => {
        setShowPayment(false);
        const next = new URLSearchParams(searchParams);
        next.delete('openPayment');
        setSearchParams(next, { replace: true });
    };

    return (
        <div className="flex flex-col gap-6 p-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-semibold text-text">
                        {data ? t('supplierLedger.supplierLedgerTitle', { name: data.supplier.name }) : 'Supplier Ledger'}
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('supplierLedger.subtitle')}</p>
                    {supplierId && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                            <Link to="/suppliers" className="rounded-md border border-primary-border px-2 py-1 hover:bg-primary-bg">
                                {t('supplierLedger.tabInfo')}
                            </Link>
                            <span className="rounded-md border border-primary-border bg-primary px-2 py-1 text-primary-foreground">
                                {t('supplierLedger.tabLedger')}
                            </span>
                            <Link to={`/suppliers/aging?supplier_id=${supplierId}`} className="rounded-md border border-primary-border px-2 py-1 hover:bg-primary-bg">
                                {t('supplierLedger.tabAging')}
                            </Link>
                            <button
                                type="button"
                                onClick={openPayment}
                                className="rounded-md border border-primary-border px-2 py-1 hover:bg-primary-bg"
                            >
                                {t('supplierLedger.tabPayments')}
                            </button>
                        </div>
                    )}
                </div>
                <div className="flex gap-2">
                    {can('supplier-payments.create') && (
                        <button onClick={openPayment}
                            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary-hover transition-colors">
                            <CreditCard className="w-4 h-4" /> {t('suppliersPage.recordPayment')}
                        </button>
                    )}
                    {can('supplier-ledger.export') && (
                        <button onClick={handleExport}
                            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-primary-border text-sm hover:bg-primary-bg transition-colors">
                            <Download className="w-4 h-4" /> {t('supplierLedger.export')}
                        </button>
                    )}
                </div>
            </div>

            {/* Summary Cards */}
            {data && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <SummaryCard label={t('supplierLedger.openingBalance')} value={data.opening_balance} />
                    <SummaryCard label={t('supplierLedger.totalPurchases')} value={data.totals.total_credit} color="text-primary" />
                    <SummaryCard label={t('supplierLedger.totalPayments')} value={data.totals.total_debit} color="text-destructive" />
                    <SummaryCard label={t('supplierLedger.currentBalance')} value={data.current_balance} color="text-primary" bold />
                </div>
            )}

            {/* Filters */}
            <div className="flex flex-wrap gap-3">
                <select value={type} onChange={e => { setType(e.target.value); setPage(1); }}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                    <option value="">{t('supplierLedger.filterType')}</option>
                    {TYPE_OPTIONS.map(o => <option key={o} value={o}>{typeLabel(o)}</option>)}
                </select>
                <input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPage(1); }}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
                <input type="date" value={dateTo} onChange={e => { setDateTo(e.target.value); setPage(1); }}
                    className="px-3 py-2 rounded-lg border border-input bg-bg text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
            </div>

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colDate')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colType')}</th>
                            <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colDescription')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colDebit')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colCredit')}</th>
                            <th className="text-end px-4 py-3 font-medium text-muted-foreground">{t('supplierLedger.colBalance')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {ledgerQ.isLoading ? (
                            <tr><td colSpan={6} className="text-center py-12 text-muted-foreground">{t('common.loading')}</td></tr>
                        ) : entries.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="py-16 text-center">
                                    <BookOpen className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                                    <p className="text-muted-foreground text-sm">{t('supplierLedger.noEntries')}</p>
                                </td>
                            </tr>
                        ) : entries.map(e => (
                            <tr key={e.id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                                <td className="px-4 py-3 text-muted-foreground text-xs">{e.entry_date?.slice(0, 16)}</td>
                                <td className="px-4 py-3"><TypeBadge type={e.type} label={typeLabel(e.type)} /></td>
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

            {/* Payment Modal */}
            {showPayment && (
                <div className="modal-overlay">
                    <div className="modal-backdrop" onClick={closePayment} />
                    <div className="modal-panel">
                        <div className="modal-header">
                            <h2 className="modal-title">{t('supplierLedger.paymentModal.title')}</h2>
                            <button onClick={closePayment} className="modal-close">✕</button>
                        </div>
                        <div className="modal-body">
                            <div className="form-field">
                                <label className="form-label">{t('supplierLedger.paymentModal.amount')}</label>
                                <input type="number" step="0.01" min="0.01" value={payForm.amount}
                                    onChange={e => setPayForm(f => ({ ...f, amount: e.target.value }))}
                                    className="w-full" />
                                {payErrors.amount && <p className="form-error-text">{payErrors.amount[0]}</p>}
                            </div>
                            <div className="form-field">
                                <label className="form-label">{t('supplierLedger.paymentModal.method')}</label>
                                <select value={payForm.payment_method}
                                    onChange={e => setPayForm(f => ({ ...f, payment_method: e.target.value }))}
                                    className="w-full">
                                    <option value="">—</option>
                                    {['cash', 'bank', 'card', 'cheque', 'other'].map(m => (
                                        <option key={m} value={m}>{t(`supplierLedger.paymentModal.method${m.charAt(0).toUpperCase() + m.slice(1)}`)}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="form-field">
                                <label className="form-label">{t('supplierLedger.paymentModal.reference')}</label>
                                <input type="text" value={payForm.reference}
                                    onChange={e => setPayForm(f => ({ ...f, reference: e.target.value }))}
                                    className="w-full" />
                            </div>
                            <div className="form-field">
                                <label className="form-label">{t('supplierLedger.paymentModal.paidAt')}</label>
                                <input type="date" value={payForm.paid_at}
                                    onChange={e => setPayForm(f => ({ ...f, paid_at: e.target.value }))}
                                    className="w-full" />
                            </div>
                            <div className="form-field">
                                <label className="form-label">{t('supplierLedger.paymentModal.notes')}</label>
                                <textarea rows={2} value={payForm.notes}
                                    onChange={e => setPayForm(f => ({ ...f, notes: e.target.value }))}
                                    className="w-full resize-none" />
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button onClick={closePayment} className="btn btn-ghost">
                                {t('common.cancel')}
                            </button>
                            <button disabled={recordPayment.isPending}
                                onClick={() => recordPayment.mutate(payForm)}
                                className="btn btn-primary">
                                {recordPayment.isPending ? t('common.saving') : t('supplierLedger.paymentModal.submit')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function SummaryCard({ label, value, color = 'text-text', bold = false }: { label: string; value: number; color?: string; bold?: boolean }) {
    return (
        <div className="rounded-xl border border-primary-border bg-bg p-4">
            <p className="text-xs text-muted-foreground mb-1">{label}</p>
            <p className={`text-lg font-mono ${color} ${bold ? 'font-semibold' : ''}`}>{value.toFixed(2)}</p>
        </div>
    );
}

function TypeBadge({ type, label }: { type: string; label: string }) {
    const colors: Record<string, string> = {
        opening_balance: 'bg-primary-bg text-primary border-primary-border',
        goods_receipt:   'bg-primary-bg text-primary border-primary-border',
        payment:         'bg-primary-bg text-primary border-primary-border',
        adjustment:      'bg-muted text-text border-primary-border',
        refund:          'bg-muted text-destructive border-primary-border',
    };
    return (
        <span className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full border ${colors[type] ?? 'bg-muted text-muted-foreground border-primary-border'}`}>
            {label}
        </span>
    );
}
