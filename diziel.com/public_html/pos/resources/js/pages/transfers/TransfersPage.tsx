import { useState } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Search, CheckSquare, Truck, PackageCheck, Plus } from 'lucide-react';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import TransferStatusBadge from './components/TransferStatusBadge';
import type { TransferRecord, TransferStatus } from './components/transferTypes';
import TransferActionConfirmDialog from './components/TransferActionConfirmDialog';
import { transferErrorMessage } from './components/transferUi';
import { useTranslation } from 'react-i18next';

export default function TransfersPage() {
  const { t } = useTranslation();
  const can = useAuthStore((s) => s.can);
  const qc = useQueryClient();
  const canCreate = can('transfers.create');
  const canApprove = can('transfers.approve');
  const canPost = can('transfers.post');
  const canReceive = can('transfers.receive');

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState('');
  const [confirmState, setConfirmState] = useState<{
    action: 'approve' | 'post' | 'receive';
    transfer: TransferRecord | null;
    itemsCount: number;
  } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['transfers', page, debouncedSearch, status],
    queryFn: () => api.get('/transfers', { params: { page, search: debouncedSearch || undefined, status: status || undefined, per_page: 20 } }).then((r) => r.data),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['transfers'] });
  const approve = useMutation({
    mutationFn: (id: string) => api.post(`/transfers/${id}/approve`),
    onSuccess: () => { invalidate(); setConfirmState(null); setActionError(''); },
    onError: (e: any) => setActionError(transferErrorMessage(e, t('transfersPage.failedApprove'))),
  });
  const post = useMutation({
    mutationFn: (id: string) => api.post(`/transfers/${id}/post`),
    onSuccess: () => { invalidate(); setConfirmState(null); setActionError(''); },
    onError: (e: any) => setActionError(transferErrorMessage(e, t('transfersPage.failedPost'))),
  });
  const receive = useMutation({
    mutationFn: (id: string) => api.post(`/transfers/${id}/receive`),
    onSuccess: () => { invalidate(); setConfirmState(null); setActionError(''); },
    onError: (e: any) => setActionError(transferErrorMessage(e, t('transfersPage.failedReceive'))),
  });

  const rows: TransferRecord[] = data?.data ?? [];
  const meta = data?.meta;
  const disableApprove = (s: TransferStatus) => s !== 'draft';
  const disablePost = (s: TransferStatus) => s !== 'approved';
  const disableReceive = (s: TransferStatus) => s !== 'in_transit';
  const isBusy = approve.isPending || post.isPending || receive.isPending;

  const openConfirm = async (transfer: TransferRecord, action: 'approve' | 'post' | 'receive') => {
    setActionError('');
    let itemsCount = transfer.items?.length ?? 0;
    if (!itemsCount) {
      try {
        const res = await api.get(`/transfers/${transfer.id}`);
        itemsCount = res.data?.data?.items?.length ?? 0;
      } catch {
        itemsCount = 0;
      }
    }
    setConfirmState({ action, transfer, itemsCount });
  };

  const submitAction = () => {
    if (!confirmState?.transfer) return;
    if (confirmState.action === 'approve') approve.mutate(confirmState.transfer.id);
    if (confirmState.action === 'post') post.mutate(confirmState.transfer.id);
    if (confirmState.action === 'receive') receive.mutate(confirmState.transfer.id);
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-text">{t('transfersPage.title')}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{t('transfersPage.subtitle')}</p>
        </div>
        {canCreate && (
          <Link to="/transfers/create" className="btn btn-primary">
            <Plus className="w-4 h-4" /> {t('transfersPage.newTransfer')}
          </Link>
        )}
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('transfersPage.searchPlaceholder')} className="w-full ps-9 pe-4 py-2 rounded-lg border border-input bg-bg text-sm" />
        </div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="px-3 py-2 rounded-lg border border-input bg-bg text-sm">
          <option value="">{t('transfersPage.allStatuses')}</option>
          <option value="draft">Draft</option>
          <option value="approved">Approved</option>
          <option value="in_transit">In Transit</option>
          <option value="received">Received</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {actionError && <div className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{actionError}</div>}

      <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-primary-border/40 bg-muted">
              <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('transfersPage.colReference')}</th>
              <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('transfersPage.colFrom')}</th>
              <th className="text-start px-4 py-3 font-medium text-muted-foreground">{t('transfersPage.colTo')}</th>
              <th className="text-center px-4 py-3 font-medium text-muted-foreground">{t('transfersPage.colStatus')}</th>
              <th className="w-36 px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={5} className="text-center py-12 text-muted-foreground">{t('transfersPage.loading')}</td></tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center py-14">
                  <p className="text-muted-foreground text-sm">{t('transfersPage.noRows')}</p>
                  {canCreate && <Link to="/transfers/create" className="inline-block mt-2 text-sm text-primary hover:underline">{t('transfersPage.createFirst')}</Link>}
                </td>
              </tr>
            ) : rows.map((t) => (
              <tr key={t.id} className="border-b border-primary-border/40 hover:bg-primary-bg">
                <td className="px-4 py-3 font-mono font-medium">{t.reference}</td>
                <td className="px-4 py-3 text-muted-foreground">{t.from_warehouse ? `${t.from_warehouse.name} (${t.from_warehouse.code})` : '—'}</td>
                <td className="px-4 py-3 text-muted-foreground">{t.to_warehouse ? `${t.to_warehouse.name} (${t.to_warehouse.code})` : '—'}</td>
                <td className="px-4 py-3 text-center"><TransferStatusBadge status={t.status} /></td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    <Link to={`/transfers/${t.id}`} className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-text"><Eye className="w-3.5 h-3.5" /></Link>
                    {canApprove && (
                      <button disabled={disableApprove(t.status) || isBusy} onClick={() => openConfirm(t, 'approve')} className="p-1.5 rounded-md hover:bg-blue-50 text-muted-foreground hover:text-blue-600 disabled:opacity-35">
                        {approve.isPending && confirmState?.transfer?.id === t.id && confirmState.action === 'approve'
                          ? <span className="w-3.5 h-3.5 border-2 border-blue-600/70 border-t-transparent rounded-full animate-spin inline-block" />
                          : <CheckSquare className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    {canPost && (
                      <button disabled={disablePost(t.status) || isBusy} onClick={() => openConfirm(t, 'post')} className="p-1.5 rounded-md hover:bg-purple-50 text-muted-foreground hover:text-purple-700 disabled:opacity-35">
                        {post.isPending && confirmState?.transfer?.id === t.id && confirmState.action === 'post'
                          ? <span className="w-3.5 h-3.5 border-2 border-purple-700/70 border-t-transparent rounded-full animate-spin inline-block" />
                          : <Truck className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    {canReceive && (
                      <button disabled={disableReceive(t.status) || isBusy} onClick={() => openConfirm(t, 'receive')} className="p-1.5 rounded-md hover:bg-emerald-50 text-muted-foreground hover:text-emerald-700 disabled:opacity-35">
                        {receive.isPending && confirmState?.transfer?.id === t.id && confirmState.action === 'receive'
                          ? <span className="w-3.5 h-3.5 border-2 border-emerald-700/70 border-t-transparent rounded-full animate-spin inline-block" />
                          : <PackageCheck className="w-3.5 h-3.5" />}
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
          <span>{t('transfersPage.showingOf', { count: rows.length, total: meta.total })}</span>
          <div className="flex gap-2">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40">{t('common.prev')}</button>
            <button disabled={page === meta.last_page} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-md border border-primary-border hover:bg-muted disabled:opacity-40">{t('common.next')}</button>
          </div>
        </div>
      )}

      <TransferActionConfirmDialog
        open={!!confirmState}
        title={confirmState ? t('transfersPage.confirmAction', { action: confirmState.action }) : t('transfersPage.confirm')}
        confirmLabel={confirmState ? (confirmState.action === 'approve' ? t('transfersPage.approve') : confirmState.action === 'post' ? t('transfersPage.postTransfer') : t('transfersPage.receiveTransfer')) : t('transfersPage.confirm')}
        loading={isBusy}
        transfer={confirmState?.transfer ?? null}
        itemsCount={confirmState?.itemsCount ?? 0}
        onCancel={() => { if (!isBusy) setConfirmState(null); }}
        onConfirm={submitAction}
      />
    </div>
  );
}
