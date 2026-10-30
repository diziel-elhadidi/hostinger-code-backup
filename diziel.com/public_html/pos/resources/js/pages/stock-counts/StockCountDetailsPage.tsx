import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import StockCountPostConfirmDialog from './components/StockCountPostConfirmDialog';

interface StockCountDetails {
  id: string;
  reference: string;
  status: 'draft' | 'posted' | 'cancelled';
  notes?: string | null;
  branch?: { id: string; name: string } | null;
  warehouse?: { id: string; name: string; code: string } | null;
  created_at?: string | null;
  last_movement_at?: string | null;
  items?: Array<{
    id: string;
    system_qty: number;
    counted_qty: number;
    variance_qty: number;
    unit_cost?: number | null;
    product?: { id: string; name: string; sku: string; unit: string } | null;
  }>;
}

export default function StockCountDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const canAny = useAuthStore((s) => s.canAny);
  const canPost = canAny(['stock-counts.post', 'inventory.count']);
  const qc = useQueryClient();
  const [actionError, setActionError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['stock-count-details', id],
    queryFn: () => api.get(`/stock-counts/${id}`).then((r) => r.data.data),
    enabled: !!id,
  });

  const post = useMutation({
    mutationFn: () => api.post(`/stock-counts/${id}/post`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['stock-counts'] });
      qc.invalidateQueries({ queryKey: ['stock-count-details', id] });
      setActionError('');
      setConfirmOpen(false);
    },
    onError: (e: any) => {
      const code = e?.response?.data?.code;
      const message = e?.response?.data?.message;
      const validation = e?.response?.data?.errors;
      if (code === 'stock_count_post_invalid_state') {
        setActionError('Stock count already posted or invalid state.');
        return;
      }
      if (validation?.items?.[0]) {
        setActionError(validation.items[0]);
        return;
      }
      if (validation?.status?.[0]) {
        setActionError(validation.status[0]);
        return;
      }
      setActionError(message || 'Failed to post stock count.');
    },
  });

  const record: StockCountDetails | null = data ?? null;
  const totals = useMemo(() => {
    const items = record?.items ?? [];
    return items.reduce((acc, item) => {
      const variance = Number(item.variance_qty ?? 0);
      if (variance > 0) acc.gain += variance;
      if (variance < 0) acc.loss += Math.abs(variance);
      const unitCost = Number(item.unit_cost ?? 0);
      acc.value += variance * unitCost;
      return acc;
    }, { gain: 0, loss: 0, value: 0 });
  }, [record?.items]);
  const stockChanged = useMemo(() => {
    if (!record?.created_at || !record?.last_movement_at) return false;
    return new Date(record.last_movement_at).getTime() > new Date(record.created_at).getTime();
  }, [record?.created_at, record?.last_movement_at]);

  if (isLoading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  if (!record) return <div className="p-6 text-muted-foreground">Stock count not found.</div>;

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold text-text">{record.reference}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Stock count details and variance</p>
        </div>
        {canPost && (
          <button disabled={record.status !== 'draft' || post.isPending} onClick={() => setConfirmOpen(true)} className="btn btn-primary">
            {post.isPending && <span className="w-3.5 h-3.5 border-2 border-white/70 border-t-transparent rounded-full animate-spin" />}
            {post.isPending ? 'Posting…' : 'Post Variance'}
          </button>
        )}
      </div>

      {stockChanged && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Stock has changed since this count was created.
        </div>
      )}
      {actionError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {actionError}
        </div>
      )}

      <div className="rounded-xl border border-primary-border bg-bg p-5">
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><span className="text-muted-foreground">Branch:</span> <span className="ms-1 font-medium">{record.branch?.name ?? '—'}</span></div>
          <div><span className="text-muted-foreground">Warehouse:</span> <span className="ms-1 font-medium">{record.warehouse ? `${record.warehouse.name} (${record.warehouse.code})` : '—'}</span></div>
          <div><span className="text-muted-foreground">Status:</span> <span className="ms-1 font-medium">{record.status}</span></div>
          <div><span className="text-muted-foreground">Items:</span> <span className="ms-1 font-medium">{record.items?.length ?? 0}</span></div>
          {record.notes && <div className="col-span-2"><span className="text-muted-foreground">Notes:</span> <span className="ms-1">{record.notes}</span></div>}
        </div>
      </div>

      <div className="rounded-xl border border-primary-border bg-bg p-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div className="rounded-lg border border-primary-border bg-muted px-3 py-2">
            <p className="text-xs text-muted-foreground">Total Gain Qty</p>
            <p className="font-mono font-semibold text-emerald-700">{totals.gain.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border border-primary-border bg-muted px-3 py-2">
            <p className="text-xs text-muted-foreground">Total Loss Qty</p>
            <p className="font-mono font-semibold text-rose-700">{totals.loss.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border border-primary-border bg-muted px-3 py-2">
            <p className="text-xs text-muted-foreground">Total Variance Value</p>
            <p className={`font-mono font-semibold ${totals.value >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {totals.value >= 0 ? '+' : ''}{totals.value.toFixed(2)}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-primary-border/40 bg-muted">
              <th className="text-start px-3 py-2 font-medium text-muted-foreground">Product</th>
              <th className="text-end px-3 py-2 font-medium text-muted-foreground">System Qty</th>
              <th className="text-end px-3 py-2 font-medium text-muted-foreground">Counted Qty</th>
              <th className="text-end px-3 py-2 font-medium text-muted-foreground">Variance</th>
            </tr>
          </thead>
          <tbody>
            {(record.items ?? []).length === 0 ? (
              <tr><td colSpan={4} className="text-center py-10 text-muted-foreground">No items in this stock count.</td></tr>
            ) : (record.items ?? []).map((i) => (
              <tr key={i.id} className="border-b border-primary-border/40">
                <td className="px-3 py-2">{i.product?.name ?? '—'} <span className="text-xs text-muted-foreground">({i.product?.sku ?? ''})</span></td>
                <td className="px-3 py-2 text-end font-mono">{Number(i.system_qty).toFixed(2)}</td>
                <td className="px-3 py-2 text-end font-mono">{Number(i.counted_qty).toFixed(2)}</td>
                <td className={`px-3 py-2 text-end font-mono ${i.variance_qty > 0 ? 'text-emerald-700' : i.variance_qty < 0 ? 'text-rose-700' : ''}`}>
                  {Number(i.variance_qty) > 0 ? '+' : ''}{Number(i.variance_qty).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div><Link to="/stock-counts" className="text-sm text-primary hover:underline">Back to stock counts</Link></div>

      <StockCountPostConfirmDialog
        open={confirmOpen}
        loading={post.isPending}
        reference={record.reference}
        warehouseName={record.warehouse ? `${record.warehouse.name} (${record.warehouse.code})` : '—'}
        itemsCount={record.items?.length ?? 0}
        totalGainQty={totals.gain}
        totalLossQty={totals.loss}
        onCancel={() => { if (!post.isPending) setConfirmOpen(false); }}
        onConfirm={() => post.mutate()}
      />
    </div>
  );
}
