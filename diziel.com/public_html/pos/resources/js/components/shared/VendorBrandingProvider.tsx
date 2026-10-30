import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { useVendorBrandingStore, type VendorBrandingDto } from '@/stores/vendorBrandingStore';
import { applyVendorPalette, clearVendorInlineTheme } from '@/lib/vendorThemeCss';
import { setFavicon, resetFavicon } from '@/lib/favicon';
import { queryClient } from '@/lib/queryClient';
import api from '@/services/api';

export default function VendorBrandingProvider({ children }: { children: React.ReactNode }) {
    const token = useAuthStore((s) => s.token);

    const { data } = useQuery({
        queryKey: ['vendor-branding'],
        queryFn: async (): Promise<VendorBrandingDto> => {
            const res = await api.get<{ data: VendorBrandingDto }>('/vendor/branding');
            return res.data.data;
        },
        enabled: Boolean(token),
        staleTime: 2 * 60 * 1000,
    });

    useEffect(() => {
        if (!data) return;
        useVendorBrandingStore.getState().setFromApi(data);
        applyVendorPalette(document.documentElement, data.primary_color, data.secondary_color);
        setFavicon(data.logo_url);
    }, [data]);

    useEffect(() => {
        if (token) return;
        useVendorBrandingStore.getState().clear();
        clearVendorInlineTheme(document.documentElement);
        resetFavicon();
        queryClient.removeQueries({ queryKey: ['vendor-branding'] });
    }, [token]);

    return <>{children}</>;
}

/** Call after successful POST/PUT /vendor/branding from settings modal. */
export function invalidateVendorBranding(): void {
    queryClient.invalidateQueries({ queryKey: ['vendor-branding'] });
}
