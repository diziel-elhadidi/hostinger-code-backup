import { useState } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Plus, Search, CheckSquare } from 'lucide-react';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import StockCountPostConfirmDialog from './components/StockCountPostConfirmDialog';
import { useTranslation } from 'react-i18next';

interface StockCountRecord {
  id: string;
  reference: string;
  status: 'draft' | 'posted' | 'cancelled';
  branch?: { id: string; name: string } | null;
  warehouse?: { id: string; name: string; code: string } | null;
  created_at?: string | null;
}

export default function StockCountsPage() {
  const { t } = useTranslation();
  const canAny = useAuthStore((s) => s.canAny);
  const qc = useQueryClient();
  const canCreate = canAny(['stock-counts.create', 'inventory.count']);
  const canPost = canAny(['stock-counts.post', 'inventory.count']);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState('');
  const [confirmState, setConfirmState] = useState<{
    id: string;
    reference: string;
    warehouseName: string;
    itemsCount: number;
    totalGainQty: number;
    totalLossQty: number;
  } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['stock-counts', page, debouncedSearch, status],
    queryFn: () => api.get('/stock-counts', { params: { page, search: debouncedSearch || undefined, status: status || undefined, per_page: 20 } }).then((r) => r.data),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const post = useMutation({
    mutationFn: (id: string) => api.post(`/stock-counts/${id}/post`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['stock-counts'] });
      setActionError('');
      setConfirmState(null);
    },
    onError: (e: any) => {
      const code = e?.response?.data?.code;
      const message = e?.response?.data?.message;
      if (code === 'stock_count_post_invalid_state') {
        setActionError(t('stockCountsPage.invalidState'));
        return;
      }
      setActionError(message || t('stockCountsPage.failedPost'));
    },
  });

  const rows: StockCountRecord[] = data?.data ?? [];
  const meta = data?.meta;
  const openConfirm = async (row: StockCountRecord) => {
    try {
      const res = await api.get(`/stock-counts/${row.id}`);
      const full = res.data?.data;
      const items = full?.items ?? [];
      const totals = items.reduce((acc: { gain: number; loss: number }, item: any) => {
        const variance = Number(item?.variance_qty ?? 0);
        if (variance > 0) acc.gain += variance;
        if (variance < 0) acc.loss += Math.abs(variance);
        return acc;
      }, { gain: 0, loss: 0 });

      setConfirmState({
        id: row.id,
        reference: row.reference,
        warehouseName: row.warehouse ? `${row.warehouse.name} (${row.warehouse.code})` : '—',
        itemsCount: items.length,
        totalGainQty: totals.gain,
        totalLossQty: totals.loss,
      });
    } catch {
      setActionError(t('stockCountsPage.failedLoadConfirm'));
    }
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-text">{t('stockCountsPage.title')}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{t('stockCountsPage.subtitle')}</p>
        </div>
        {canCreate && (
          <Link to="/stock-counts/create" className="btn btn-primary">
            <Plus className="w-4 h-4" /> {t('stockCountsPage.newCount')}
          </Link>
        )}
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('stockCountsPage.searchPlaceholder')} className="w-full ps-9 pe-4 py-2 rounded-lg border border-input bg-bg text-sm" />
        </div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="px-3 py-2 rounded-lg border border-input bg-bg text-sm">
          <option value="">{t('stockCountsPage.allStatuses')}</option>
          <option value="draft">{t('stockCountsPage.statusDraft')}</option>
          <option value="posted">{t('stockCountsPage.statusPosted')}</option>
          <option value="cancelled">{t('stockCountsPage.statusCancelled')}</option>
        </select>
      </div>
      {actionError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {actionError}
        </div>
      )}

      <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-primary-border/40 bg-muted">
              <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('stockCountsPage.colReference')}</th>
              <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('stockCountsPage.colBranch')}</th>
              <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('stockCountsPage.colWarehouse')}</th>
              <th className="text-center px-4 py-3 font-medium text-muted-foreground">{t('stockCountsPage.colStatus')}</th>
              <th className="w-36 px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={5} className="text-center py-12 text-muted-foreground">{t('stockCountsPage.loading')}</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="text-center py-12 text-muted-foreground">{t('stockCountsPage.noRows')}</td></tr>
            ) : rows.map((row) => (
              <tr key={row.id} className="border-b border-primary-border/40 hover:bg-primary-bg">
                <td className="px-4 py-3 font-mono font-medium">{row.reference}</td>
                <td className="px-4 py-3 text-muted-foreground">{row.branch?.name ?? '—'}</td>
                <td className="px-4 py-3 text-muted-foreground">{row.warehouse ? `${row.warehouse.name} (${row.warehouse.code})` : '—'}</td>
                <td className="px-4 py-3 text-center">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${row.status === 'posted' ? 'bg-emerald-100 text-emerald-700' : row.status === 'cancelled' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>
                    {row.status}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    <Link to={`/stock-counts/${row.id}`} className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-text"><Eye className="w-3.5 h-3.5" /></Link>
                    {canPost && (
                      <button disabled={row.status !== 'draft' || post.isPending} onClick={() => openConfirm(row)} className="p-1.5 rounded-md hover:bg-emerald-50 text-muted-foreground hover:text-emerald-700 disabled:opacity-35">
                        {post.isPending && confirmState?.id === row.id
                          ? <span className="w-3.5 h-3.5 border-2 border-emerald-700/70 border-t-transparent rounded-full animate-spin inline-block" />
                          : <CheckSquare className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {meta && meta.last_page > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{t('stockCountsPage.showingOf', { count: rows.length, total: meta.total })}</span>
          <div className="flex gap-2">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40">{t('common.prev')}</button>
            <button disabled={page === meta.last_page} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40">{t('common.next')}</button>
          </div>
        </div>
      )}
      <StockCountPostConfirmDialog
        open={!!confirmState}
        loading={post.isPending}
        reference={confirmState?.reference}
        warehouseName={confirmState?.warehouseName}
        itemsCount={confirmState?.itemsCount ?? 0}
        totalGainQty={confirmState?.totalGainQty ?? 0}
        totalLossQty={confirmState?.totalLossQty ?? 0}
        onCancel={() => { if (!post.isPending) setConfirmState(null); }}
        onConfirm={() => { if (confirmState?.id) post.mutate(confirmState.id); }}
      />
    </div>
  );
}
