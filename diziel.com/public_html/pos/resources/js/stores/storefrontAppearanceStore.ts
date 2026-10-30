import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type StorefrontAppearanceMode = 'light' | 'dark';

/** Separate from `dashboard-theme` — only affects public store pages. */
export const STOREFRONT_APPEARANCE_STORAGE_KEY = 'storefront-appearance';

interface StorefrontAppearanceState {
    mode: StorefrontAppearanceMode;
    /** Once true, we no longer follow vendor default from API when it changes. */
    hasUserChosen: boolean;
    setModeFromUser: (mode: StorefrontAppearanceMode) => void;
    applyVendorDefaultIfUnset: (vendorThemeMode: string | undefined) => void;
}

export const useStorefrontAppearanceStore = create<StorefrontAppearanceState>()(
    persist(
        (set, get) => ({
            mode: 'light',
            hasUserChosen: false,
            setModeFromUser: (mode) => set({ mode, hasUserChosen: true }),
            applyVendorDefaultIfUnset: (vendorThemeMode) => {
                if (get().hasUserChosen) {
                    return;
                }
                const mode = vendorThemeMode === 'dark' ? 'dark' : 'light';
                set({ mode });
            },
        }),
        {
            name: STOREFRONT_APPEARANCE_STORAGE_KEY,
            partialize: (s) => ({ mode: s.mode, hasUserChosen: s.hasUserChosen }),
        }
    )
);
