import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { getPublicAppUrl } from '@/lib/publicPath';
import { useVendorBrandingStore } from '@/stores/vendorBrandingStore';
import TrackingLinkCard from './TrackingLinkCard';

/**
 * Vendor-wide tracking-link section shown above the orders table.
 * Points at the public lookup page where customers enter their order number.
 */
export default function StoreTrackingLink() {
    const { t } = useTranslation();
    const vendorSlug = useVendorBrandingStore((s) => s.vendor_slug);
    const vendorName = useVendorBrandingStore((s) => s.vendor_name);

    const url = useMemo(() => {
        if (!vendorSlug) return null;
        return getPublicAppUrl(`/track/${vendorSlug}`);
    }, [vendorSlug]);

    if (!url) return null;

    return (
        <TrackingLinkCard
            url={url}
            title={t('orders.storeTrackingTitle')}
            hint={t('orders.storeTrackingHint')}
            qrFilename={`store-tracking-${vendorSlug}`}
            shareTitle={vendorName ? `${vendorName} — ${t('orders.storeTrackingTitle')}` : t('orders.storeTrackingTitle')}
            shareText={t('orders.storeTrackingShareText')}
        />
    );
}
