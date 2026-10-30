import type { ReactNode } from 'react';
import type { TransferRecord } from './transferTypes';

interface Props {
  open: boolean;
  title: string;
  confirmLabel: string;
  loading?: boolean;
  transfer: Pick<TransferRecord, 'reference' | 'from_warehouse' | 'to_warehouse'> | null;
  itemsCount: number;
  onCancel: () => void;
  onConfirm: () => void;
  icon?: ReactNode;
}

export default function TransferActionConfirmDialog({
  open,
  title,
  confirmLabel,
  loading = false,
  transfer,
  itemsCount,
  onCancel,
  onConfirm,
  icon,
}: Props) {
  if (!open) return null;

  return (
    <div className="modal-overlay">
      <div className="modal-backdrop" onClick={onCancel} />
      <div className="modal-panel">
        <div className="modal-header">
          <h3 className="modal-title flex items-center gap-2">{icon}{title}</h3>
        </div>
        <div className="modal-body text-sm">
          <div><span className="text-muted-foreground">Reference:</span> <span className="font-mono ms-1">{transfer?.reference ?? '—'}</span></div>
          <div><span className="text-muted-foreground">From:</span> <span className="ms-1">{transfer?.from_warehouse ? `${transfer.from_warehouse.name} (${transfer.from_warehouse.code})` : '—'}</span></div>
          <div><span className="text-muted-foreground">To:</span> <span className="ms-1">{transfer?.to_warehouse ? `${transfer.to_warehouse.name} (${transfer.to_warehouse.code})` : '—'}</span></div>
          <div><span className="text-muted-foreground">Items:</span> <span className="ms-1 font-medium">{itemsCount}</span></div>
        </div>
        <div className="modal-footer">
          <button onClick={onCancel} disabled={loading} className="btn btn-ghost">Cancel</button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="btn btn-primary"
          >
            {loading && <span className="w-3.5 h-3.5 border-2 border-primary-foreground/70 border-t-transparent rounded-full animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
