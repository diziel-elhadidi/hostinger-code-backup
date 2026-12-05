import type { TransferStatus } from './transferTypes';
import { useTranslation } from 'react-i18next';

const STATUS_STYLE: Record<TransferStatus, string> = {
  draft: 'bg-muted text-text border border-primary-border',
  approved: 'bg-primary-bg text-primary border border-primary-border',
  in_transit: 'bg-muted text-primary border border-primary-border',
  received: 'bg-primary-bg text-primary border border-primary-border',
  cancelled: 'bg-muted text-destructive border border-destructive',
};

const STATUS_LABEL: Record<TransferStatus, string> = {
  draft: 'Draft',
  approved: 'Approved',
  in_transit: 'In Transit',
  received: 'Received',
  cancelled: 'Cancelled',
};

export default function TransferStatusBadge({ status }: { status: TransferStatus }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLE[status]}`}>
      {t(`transfersPage.status.${status}`, STATUS_LABEL[status])}
    </span>
  );
}
