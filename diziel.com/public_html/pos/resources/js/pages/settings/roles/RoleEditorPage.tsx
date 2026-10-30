import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
    ArrowLeft, Loader2, Save, AlertCircle, ShieldCheck, Lock, Search, X,
    ChevronDown, CheckSquare, Square, Info,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type {
    PermissionCatalogResponse,
    PermissionMeta,
    PermissionModule,
    RoleDetailResponse,
    RoleRecord,
} from './types';
import {
    moduleDescription,
    moduleLabel,
    permissionDescription,
    permissionLabel,
    roleName,
} from './labels';

const ROLES_PATH = '/dashboard/settings/roles';

function parseApiError(err: unknown): string {
    const resp = (err as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } })?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? 'Something went wrong.';
}

interface FormState {
    name: string;
    description: string;
    permissions: Set<string>;
}

const EMPTY_FORM: FormState = { name: '', description: '', permissions: new Set() };

export default function RoleEditorPage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const qc = useQueryClient();
    const { id } = useParams<{ id?: string }>();
    const can = useAuthStore((s) => s.can);
    const isEdit = Boolean(id);
    const canManage = can('roles.manage');

    const [form, setForm]   = useState<FormState>(EMPTY_FORM);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
    const [hydrated, setHydrated] = useState(false);

    // Permission catalog (vendor-facing modules only)
    const { data: catalog, isLoading: catalogLoading } = useQuery<PermissionCatalogResponse>({
        queryKey: ['permissions-catalog'],
        queryFn: () => api.get('/permissions').then((r) => r.data),
        staleTime: 5 * 60 * 1000,
    });

    // Role being edited
    const { data: roleResp, isLoading: roleLoading } = useQuery<RoleDetailResponse>({
        queryKey: ['role', id],
        queryFn: () => api.get(`/roles/${id}`).then((r) => r.data),
        enabled: isEdit,
    });

    const editingRole: RoleRecord | undefined = roleResp?.data;
    const isProtected = !!(editingRole?.is_protected || editingRole?.is_owner);

    // Hydrate form from server data
    useEffect(() => {
        if (!isEdit) {
            setForm(EMPTY_FORM);
            setHydrated(true);
            return;
        }
        if (editingRole) {
            setForm({
                name:        editingRole.name,
                description: editingRole.description ?? '',
                permissions: new Set(editingRole.permissions),
            });
            setHydrated(true);
        }
    }, [isEdit, editingRole]);

    const modules: PermissionModule[] = catalog?.data.modules ?? [];

    // Search filter — show only modules with at least one matching permission.
    // Matches both raw API labels and the localised ones so search works in any language.
    const filteredModules = useMemo(() => {
        if (!search.trim()) return modules;
        const needle = search.toLowerCase();
        return modules
            .map((m) => ({
                ...m,
                permissions: m.permissions.filter((p) => {
                    const localizedLabel = permissionLabel(p.name, p.label).toLowerCase();
                    const localizedDesc = permissionDescription(p.name, p.description).toLowerCase();
                    const localizedModule = moduleLabel(m.key, m.label).toLowerCase();
                    return p.label.toLowerCase().includes(needle)
                        || localizedLabel.includes(needle)
                        || p.name.toLowerCase().includes(needle)
                        || (p.description ?? '').toLowerCase().includes(needle)
                        || localizedDesc.includes(needle)
                        || m.label.toLowerCase().includes(needle)
                        || localizedModule.includes(needle);
                }),
            }))
            .filter((m) => m.permissions.length > 0);
    }, [modules, search]);

    const totalGranular = useMemo(
        () => modules.reduce((sum, m) => sum + m.permissions.length, 0),
        [modules],
    );

    const togglePermission = (key: string) => {
        if (isProtected) return;
        setForm((s) => {
            const next = new Set(s.permissions);
            next.has(key) ? next.delete(key) : next.add(key);
            return { ...s, permissions: next };
        });
    };

    const setModuleAll = (mod: PermissionModule, granted: boolean) => {
        if (isProtected) return;
        setForm((s) => {
            const next = new Set(s.permissions);
            for (const p of mod.permissions) {
                granted ? next.add(p.name) : next.delete(p.name);
            }
            return { ...s, permissions: next };
        });
    };

    const saveMutation = useMutation({
        mutationFn: async () => {
            const payload = {
                name: form.name.trim(),
                description: form.description.trim() || null,
                permissions: Array.from(form.permissions),
            };
            if (isEdit) {
                const res = await api.put(`/roles/${id}`, payload);
                return res.data.data as RoleRecord;
            }
            const res = await api.post('/roles', payload);
            return res.data.data as RoleRecord;
        },
        onSuccess: (saved) => {
            qc.invalidateQueries({ queryKey: ['roles'] });
            qc.invalidateQueries({ queryKey: ['role', saved.id] });
            navigate(ROLES_PATH);
        },
        onError: (err) => setError(parseApiError(err)),
    });

    // Cmd/Ctrl+S to save
    useEffect(() => {
        if (isProtected) return;
        const h = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 's') {
                e.preventDefault();
                if (!saveMutation.isPending && form.name.trim()) saveMutation.mutate();
            }
        };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    }, [isProtected, saveMutation.isPending, saveMutation.mutate, form.name]);

    if (catalogLoading || (isEdit && roleLoading) || !hydrated) {
        return (
            <div className="flex items-center justify-center h-full">
                <Loader2 size={20} className="animate-spin text-muted-foreground" />
            </div>
        );
    }

    if (!canManage) {
        return (
            <div className="flex flex-col items-center justify-center h-full p-6 text-center">
                <ShieldCheck size={32} className="text-muted-foreground mb-3" />
                <p className="text-sm font-medium">{t('roles.noPermission')}</p>
            </div>
        );
    }

    const grantedCount = form.permissions.size;

    return (
        <div className="flex flex-col h-full">
            {/* Sticky header */}
            <div className="px-6 py-4 border-b border-primary-border/40 flex items-center justify-between gap-4 shrink-0 bg-bg/80 backdrop-blur-sm">
                <div className="flex items-center gap-3 min-w-0">
                    <Link
                        to={ROLES_PATH}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-text hover:bg-accent"
                    >
                        <ArrowLeft size={16} className="rtl:rotate-180" />
                    </Link>
                    <div className="min-w-0">
                        <h1 className="text-base font-semibold truncate">
                            {isEdit
                                ? t('roles.editor.editTitle', {
                                      name: editingRole ? roleName(editingRole.name, editingRole.is_system) : '',
                                  })
                                : t('roles.editor.createTitle')}
                        </h1>
                        <p className="text-xs text-muted-foreground">
                            {t('roles.editor.selectionCount', { granted: grantedCount, total: totalGranular })}
                        </p>
                    </div>
                </div>
                {isProtected ? (
                    <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-1.5">
                        <Lock size={13} />
                        {t('roles.ownerLockedBadge')}
                    </div>
                ) : (
                    <button
                        type="button"
                        disabled={saveMutation.isPending || !form.name.trim()}
                        onClick={() => saveMutation.mutate()}
                        className="btn btn-primary"
                    >
                        {saveMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        {isEdit ? t('roles.editor.save') : t('roles.editor.create')}
                    </button>
                )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto">
                <div className="max-w-5xl mx-auto px-6 py-6 space-y-6">
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {/* Basics card */}
                    <div className="rounded-xl border border-primary-border bg-card p-5">
                        <h2 className="text-sm font-semibold mb-4">{t('roles.editor.basicsTitle')}</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            <div className="form-field">
                                <label className="form-label">{t('roles.editor.nameLabel')}</label>
                                <input
                                    value={form.name}
                                    onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                                    disabled={isProtected}
                                    placeholder={t('roles.editor.namePlaceholder')}
                                    className="w-full"
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') { e.preventDefault(); if (!saveMutation.isPending && form.name.trim()) saveMutation.mutate(); }
                                    }}
                                />
                            </div>
                            <div className="form-field">
                                <label className="form-label">{t('roles.editor.descriptionLabel')}</label>
                                <input
                                    value={form.description}
                                    onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                                    disabled={isProtected}
                                    placeholder={t('roles.editor.descriptionPlaceholder')}
                                    className="w-full"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Search */}
                    <div className="flex items-center gap-3">
                        <div className="search-field flex-1 max-w-md">
                            <Search size={15} />
                            <input
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder={t('roles.editor.searchPermissions')}
                                className="w-full"
                            />
                            {search && (
                                <button type="button" onClick={() => setSearch('')} className="search-clear">
                                    <X size={14} />
                                </button>
                            )}
                        </div>
                        {!isProtected && (
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setForm((s) => ({ ...s, permissions: new Set(modules.flatMap((m) => m.permissions.map((p) => p.name))) }))}
                                    className="btn btn-ghost btn-sm"
                                >
                                    {t('roles.editor.selectAll')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setForm((s) => ({ ...s, permissions: new Set() }))}
                                    className="btn btn-ghost btn-sm"
                                >
                                    {t('roles.editor.clearAll')}
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Modules */}
                    <div className="space-y-3">
                        {filteredModules.map((mod) => (
                            <ModuleCard
                                key={mod.key}
                                mod={mod}
                                granted={form.permissions}
                                isCollapsed={collapsed.has(mod.key)}
                                disabled={isProtected}
                                onToggleCollapse={() =>
                                    setCollapsed((s) => {
                                        const next = new Set(s);
                                        next.has(mod.key) ? next.delete(mod.key) : next.add(mod.key);
                                        return next;
                                    })
                                }
                                onTogglePermission={togglePermission}
                                onToggleAll={(granted) => setModuleAll(mod, granted)}
                            />
                        ))}
                    </div>

                    {filteredModules.length === 0 && (
                        <div className="empty-state py-12">
                            <Search size={24} className="empty-state-icon" />
                            <p className="empty-state-title">{t('roles.editor.noPermissionsMatch', { query: search })}</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

interface ModuleCardProps {
    mod: PermissionModule;
    granted: Set<string>;
    isCollapsed: boolean;
    disabled: boolean;
    onToggleCollapse: () => void;
    onTogglePermission: (name: string) => void;
    onToggleAll: (granted: boolean) => void;
}

function ModuleCard({ mod, granted, isCollapsed, disabled, onToggleCollapse, onTogglePermission, onToggleAll }: ModuleCardProps) {
    const { t } = useTranslation();
    const total = mod.permissions.length;
    const grantedInModule = mod.permissions.filter((p) => granted.has(p.name)).length;
    const allGranted   = grantedInModule === total && total > 0;
    const someGranted  = grantedInModule > 0 && grantedInModule < total;
    const displayLabel = moduleLabel(mod.key, mod.label);
    const displayDesc = moduleDescription(mod.key, mod.description);

    return (
        <div className="rounded-xl border border-primary-border bg-card overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-primary-border/40 bg-muted/30">
                <button
                    type="button"
                    onClick={onToggleCollapse}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                >
                    <ChevronDown
                        size={14}
                        className={cn('text-muted-foreground transition-transform shrink-0', isCollapsed && '-rotate-90')}
                    />
                    <div className="min-w-0">
                        <p className="font-semibold text-sm truncate">{displayLabel}</p>
                        {displayDesc && (
                            <p className="text-xs text-muted-foreground truncate">{displayDesc}</p>
                        )}
                    </div>
                </button>
                <div className="flex items-center gap-3 shrink-0">
                    <span className={cn(
                        'text-xs font-medium px-2 py-0.5 rounded-full border',
                        allGranted
                            ? 'bg-primary-bg text-primary border-primary-border'
                            : someGranted
                                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                : 'bg-muted text-muted-foreground border-primary-border'
                    )}>
                        {grantedInModule}/{total}
                    </span>
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onToggleAll(!allGranted)}
                        className={cn(
                            'flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-md transition-colors',
                            disabled ? 'opacity-30 cursor-not-allowed' : 'hover:bg-accent',
                        )}
                    >
                        {allGranted
                            ? <><CheckSquare size={13} /> {t('roles.editor.moduleAll')}</>
                            : <><Square size={13} /> {t('roles.editor.moduleSelectAll')}</>
                        }
                    </button>
                </div>
            </div>

            {!isCollapsed && (
                <div className="divide-y divide-primary-border/50">
                    {mod.permissions.map((p) => (
                        <PermissionRow
                            key={p.name}
                            permission={p}
                            checked={granted.has(p.name)}
                            disabled={disabled}
                            onChange={() => onTogglePermission(p.name)}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}

interface PermissionRowProps {
    permission: PermissionMeta;
    checked: boolean;
    disabled: boolean;
    onChange: () => void;
}

function PermissionRow({ permission, checked, disabled, onChange }: PermissionRowProps) {
    const displayLabel = permissionLabel(permission.name, permission.label);
    const displayDesc = permissionDescription(permission.name, permission.description);

    return (
        <label
            className={cn(
                'flex items-start gap-3 px-5 py-3 transition-colors cursor-pointer',
                disabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-primary-bg/40',
                checked && !disabled && 'bg-primary-bg/30',
            )}
        >
            <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={onChange}
                className="mt-0.5 w-4 h-4 rounded border-primary-border text-primary focus:ring-2 focus:ring-ring shrink-0"
            />
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    <p className="text-sm font-medium">{displayLabel}</p>
                    <code className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded font-mono">
                        {permission.name}
                    </code>
                </div>
                {displayDesc && (
                    <p className="text-xs text-muted-foreground mt-0.5 flex items-start gap-1.5">
                        <Info size={11} className="shrink-0 mt-0.5" />
                        {displayDesc}
                    </p>
                )}
            </div>
        </label>
    );
}
