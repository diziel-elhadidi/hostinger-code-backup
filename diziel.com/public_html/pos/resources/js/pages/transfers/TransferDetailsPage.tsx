import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Truck, PackageCheck } from 'lucide-react';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import TransferStatusBadge from './components/TransferStatusBadge';
import type { TransferRecord } from './components/transferTypes';
import TransferActionConfirmDialog from './components/TransferActionConfirmDialog';
import { transferErrorMessage } from './components/transferUi';

export default function TransferDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const can = useAuthStore((s) => s.can);
  const canApprove = can('transfers.approve');
  const canPost = can('transfers.post');
  const canReceive = can('transfers.receive');
  const qc = useQueryClient();
  const [actionError, setActionError] = useState('');
  const [confirmAction, setConfirmAction] = useState<'approve' | 'post' | 'receive' | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['transfer-details', id],
    queryFn: () => api.get(`/transfers/${id}`).then((r) => r.data.data),
    enabled: !!id,
  });

  const transfer: TransferRecord | null = data ?? null;
  const itemsCount = transfer?.items?.length ?? 0;
  const isBusy = approve.isPending || post.isPending || receive.isPending;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['transfers'] });
    qc.invalidateQueries({ queryKey: ['transfer-details', id] });
    qc.refetchQueries({ queryKey: ['transfer-details', id] });
  };
  const approve = useMutation({
    mutationFn: () => api.post(`/transfers/${id}/approve`),
    onSuccess: () => { refresh(); setActionError(''); setConfirmAction(null); },
    onError: (e: any) => setActionError(transferErrorMessage(e, 'Failed to approve transfer.')),
  });
  const post = useMutation({
    mutationFn: () => api.post(`/transfers/${id}/post`),
    onSuccess: () => { refresh(); setActionError(''); setConfirmAction(null); },
    onError: (e: any) => setActionError(transferErrorMessage(e, 'Failed to post transfer.')),
  });
  const receive = useMutation({
    mutationFn: () => api.post(`/transfers/${id}/receive`),
    onSuccess: () => { refresh(); setActionError(''); setConfirmAction(null); },
    onError: (e: any) => setActionError(transferErrorMessage(e, 'Failed to receive transfer.')),
  });

  const statusStep = useMemo(() => {
    const s = transfer?.status;
    if (s === 'draft') return 1;
    if (s === 'approved') return 2;
    if (s === 'in_transit') return 3;
    if (s === 'received') return 4;
    return 0;
  }, [transfer?.status]);

  const submitAction = () => {
    if (confirmAction === 'approve') approve.mutate();
    if (confirmAction === 'post') post.mutate();
    if (confirmAction === 'receive') receive.mutate();
  };

  if (isLoading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  if (!transfer) {
    return (
      <div className="p-6">
        <div className="rounded-xl border border-primary-border bg-bg p-8 text-center">
          <p className="text-text font-medium">Transfer not found</p>
          <p className="text-sm text-muted-foreground mt-1">The transfer may have been deleted or is inaccessible.</p>
          <Link to="/transfers" className="inline-block mt-3 text-sm text-primary hover:underline">Back to transfers</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-text">{transfer.reference}</h1>
            <TransferStatusBadge status={transfer.status} />
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">Transfer details and workflow actions</p>
        </div>
        <div className="flex items-center gap-2">
          {canApprove && (
            <button disabled={transfer.status !== 'draft' || isBusy} onClick={() => setConfirmAction('approve')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm hover:bg-primary-hover disabled:opacity-45">
              {approve.isPending ? <span className="w-3.5 h-3.5 border-2 border-primary-foreground/40 border-t-primary-foreground rounded-full animate-spin" /> : <CheckSquare className="w-3.5 h-3.5" />} Approve
            </button>
          )}
          {canPost && (
            <button disabled={transfer.status !== 'approved' || isBusy} onClick={() => setConfirmAction('post')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm hover:bg-primary-hover disabled:opacity-45">
              {post.isPending ? <span className="w-3.5 h-3.5 border-2 border-primary-foreground/40 border-t-primary-foreground rounded-full animate-spin" /> : <Truck className="w-3.5 h-3.5" />} Post
            </button>
          )}
          {canReceive && (
            <button disabled={transfer.status !== 'in_transit' || isBusy} onClick={() => setConfirmAction('receive')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm hover:bg-primary-hover disabled:opacity-45">
              {receive.isPending ? <span className="w-3.5 h-3.5 border-2 border-primary-foreground/40 border-t-primary-foreground rounded-full animate-spin" /> : <PackageCheck className="w-3.5 h-3.5" />} Receive
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-primary-border bg-bg p-4">
        <p className="text-xs font-medium text-muted-foreground mb-2">Lifecycle</p>
        <div className="grid grid-cols-4 gap-2 text-xs">
          {['Created', 'Approved', 'Posted', 'Received'].map((label, idx) => {
            const active = statusStep >= idx + 1;
            return (
              <div key={label} className={`rounded-md px-2 py-1.5 text-center ${active ? 'bg-primary-bg text-primary font-medium' : 'bg-muted text-muted-foreground'}`}>
                {label}
              </div>
            );
          })}
        </div>
      </div>

      {actionError && <div className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{actionError}</div>}

      <div className="rounded-xl border border-primary-border bg-bg p-5">
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><span className="text-muted-foreground">From Branch:</span> <span className="ms-1 font-medium">{transfer.from_branch?.name ?? '—'}</span></div>
          <div><span className="text-muted-foreground">To Branch:</span> <span className="ms-1 font-medium">{transfer.to_branch?.name ?? '—'}</span></div>
          <div><span className="text-muted-foreground">From Warehouse:</span> <span className="ms-1 font-medium">{transfer.from_warehouse ? `${transfer.from_warehouse.name} (${transfer.from_warehouse.code})` : '—'}</span></div>
          <div><span className="text-muted-foreground">To Warehouse:</span> <span className="ms-1 font-medium">{transfer.to_warehouse ? `${transfer.to_warehouse.name} (${transfer.to_warehouse.code})` : '—'}</span></div>
          <div><span className="text-muted-foreground">Created by:</span> <span className="ms-1 font-medium">{transfer.created_by?.name ?? '—'}</span></div>
          <div><span className="text-muted-foreground">Created at:</span> <span className="ms-1 font-medium">{transfer.created_at}</span></div>
          {transfer.notes && <div className="col-span-2"><span className="text-muted-foreground">Notes:</span> <span className="ms-1">{transfer.notes}</span></div>}
        </div>
      </div>

      <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-primary-border/40 bg-muted">
              <th className="text-start px-3 py-2 font-medium text-muted-foreground">Product</th>
              <th className="text-end px-3 py-2 font-medium text-muted-foreground">Qty</th>
              <th className="text-end px-3 py-2 font-medium text-muted-foreground">Unit Cost</th>
            </tr>
          </thead>
          <tbody>
            {(transfer.items ?? []).length === 0 ? (
              <tr><td colSpan={3} className="text-center py-10 text-muted-foreground">No items in this transfer.</td></tr>
            ) : (transfer.items ?? []).map((i) => (
              <tr key={i.id} className="border-b border-primary-border/40">
                <td className="px-3 py-2">{i.product?.name} <span className="text-muted-foreground text-xs">({i.product?.sku})</span></td>
                <td className="px-3 py-2 text-end">{Number(i.qty).toFixed(2)} {i.product?.unit}</td>
                <td className="px-3 py-2 text-end font-mono">{Number(i.unit_cost).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div><Link to="/transfers" className="text-sm text-primary hover:underline">Back to transfers</Link></div>

      <TransferActionConfirmDialog
        open={!!confirmAction}
        title={confirmAction ? `Confirm ${confirmAction}` : 'Confirm action'}
        confirmLabel={confirmAction ? (confirmAction === 'approve' ? 'Approve' : confirmAction === 'post' ? 'Post Transfer' : 'Receive Transfer') : 'Confirm'}
        loading={isBusy}
        transfer={transfer}
        itemsCount={itemsCount}
        onCancel={() => { if (!isBusy) setConfirmAction(null); }}
        onConfirm={submitAction}
      />
    </div>
  );
}
