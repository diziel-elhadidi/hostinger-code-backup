interface Props {
  open: boolean;
  loading?: boolean;
  reference?: string;
  warehouseName?: string;
  itemsCount: number;
  totalGainQty: number;
  totalLossQty: number;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function StockCountPostConfirmDialog({
  open,
  loading = false,
  reference,
  warehouseName,
  itemsCount,
  totalGainQty,
  totalLossQty,
  onCancel,
  onConfirm,
}: Props) {
  if (!open) return null;

  return (
    <div className="modal-overlay">
      <div className="modal-backdrop" onClick={onCancel} />
      <div className="modal-panel">
        <div className="modal-header">
          <h3 className="modal-title">Confirm variance posting</h3>
        </div>
        <div className="modal-body text-sm">
          <div><span className="text-muted-foreground">Reference:</span> <span className="font-mono ms-1">{reference ?? '—'}</span></div>
          <div><span className="text-muted-foreground">Warehouse:</span> <span className="ms-1">{warehouseName ?? '—'}</span></div>
          <div><span className="text-muted-foreground">Items:</span> <span className="ms-1 font-medium">{itemsCount}</span></div>
          <div><span className="text-muted-foreground">Total gain qty:</span> <span className="ms-1 font-medium text-emerald-700">{totalGainQty.toFixed(2)}</span></div>
          <div><span className="text-muted-foreground">Total loss qty:</span> <span className="ms-1 font-medium text-rose-700">{totalLossQty.toFixed(2)}</span></div>
        </div>
        <div className="modal-footer">
          <button onClick={onCancel} disabled={loading} className="btn btn-ghost">Cancel</button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="btn btn-primary"
          >
            {loading && <span className="w-3.5 h-3.5 border-2 border-primary-foreground/70 border-t-transparent rounded-full animate-spin" />}
            Post Variance
          </button>
        </div>
      </div>
    </div>
  );
}
