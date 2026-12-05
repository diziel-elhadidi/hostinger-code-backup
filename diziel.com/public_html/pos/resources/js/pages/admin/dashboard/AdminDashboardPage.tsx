import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, ShoppingBag, TrendingUp, Users, ArrowRight } from 'lucide-react';
import adminApi from '@/services/adminApi';
import { ADMIN_NAV_ROUTES, adminVendorEditPath } from '@/config/adminNavigation';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface AnalyticsSummary {
    total_orders: number;
    total_revenue: number;
    active_stores: number;
    stores_opened_last_30d: number;
    top_vendors: { vendor_id: string; vendor_name: string; orders_count: number; revenue: number }[];
}

interface VendorSummary {
    total: number;
    account_active?: number;
    account_suspended?: number;
    trial: number;
    past_due: number;
}

function StatCard({ label, value, icon: Icon, color }: { label: string; value: string | number; icon: React.ElementType; color?: string }) {
    return (
        <div className="rounded-xl border border-primary-border bg-bg px-4 py-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-2">
                <Icon size={15} />
                <span className="text-xs font-medium">{label}</span>
            </div>
            <p className={cn('text-2xl font-semibold tabular-nums', color ?? 'text-text')}>{value}</p>
        </div>
    );
}

export default function AdminDashboardPage() {
    const { t } = useTranslation();

    const { data: analytics, isLoading: analyticsLoading } = useQuery({
        queryKey: ['admin-analytics-summary'],
        queryFn: () => adminApi.get('/analytics/summary', { params: { chart_days: 14 } }).then((r) => r.data.data as AnalyticsSummary),
        staleTime: 60_000,
    });

    const { data: vendorData, isLoading: vendorsLoading } = useQuery({
        queryKey: ['admin-vendors-dashboard'],
        queryFn: () =>
            adminApi.get('/vendors', { params: { account_status: 'all', per_page: 5 } }).then(
                (r) => ({
                    summary: r.data.summary as VendorSummary,
                    recent: r.data.data as { id: string; name: string; slug: string; status: string; plan: { name: string } | null }[],
                })
            ),
        staleTime: 60_000,
    });

    const loading = analyticsLoading || vendorsLoading;
    const summary = vendorData?.summary;

    const cards = [
        { label: t('admin.dashboard.totalVendors'), value: summary?.total ?? 0, icon: Building2, color: 'text-text' },
        { label: t('admin.dashboard.activeAccounts'), value: summary?.account_active ?? 0, icon: Users, color: 'text-primary' },
        { label: t('admin.dashboard.totalOrders'), value: analytics?.total_orders?.toLocaleString() ?? '—', icon: ShoppingBag, color: 'text-text' },
        { label: t('admin.dashboard.totalRevenue'), value: analytics ? `$${analytics.total_revenue.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : '—', icon: TrendingUp, color: 'text-primary' },
    ];

    return (
        <section className="space-y-8">
            <div>
                <h1 className="text-2xl font-semibold tracking-tight">{t('admin.dashboard.title')}</h1>
                <p className="text-sm text-muted-foreground mt-0.5">{t('admin.dashboard.subtitle')}</p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {cards.map((c) => (
                    <StatCard key={c.label} {...c} />
                ))}
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-primary-border/40">
                        <h2 className="text-sm font-semibold">{t('admin.dashboard.recentVendors')}</h2>
                        <Link to={ADMIN_NAV_ROUTES.vendors} className="text-xs text-primary inline-flex items-center gap-1 hover:underline">
                            {t('admin.dashboard.viewAll')} <ArrowRight size={12} />
                        </Link>
                    </div>
                    <div className="divide-y divide-primary-border/40">
                        {loading && <p className="px-4 py-6 text-sm text-muted-foreground">{t('common.loading')}</p>}
                        {!loading && (vendorData?.recent ?? []).length === 0 && (
                            <p className="px-4 py-6 text-sm text-muted-foreground">{t('admin.vendors.noVendors')}</p>
                        )}
                        {(vendorData?.recent ?? []).map((v) => (
                            <Link key={v.id} to={adminVendorEditPath(v.id)} className="flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors">
                                <div>
                                    <p className="text-sm font-medium">{v.name}</p>
                                    <p className="text-xs text-muted-foreground font-mono">{v.slug}</p>
                                </div>
                                <span className="text-xs text-muted-foreground">{v.plan?.name ?? t('admin.vendors.noPlan')}</span>
                            </Link>
                        ))}
                    </div>
                </div>

                <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-primary-border/40">
                        <h2 className="text-sm font-semibold">{t('admin.dashboard.topVendors')}</h2>
                        <Link to={ADMIN_NAV_ROUTES.analytics} className="text-xs text-primary inline-flex items-center gap-1 hover:underline">
                            {t('admin.dashboard.viewAnalytics')} <ArrowRight size={12} />
                        </Link>
                    </div>
                    <div className="divide-y divide-primary-border/40">
                        {loading && <p className="px-4 py-6 text-sm text-muted-foreground">{t('common.loading')}</p>}
                        {!loading && (analytics?.top_vendors ?? []).length === 0 && (
                            <p className="px-4 py-6 text-sm text-muted-foreground">{t('admin.dashboard.noData')}</p>
                        )}
                        {(analytics?.top_vendors ?? []).slice(0, 5).map((v) => (
                            <Link key={v.vendor_id} to={adminVendorEditPath(v.vendor_id)} className="flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors">
                                <p className="text-sm font-medium">{v.vendor_name}</p>
                                <div className="text-end">
                                    <p className="text-sm font-medium tabular-nums">${v.revenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
                                    <p className="text-xs text-muted-foreground">{v.orders_count} {t('admin.dashboard.orders')}</p>
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}
