import { create } from 'zustand';

export type DefaultOrderFulfillmentStatus = 'preparing' | 'ready' | 'completed' | 'cancelled';

export interface VendorBrandingDto {
    vendor_name: string;
    vendor_slug: string | null;
    logo_url: string | null;
    primary_color: string;
    secondary_color: string;
    theme_mode: 'light' | 'dark';
    domain: string | null;
    default_order_status: DefaultOrderFulfillmentStatus;
}

interface VendorBrandingState extends VendorBrandingDto {
    loaded: boolean;
    setFromApi: (data: VendorBrandingDto) => void;
    clear: () => void;
}

const empty: VendorBrandingDto = {
    vendor_name: '',
    vendor_slug: null,
    logo_url: null,
    primary_color: '#0f172a',
    secondary_color: '#64748b',
    theme_mode: 'light',
    domain: null,
    default_order_status: 'preparing',
};

export const useVendorBrandingStore = create<VendorBrandingState>((set) => ({
    ...empty,
    loaded: false,
    setFromApi: (data) =>
        set({
            ...data,
            theme_mode: data.theme_mode === 'dark' ? 'dark' : 'light',
            default_order_status: data.default_order_status ?? 'preparing',
            loaded: true,
        }),
    clear: () => set({ ...empty, loaded: false }),
}));
