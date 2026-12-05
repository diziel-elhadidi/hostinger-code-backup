import { useState, useEffect, useMemo } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import {
    Plus, ShieldCheck, Lock, Pencil, Trash2, Copy, Loader2, AlertCircle, Users,
    Search, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { RoleRecord, RolesListResponse } from './types';
import { roleName, roleDescription } from './labels';

function parseApiError(err: unknown): string {
    const resp = (err as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } })?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? 'Something went wrong.';
}

const ROLES_PATH = '/dashboard/settings/roles';

interface CloneDialogState {
    role: RoleRecord;
    name: string;
    error: string | null;
}

interface DeleteDialogState {
    role: RoleRecord;
    confirm: string;
}

export default function RolesPage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const qc = useQueryClient();
    const can = useAuthStore((s) => s.can);

    const canManage = can('roles.manage');

    const [search, setSearch]   = useState('');
    const [clone, setClone]     = useState<CloneDialogState | null>(null);
    const [deleting, setDeleting] = useState<DeleteDialogState | null>(null);
    const debouncedSearch = useDebouncedValue(search, 200);

    const { data, isLoading } = useQuery<RolesListResponse>({
        queryKey: ['roles'],
        queryFn: () => api.get('/roles').then((r) => r.data),
    });

    const roles = data?.data ?? [];
    const filtered = useMemo(
        () => debouncedSearch
            ? roles.filter((r) => {
                const localizedName = roleName(r.name, r.is_system);
                const localizedDesc = roleDescription(r.name, r.description, r.is_system);
                return localizedName.toLowerCase().includes(debouncedSearch.toLowerCase())
                    || r.name.toLowerCase().includes(debouncedSearch.toLowerCase())
                    || localizedDesc.toLowerCase().includes(debouncedSearch.toLowerCase());
            })
            : roles,
        [roles, debouncedSearch],
    );

    const cloneMutation = useMutation({
        mutationFn: (vars: { id: string; name: string }) =>
            api.post(`/roles/${vars.id}/clone`, { name: vars.name }).then((r) => r.data.data as RoleRecord),
        onSuccess: (created) => {
            qc.invalidateQueries({ queryKey: ['roles'] });
            setClone(null);
            navigate(`${ROLES_PATH}/${created.id}/edit`);
        },
        onError: (err) => {
            setClone((s) => (s ? { ...s, error: parseApiError(err) } : null));
        },
    });

    const deleteMutation = useMutation({
        mutationFn: (id: string) => api.delete(`/roles/${id}`),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['roles'] });
            setDeleting(null);
        },
    });

    return (
        <div className="flex flex-col h-full">
            {/* Header */}
            <div className="px-6 py-5 border-b border-primary-border/40 flex items-start justify-between gap-4 shrink-0">
                <div>
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-primary-bg text-primary flex items-center justify-center">
                            <ShieldCheck size={16} />
                        </div>
                        <h1 className="text-lg font-semibold">{t('roles.title')}</h1>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1 ml-10">
                        {t('roles.subtitle')}
                    </p>
                </div>
                {canManage && (
                    <Link to={`${ROLES_PATH}/create`} className="btn btn-primary">
                        <Plus size={15} />
                        {t('roles.newRole')}
                    </Link>
                )}
            </div>

            {/* Search */}
            <div className="px-6 py-3 border-b border-primary-border/40 shrink-0">
                <div className="search-field max-w-sm w-full">
                    <Search size={15} />
                    <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={t('roles.searchPlaceholder')}
                        className="w-full"
                    />
                    {search && (
                        <button type="button" onClick={() => setSearch('')} className="search-clear">
                            <X size={13} />
                        </button>
                    )}
                </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-auto p-6">
                {isLoading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {Array.from({ length: 6 }).map((_, i) => (
                            <div key={i} className="rounded-xl border border-primary-border bg-card overflow-hidden">
                                <div className="p-5 space-y-4">
                                    <div className="flex items-center gap-3">
                                        <div className="shimmer w-9 h-9 rounded-lg shrink-0" style={{ animationDelay: `${i * 40}ms` }} />
                                        <div className="flex-1 space-y-1.5">
                                            <div className="shimmer h-4 w-28 rounded" style={{ animationDelay: `${i * 40 + 10}ms` }} />
                                            <div className="shimmer h-3 w-40 rounded" style={{ animationDelay: `${i * 40 + 20}ms` }} />
                                        </div>
                                    </div>
                                    <div className="pt-4 border-t border-primary-border/40 grid grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <div className="shimmer h-3 w-16 rounded" style={{ animationDelay: `${i * 40 + 30}ms` }} />
                                            <div className="shimmer h-5 w-8 rounded" style={{ animationDelay: `${i * 40 + 40}ms` }} />
                                        </div>
                                        <div className="space-y-1">
                                            <div className="shimmer h-3 w-20 rounded" style={{ animationDelay: `${i * 40 + 50}ms` }} />
                                            <div className="shimmer h-5 w-8 rounded" style={{ animationDelay: `${i * 40 + 60}ms` }} />
                                        </div>
                                    </div>
                                </div>
                                <div className="h-9 border-t border-primary-border/40 bg-muted/30" />
                            </div>
                        ))}
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="empty-state py-16">
                        <ShieldCheck size={28} className="empty-state-icon" />
                        <p className="empty-state-title">{t('roles.noMatch')}</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {filtered.map((role) => (
                            <RoleCard
                                key={role.id}
                                role={role}
                                canManage={canManage}
                                onEdit={() => navigate(`${ROLES_PATH}/${role.id}/edit`)}
                                onClone={() => setClone({
                                    role,
                                    name: t('roles.clone.defaultName', { name: roleName(role.name, role.is_system) }),
                                    error: null,
                                })}
                                onDelete={() => setDeleting({ role, confirm: '' })}
                            />
                        ))}
                    </div>
                )}
            </div>

            {/* Clone dialog */}
            {clone && (
                <Dialog onClose={() => setClone(null)}>
                    <div className="modal-header">
                        <h2 className="modal-title flex items-center gap-2">
                            <Copy size={15} className="text-primary shrink-0" />
                            {t('roles.clone.title')}
                        </h2>
                        <button type="button" onClick={() => setClone(null)} className="modal-close"><X size={15} /></button>
                    </div>
                    <div className="modal-body">
                        <p className="text-sm text-muted-foreground">
                            <Trans
                                i18nKey="roles.clone.description"
                                values={{ name: roleName(clone.role.name, clone.role.is_system) }}
                                components={{ strong: <span className="font-medium text-text" /> }}
                            />
                        </p>
                        <div className="form-field">
                            <label className="form-label">{t('roles.clone.newNameLabel')}</label>
                            <input
                                value={clone.name}
                                onChange={(e) => setClone((s) => (s ? { ...s, name: e.target.value, error: null } : null))}
                                className="w-full"
                                autoFocus
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && clone.name.trim() && !cloneMutation.isPending)
                                        cloneMutation.mutate({ id: clone.role.id, name: clone.name.trim() });
                                }}
                            />
                        </div>
                        {clone.error && (
                            <div className="alert alert-danger">
                                <AlertCircle size={14} className="shrink-0" />
                                <span>{clone.error}</span>
                            </div>
                        )}
                    </div>
                    <div className="modal-footer">
                        <button onClick={() => setClone(null)} className="btn btn-ghost">{t('common.cancel')}</button>
                        <button
                            disabled={!clone.name.trim() || cloneMutation.isPending}
                            onClick={() => cloneMutation.mutate({ id: clone.role.id, name: clone.name.trim() })}
                            className="btn btn-primary"
                        >
                            {cloneMutation.isPending && <Loader2 size={13} className="animate-spin" />}
                            {t('roles.clone.submit')}
                        </button>
                    </div>
                </Dialog>
            )}

            {/* Delete dialog */}
            {deleting && (
                <Dialog onClose={() => setDeleting(null)}>
                    <div className="modal-header">
                        <h2 className="modal-title flex items-center gap-2">
                            <Trash2 size={15} className="text-destructive shrink-0" />
                            {t('roles.delete.title')}
                        </h2>
                        <button type="button" onClick={() => setDeleting(null)} className="modal-close"><X size={15} /></button>
                    </div>
                    <div className="modal-body">
                        <p className="text-sm text-muted-foreground">
                            <Trans
                                i18nKey="roles.delete.description"
                                values={{ name: roleName(deleting.role.name, deleting.role.is_system) }}
                                components={{ strong: <span className="font-medium text-text" /> }}
                            />
                        </p>
                        {deleting.role.users_count > 0 && (
                            <div className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2.5">
                                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                                <span>{t('roles.delete.membersWarning', { count: deleting.role.users_count })}</span>
                            </div>
                        )}
                        <div className="form-field">
                            <label className="form-label text-xs text-muted-foreground font-normal">
                                <Trans
                                    i18nKey="roles.delete.typeToConfirm"
                                    values={{ name: deleting.role.name }}
                                    components={{ strong: <span className="font-mono font-medium text-text" /> }}
                                />
                            </label>
                            <input
                                value={deleting.confirm}
                                onChange={(e) => setDeleting((s) => (s ? { ...s, confirm: e.target.value } : null))}
                                className="w-full font-mono"
                                autoFocus
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter'
                                        && deleting.confirm === deleting.role.name
                                        && !deleteMutation.isPending
                                        && deleting.role.users_count === 0)
                                        deleteMutation.mutate(deleting.role.id);
                                }}
                            />
                        </div>
                    </div>
                    <div className="modal-footer">
                        <button onClick={() => setDeleting(null)} className="btn btn-ghost">{t('common.cancel')}</button>
                        <button
                            disabled={deleting.confirm !== deleting.role.name || deleteMutation.isPending || deleting.role.users_count > 0}
                            onClick={() => deleteMutation.mutate(deleting.role.id)}
                            className="btn btn-destructive"
                        >
                            {deleteMutation.isPending && <Loader2 size={13} className="animate-spin" />}
                            {t('roles.delete.submit')}
                        </button>
                    </div>
                </Dialog>
            )}
        </div>
    );
}

