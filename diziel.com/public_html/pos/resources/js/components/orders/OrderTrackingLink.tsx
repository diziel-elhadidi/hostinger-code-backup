import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { getPublicAppUrl } from '@/lib/publicPath';
import { useVendorBrandingStore } from '@/stores/vendorBrandingStore';
import TrackingLinkCard from './TrackingLinkCard';

interface Props {
    reference: string;
    trackingToken: string | null | undefined;
}

/**
 * Per-order tracking link section shown inside the order details panel.
 * Builds the public `/track/{vendorSlug}/{token}` URL and delegates to
 * <TrackingLinkCard /> for the UI.
 */
export default function OrderTrackingLink({ reference, trackingToken }: Props) {
    const { t } = useTranslation();
    const vendorSlug = useVendorBrandingStore((s) => s.vendor_slug);
    const vendorName = useVendorBrandingStore((s) => s.vendor_name);

    const url = useMemo(() => {
        if (!trackingToken || !vendorSlug) return null;
        return getPublicAppUrl(`/track/${vendorSlug}/${trackingToken}`);
    }, [trackingToken, vendorSlug]);

    if (!url) {
        return (
            <div className="rounded-lg border border-dashed border-primary-border bg-muted/30 px-3 py-3 text-xs text-muted-foreground">
                {t('orders.trackingUnavailable')}
            </div>
        );
    }

    return (
        <TrackingLinkCard
            url={url}
            hint={t('orders.trackingQrHint')}
            qrFilename={`tracking-${reference}`}
            shareTitle={vendorName ? `${vendorName} — ${reference}` : reference}
            shareText={t('orders.trackingShareText', { reference })}
        />
    );
}
