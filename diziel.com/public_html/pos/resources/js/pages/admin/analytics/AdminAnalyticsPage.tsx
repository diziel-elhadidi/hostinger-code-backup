import { useQuery } from '@tanstack/react-query';
import adminApi from '@/services/adminApi';
import {
    ResponsiveContainer,
    LineChart,
    Line,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
} from 'recharts';

interface SummaryResponse {
    data: {
        total_orders: number;
        total_revenue: number;
        active_stores: number;
        stores_opened_last_30d: number;
        top_vendors: { vendor_id: string; vendor_name: string; orders_count: number; revenue: number }[];
        daily_platform: { date: string; orders_count: number; revenue: number }[];
    };
    message: string;
}

export default function AdminAnalyticsPage() {
    const { data, isLoading, isError } = useQuery<SummaryResponse>({
        queryKey: ['admin-analytics-summary'],
        queryFn:  () => adminApi.get('/analytics/summary', { params: { chart_days: 14 } }).then((r) => r.data),
        staleTime: 60_000,
    });

    const d = data?.data;

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-lg font-semibold text-text">Platform analytics</h1>
                <p className="text-sm text-muted-foreground mt-1">
                    Aggregated from stored orders and daily vendor rollups. Firebase events complement this data.
                </p>
            </div>

            {isError && (
                <div className="rounded-xl border border-primary-border bg-bg px-4 py-3 text-sm text-muted-foreground">
                    Could not load analytics.
                </div>
            )}

            {isLoading && !d && (
                <p className="text-sm text-muted-foreground">Loading…</p>
            )}

            {d && (
                <>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <StatCard label="Total orders" value={d.total_orders.toLocaleString()} />
                        <StatCard label="Total revenue" value={`$${d.total_revenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} />
                        <StatCard label="Active stores" value={d.active_stores.toLocaleString()} />
                        <StatCard label="Opened app (30d)" value={d.stores_opened_last_30d.toLocaleString()} />
                    </div>

                    <div className="rounded-xl border border-primary-border bg-bg p-4">
                        <h2 className="text-sm font-semibold text-text mb-3">Daily orders & revenue (platform)</h2>
                        <div className="h-64 w-full min-w-0">
                            <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={d.daily_platform} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:stroke-primary-border opacity-60" />
                                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} />
                                    <YAxis yAxisId="left" tick={{ fontSize: 10, fill: '#64748b' }} width={32} />
                                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10, fill: '#64748b' }} width={44} />
                                    <Tooltip
                                        contentStyle={{
                                            background: 'var(--card, #fff)',
                                            border: '1px solid #e2e8f0',
                                            borderRadius: '8px',
                                            fontSize: '12px',
                                        }}
                                    />
                                    <Line yAxisId="left" type="monotone" dataKey="orders_count" name="Orders" stroke="#6366f1" strokeWidth={2} dot={false} />
                                    <Line yAxisId="right" type="monotone" dataKey="revenue" name="Revenue" stroke="#94a3b8" strokeWidth={2} dot={false} />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                        <div className="px-4 py-3 border-b border-primary-border/40">
                            <h2 className="text-sm font-semibold text-text">Top vendors by revenue</h2>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-primary-border/40 text-start text-[11px] uppercase tracking-widest text-muted-foreground">
                                        <th className="px-4 py-2 font-semibold">Vendor</th>
                                        <th className="px-4 py-2 font-semibold text-end">Orders</th>
                                        <th className="px-4 py-2 font-semibold text-end">Revenue</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {d.top_vendors.length === 0 ? (
                                        <tr>
                                            <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">No data yet.</td>
                                        </tr>
                                    ) : (
                                        d.top_vendors.map((v) => (
                                            <tr key={v.vendor_id} className="border-b border-primary-border/40 last:border-0">
                                                <td className="px-4 py-2.5 text-text">{v.vendor_name}</td>
                                                <td className="px-4 py-2.5 text-end tabular-nums text-muted-foreground">{v.orders_count}</td>
                                                <td className="px-4 py-2.5 text-end tabular-nums font-medium text-text">
                                                    ${v.revenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

function StatCard({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-xl border border-primary-border bg-bg px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-text">{value}</p>
        </div>
    );
}