interface RoleCardProps {
    role: RoleRecord;
    canManage: boolean;
    onEdit: () => void;
    onClone: () => void;
    onDelete: () => void;
}

function RoleCard({ role, canManage, onEdit, onClone, onDelete }: RoleCardProps) {
    const { t } = useTranslation();
    const permCount = role.permissions.length;
    const protectedRole = role.is_protected || role.is_owner;
    const displayName = roleName(role.name, role.is_system);
    const displayDesc = roleDescription(role.name, role.description, role.is_system);

    return (
        <div className="group relative rounded-xl border border-primary-border bg-card hover:shadow-md transition-shadow overflow-hidden">
            <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className={cn(
                            'w-9 h-9 rounded-lg flex items-center justify-center shrink-0',
                            protectedRole
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-primary-bg text-primary'
                        )}>
                            {protectedRole ? <Lock size={15} /> : <ShieldCheck size={15} />}
                        </div>
                        <div className="min-w-0">
                            <p className="font-semibold truncate">{displayName}</p>
                            {displayDesc && (
                                <p className="text-xs text-muted-foreground truncate mt-0.5">{displayDesc}</p>
                            )}
                        </div>
                    </div>
                    {role.is_system && (
                        <span className="text-[10px] uppercase tracking-wider text-muted-foreground bg-muted px-1.5 py-0.5 rounded shrink-0">
                            {t('roles.system')}
                        </span>
                    )}
                </div>

                <div className="grid grid-cols-2 gap-3 mt-5 pt-4 border-t border-primary-border/40">
                    <Stat icon={<Users size={14} />} label={t('roles.membersLabel')} value={role.users_count} />
                    <Stat
                        icon={<ShieldCheck size={14} />}
                        label={t('roles.permissionsLabel')}
                        value={role.is_owner ? t('roles.all') : permCount}
                    />
                </div>
            </div>

            {canManage && (
                <div className="flex items-center justify-end gap-1 px-3 py-2 border-t border-primary-border/40 bg-muted/30">
                    <ActionButton title={t('roles.actions.edit')} onClick={onEdit} disabled={protectedRole}>
                        <Pencil size={14} />
                    </ActionButton>
                    <ActionButton title={t('roles.actions.clone')} onClick={onClone}>
                        <Copy size={14} />
                    </ActionButton>
                    <ActionButton title={t('roles.actions.delete')} danger onClick={onDelete} disabled={protectedRole}>
                        <Trash2 size={14} />
                    </ActionButton>
                </div>
            )}
        </div>
    );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number | string }) {
    return (
        <div>
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                {icon}
                {label}
            </p>
            <p className="text-base font-semibold mt-0.5">{value}</p>
        </div>
    );
}

interface ActionButtonProps {
    title: string;
    children: React.ReactNode;
    onClick: () => void;
    disabled?: boolean;
    danger?: boolean;
}

function ActionButton({ title, children, onClick, disabled, danger }: ActionButtonProps) {
    return (
        <button
            type="button"
            title={title}
            disabled={disabled}
            onClick={onClick}
            className={cn(
                'p-1.5 rounded-md text-muted-foreground transition-colors',
                disabled
                    ? 'opacity-30 cursor-not-allowed'
                    : danger
                        ? 'hover:text-destructive hover:bg-muted'
                        : 'hover:text-text hover:bg-accent',
            )}
        >
            {children}
        </button>
    );
}

function Dialog({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
    useEffect(() => {
        const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    }, [onClose]);
    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel">{children}</div>
        </div>
    );
}
