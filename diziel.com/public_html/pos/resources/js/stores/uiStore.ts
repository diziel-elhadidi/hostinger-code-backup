import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UIState {
    sidebarCollapsed: boolean;
    mobileSidebarOpen: boolean;
    toggleSidebar: () => void;
    setSidebarCollapsed: (v: boolean) => void;
    openMobileSidebar: () => void;
    closeMobileSidebar: () => void;
}

export const useUIStore = create<UIState>()(
    persist(
        (set) => ({
            sidebarCollapsed: false,
            mobileSidebarOpen: false,
            toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
            setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),
            openMobileSidebar: () => set({ mobileSidebarOpen: true }),
            closeMobileSidebar: () => set({ mobileSidebarOpen: false }),
        }),
        { name: 'ui' }
    )
);
