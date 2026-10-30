import { useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { X, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import BrandLogoMark from '@/components/shared/BrandLogoMark';
import {
    ADMIN_NAV_SECTIONS,
    filterAdminNavSections,
    type AdminNavItem,
} from '@/config/adminNavigation';
import { useTranslation } from 'react-i18next';

interface AdminSidebarProps {
    mobile?: boolean;
    onClose?: () => void;
}

function NavRows({
    items,
    onNavigate,
}: {
    items: AdminNavItem[];
    onNavigate?: () => void;
}) {
    const { t } = useTranslation();
    return (
        <>
            {items.map(({ to, labelKey, icon: Icon }) => (
                <NavLink
                    key={to}
                    to={to}
                    end={false}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                        cn(
                            'flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors',
                            isActive
                                ? 'bg-primary text-primary-foreground ring-1 ring-primary-border shadow-sm'
                                : 'text-sidebar-foreground hover:bg-muted hover:text-sidebar-foreground'
                        )
                    }
                >
                    <Icon size={15} className="shrink-0 opacity-90" />
                    <span className="truncate">{t(labelKey)}</span>
                </NavLink>
            ))}
        </>
    );
}

export default function AdminSidebar({ mobile, onClose }: AdminSidebarProps) {
    const { t } = useTranslation();
    const [filter, setFilter] = useState('');

    const visibleSections = useMemo(
        () => filterAdminNavSections(ADMIN_NAV_SECTIONS, filter),
        [filter]
    );

    return (
        <aside
            className={cn(
                'flex flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border shrink-0',
                mobile ? 'w-72 max-w-[85vw] h-full' : 'w-60 h-screen'
            )}
        >
            <div className="flex items-center justify-between h-14 px-4 border-b border-sidebar-border shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-md border border-sidebar-border bg-sidebar-accent/30 p-0.5 shrink-0">
                        <BrandLogoMark
                            useStaticFallback
                            vendorName={t('admin.common.panelTitle')}
                            size="sm"
                            fallback="shield"
                            imgClassName="h-full w-full max-w-none rounded-sm"
                        />
                    </div>
                    <span className="text-sm font-semibold text-sidebar-foreground truncate">
                        {t('admin.common.panelTitle')}
                    </span>
                </div>
                {mobile && onClose && (
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-muted-foreground hover:text-sidebar-foreground transition-colors shrink-0"
                        aria-label={t('admin.common.closeMenu')}
                    >
                        <X size={16} />
                    </button>
                )}
            </div>

            <div className="px-2 pt-3 pb-2 shrink-0">
                <label className="relative block">
                    <Search
                        className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                        size={14}
                        aria-hidden
                    />
                    <input
                        type="search"
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                        placeholder={t('admin.common.filterMenu')}
                        className={cn(
                            'w-full rounded-md border border-sidebar-border bg-bg py-1.5 pl-8 pr-2',
                            'text-xs text-text placeholder:text-muted-foreground',
                            'outline-none ring-offset-bg focus:border-primary-border focus:ring-2 focus:ring-primary'
                        )}
                    />
                </label>
            </div>

            <nav className="flex-1 overflow-y-auto overflow-x-hidden py-1 px-2 pb-4">
                {visibleSections.length === 0 ? (
                    <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                        {t('admin.common.noMenuMatches')}
                    </p>
                ) : (
                    visibleSections.map((section, index) => (
                        <div key={section.id} className={cn(index > 0 && 'mt-5')}>
                            <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                {t(section.titleKey)}
                            </p>
                            <div className="flex flex-col gap-0.5">
                                <NavRows items={section.items} onNavigate={onClose} />
                            </div>
                        </div>
                    ))
                )}
            </nav>
        </aside>
    );
}
