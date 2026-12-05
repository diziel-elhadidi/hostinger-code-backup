import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, ShieldBan, ShieldCheck, LogOut } from 'lucide-react';
import api from '@/services/api';
import { setDeviceToken } from '@/services/api';
import { useTranslation } from 'react-i18next';

interface UserDeviceRow {
    id: string;
    device_name: string | null;
    ip_address: string | null;
    city?: string | null;
    country?: string | null;
    user_agent: string | null;
    last_login_at: string | null;
    is_blocked: boolean;
    is_expired?: boolean;
    is_current_device?: boolean;
    user?: {
        name?: string | null;
        email?: string | null;
    };
}

export default function DevicesSettingsPage() {
    const { t } = useTranslation();
    const queryClient = useQueryClient();

    const { data, isLoading, isFetching } = useQuery<{ data: UserDeviceRow[] }>({
        queryKey: ['settings-user-devices'],
        queryFn: () => api.get('/settings/devices').then((r) => r.data),
    });

    const blockMutation = useMutation({
        mutationFn: (id: string) => api.post(`/settings/devices/${id}/block`),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings-user-devices'] }),
    });
    const unblockMutation = useMutation({
        mutationFn: (id: string) => api.post(`/settings/devices/${id}/unblock`),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings-user-devices'] }),
    });
    const logoutAllMutation = useMutation({
        mutationFn: () => api.post('/settings/devices/logout-all'),
        onSuccess: (response) => {
            const nextToken = response?.data?.data?.device_token;
            if (typeof nextToken === 'string' && nextToken.trim() !== '') {
                setDeviceToken(nextToken);
            }
            queryClient.invalidateQueries({ queryKey: ['settings-user-devices'] });
        },
    });
    const logoutDeviceMutation = useMutation({
        mutationFn: (id: string) => api.post(`/settings/devices/${id}/logout`),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings-user-devices'] }),
    });

    const rows = data?.data ?? [];

    return (
        <div className="p-6 space-y-6">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <h1 className="text-lg font-semibold">{t('deviceSettings.title')}</h1>
                    <p className="text-sm text-muted-foreground">{t('deviceSettings.subtitle')}</p>
                </div>
                <button
                    type="button"
                    onClick={() => logoutAllMutation.mutate()}
                    disabled={logoutAllMutation.isPending}
                    className="btn btn-ghost"
                >
                    {logoutAllMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <LogOut size={14} />}
                    {t('deviceSettings.logoutAll')}
                </button>
            </div>

            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                {(isLoading || isFetching) ? (
                    <div className="h-40 flex items-center justify-center text-muted-foreground">
                        <Loader2 className="animate-spin me-2" size={16} />
                        {t('deviceSettings.loading')}
                    </div>
                ) : rows.length === 0 ? (
                    <div className="empty-state py-12">
                        <ShieldCheck className="empty-state-icon" />
                        <p className="empty-state-title">{t('deviceSettings.noDevices')}</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-primary-border/40 bg-muted">
                                    <th className="px-4 text-start">{t('deviceSettings.colDevice')}</th>
                                    <th className="px-3 text-start">{t('deviceSettings.colUser')}</th>
                                    <th className="px-3 text-start">{t('deviceSettings.colLocation')}</th>
                                    <th className="px-3 text-start">{t('deviceSettings.colIp')}</th>
                                    <th className="px-3 text-start">{t('deviceSettings.colLastLogin')}</th>
                                    <th className="px-3 text-start">{t('deviceSettings.colStatus')}</th>
                                    <th className="px-4 text-end">{t('deviceSettings.colActions')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-primary-border/50">
                                {rows.map((row) => (
                                    <tr key={row.id} className={row.is_current_device ? 'bg-primary-bg hover:bg-primary-bg' : 'hover:bg-primary-bg'}>
                                        <td className="px-4 py-2.5">
                                            <div className="flex items-center gap-2">
                                                <p className="font-medium">{row.device_name || t('deviceSettings.unknownDevice')}</p>
                                                {row.is_current_device && (
                                                    <span className="inline-flex items-center rounded-full border border-primary-border bg-primary-bg px-2 py-0.5 text-[11px] font-medium text-primary">
                                                        {t('deviceSettings.thisDevice')}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-muted-foreground truncate max-w-[280px]">{row.user_agent || '—'}</p>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <p className="font-medium">{row.user?.name || row.user?.email || '—'}</p>
                                            {row.user?.name && row.user?.email && (
                                                <p className="text-xs text-muted-foreground truncate max-w-[220px]">{row.user.email}</p>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-muted-foreground">
                                            {row.city || row.country ? [row.city, row.country].filter(Boolean).join(', ') : t('deviceSettings.unknownLocation')}
                                        </td>
                                        <td className="px-3 py-2.5">{row.ip_address || '—'}</td>
                                        <td className="px-3 py-2.5 text-muted-foreground">
                                            {row.last_login_at ? new Date(row.last_login_at).toLocaleString() : '—'}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            {row.is_blocked ? (
                                                <span className="inline-flex items-center gap-1 text-destructive">
                                                    <ShieldBan size={14} />
                                                    {t('deviceSettings.blocked')}
                                                </span>
                                            ) : row.is_expired ? (
                                                <span className="inline-flex items-center gap-1 text-primary">
                                                    {t('deviceSettings.expired')}
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 text-text">
                                                    <ShieldCheck size={14} />
                                                    {t('deviceSettings.active')}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-2.5 text-end">
                                            {row.is_blocked ? (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => logoutDeviceMutation.mutate(row.id)}
                                                        disabled={logoutDeviceMutation.isPending}
                                                        className="btn btn-ghost btn-sm me-2"
                                                    >
                                                        {t('deviceSettings.logoutThisDevice')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => unblockMutation.mutate(row.id)}
                                                        disabled={unblockMutation.isPending}
                                                        className="btn btn-ghost btn-sm"
                                                    >
                                                        {t('deviceSettings.unblock')}
                                                    </button>
                                                </>
                                            ) : (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => logoutDeviceMutation.mutate(row.id)}
                                                        disabled={logoutDeviceMutation.isPending}
                                                        className="btn btn-ghost btn-sm me-2"
                                                    >
                                                        {t('deviceSettings.logoutThisDevice')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => blockMutation.mutate(row.id)}
                                                        disabled={blockMutation.isPending}
                                                        className="btn btn-ghost btn-sm"
                                                    >
                                                        {t('deviceSettings.block')}
                                                    </button>
                                                </>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
