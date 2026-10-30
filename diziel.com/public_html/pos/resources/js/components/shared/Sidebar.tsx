import { memo } from 'react';
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import { useVendorBrandingStore } from '@/stores/vendorBrandingStore';
import { useTranslation } from 'react-i18next';
import SidebarNav from './SidebarNav';
import BrandLogoMark from '@/components/shared/BrandLogoMark';

interface SidebarProps {
    mobile?: boolean;
    onClose?: () => void;
}

function SidebarInner({ mobile = false, onClose }: SidebarProps) {
    const sidebarCollapsed = useUIStore((s) => s.sidebarCollapsed);
    const toggleSidebar    = useUIStore((s) => s.toggleSidebar);
    const user     = useAuthStore((s) => s.user);
    const clearAuth = useAuthStore((s) => s.clearAuth);
    const vendorName = useVendorBrandingStore((s) => s.vendor_name);
    const logoUrl = useVendorBrandingStore((s) => s.logo_url);
    const { t } = useTranslation();
    const displayName = vendorName.trim() || t('common.brand');

    return (
        <aside
            className={cn(
                'flex flex-col h-full bg-sidebar shrink-0',
                'border-e border-sidebar-border',
                'shadow-[1px_0_0_0_color-mix(in_oklch,var(--foreground)_4%,transparent)]',
                'dark:shadow-[1px_0_0_0_oklch(1_0_0_/_4%)]',
                'transition-[width] duration-200 ease-in-out overflow-hidden',
                mobile ? 'w-72 max-w-[85vw]' : (sidebarCollapsed ? 'w-[56px]' : 'w-[220px]')
            )}
        >
            {/* Header */}
            <div
                className={cn(
                    'flex items-center h-14 px-3 border-b border-sidebar-border/40 shrink-0',
                    sidebarCollapsed ? 'justify-center' : 'justify-between'
                )}
            >
                {!sidebarCollapsed && (
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="shrink-0 rounded-lg bg-sidebar-accent/50 p-0.5">
                            <BrandLogoMark
                                logoUrl={logoUrl}
                                useStaticFallback
                                vendorName={displayName}
                                size="sm"
                                fallback="store"
                                imgClassName="rounded-md"
                            />
                        </div>
                        <span className="font-semibold text-sm text-sidebar-foreground truncate leading-tight">
                            {displayName}
                        </span>
                    </div>
                )}
                <button
                    onClick={toggleSidebar}
                    className="rounded-md p-1.5 text-sidebar-foreground hover:text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
                    aria-label={t('common.toggleSidebar')}
                >
                    {sidebarCollapsed ? (
                        <PanelLeftOpen className="w-4 h-4" />
                    ) : (
                        <PanelLeftClose className="w-4 h-4" />
                    )}
                </button>
                {mobile && onClose && (
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-md p-1.5 text-sidebar-foreground hover:text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
                        aria-label={t('admin.common.closeMenu')}
                    >
                        <X className="h-4 w-4" />
                    </button>
                )}
            </div>

            {/* Nav */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden py-3">
                <SidebarNav collapsed={sidebarCollapsed} onNavigate={mobile ? onClose : undefined} />
            </div>

            {/* Footer — user */}
            <div className={cn(
                'border-t border-sidebar-border/40 p-3 shrink-0',
                sidebarCollapsed ? 'flex justify-center' : 'flex items-center gap-2.5'
            )}>
                <div className="w-7 h-7 rounded-full bg-sidebar-primary flex items-center justify-center shrink-0 shadow-sm">
                    <span className="text-xs font-semibold text-sidebar-primary-foreground">
                        {user?.name?.[0]?.toUpperCase() ?? '?'}
                    </span>
                </div>
                {!sidebarCollapsed && (
                    <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-sidebar-foreground truncate leading-tight">
                            {user?.name}
                        </p>
                        <button
                            onClick={clearAuth}
                            className="text-[10px] text-sidebar-foreground/50 hover:text-sidebar-foreground/80 transition-colors mt-0.5"
                        >
                            {t('common.signOut')}
                        </button>
                    </div>
                )}
            </div>
        </aside>
    );
}

const Sidebar = memo(SidebarInner);
export default Sidebar;
