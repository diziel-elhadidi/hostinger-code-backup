import { useState, useEffect, useCallback, useMemo } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import {
    Plus, Search, X, Pencil, Trash2, Loader2,
    UserCircle2, ShieldCheck, AlertCircle, Eye, EyeOff,
    ChevronDown, ChevronRight,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from 'react-i18next';
import type { PermissionCatalogResponse } from '@/pages/settings/roles/types';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Role {
    id: string;
    name: string;
    is_system: boolean;
    permissions: string[];
}

interface UserRecord {
    id: string;
    name: string;
    email: string;
    is_active: boolean;
    last_login_at: string | null;
    created_at: string;
    /** Backwards-compatible primary role (first role in `roles`). */
    role: { id: string; name: string } | null;
    roles?: { id: string; name: string }[];
    direct_permissions?: string[];
}

interface Paginated {
    data: UserRecord[];
    meta: { current_page: number; last_page: number; per_page: number; total: number };
}

interface FormData {
    name: string;
    email: string;
    password: string;
    role_ids: string[];
    direct_permissions: string[];
    is_active: boolean;
}

const EMPTY_FORM: FormData = {
    name: '',
    email: '',
    password: '',
    role_ids: [],
    direct_permissions: [],
    is_active: true,
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseApiError(err: unknown): string {
    const resp = (err as any)?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors as Record<string, string[]>)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? 'Something went wrong.';
}


const ROLE_COLORS: Record<string, string> = {
    Owner:   'bg-primary-bg text-primary border border-primary-border',
    Manager: 'bg-muted text-primary border border-primary-border',
    Cashier: 'bg-muted text-text border border-primary-border',
};

function RoleBadge({ name }: { name: string }) {
    return (
        <span className={cn(
            'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border',
            ROLE_COLORS[name] ?? 'bg-muted text-muted-foreground border-primary-border'
        )}>
            {name}
        </span>
    );
}

function StatusPill({ active }: { active: boolean }) {
    const { t } = useTranslation();
    return (
        <span className={cn(
            'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border',
            active
                ? 'bg-primary-bg text-primary border border-primary-border'
                : 'bg-muted text-muted-foreground border border-primary-border'
        )}>
            <span className={cn('w-1.5 h-1.5 rounded-full', active ? 'bg-primary' : 'bg-muted-foreground')} />
            {active ? t('common.active') : t('common.inactive')}
        </span>
    );
}

function formatDate(dateStr: string | null): string {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

// ── Slide-over Panel ──────────────────────────────────────────────────────────

interface PanelProps {
    open: boolean;
    editing: UserRecord | null;
    roles: Role[];
    onClose: () => void;
    onSaved: () => void;
}

function UserPanel({ open, editing, roles, onClose, onSaved }: PanelProps) {
    const { t, i18n } = useTranslation();
    const isRtl = i18n.dir() === 'rtl';
    const [form, setForm]       = useState<FormData>(EMPTY_FORM);
    const [error, setError]     = useState<string | null>(null);
    const [showPw, setShowPw]   = useState(false);
    const [showAdvanced, setShowAdvanced] = useState(false);

    // Permission catalog (vendor-facing modules) — only loaded on demand.
    const { data: catalogData } = useQuery<PermissionCatalogResponse>({
        queryKey: ['permissions-catalog'],
        queryFn: () => api.get('/permissions').then((r) => r.data),
        enabled: open,
        staleTime: 5 * 60 * 1000,
    });

    const modules = catalogData?.data.modules ?? [];

    useEffect(() => {
        if (open) {
            setError(null);
            setShowPw(false);
            setShowAdvanced(false);
            if (editing) {
                const editingRoles = (editing.roles && editing.roles.length > 0)
                    ? editing.roles.map((r) => r.id)
                    : (editing.role ? [editing.role.id] : []);
                setForm({
                    name:               editing.name,
                    email:              editing.email,
                    password:           '',
                    role_ids:           editingRoles,
                    direct_permissions: editing.direct_permissions ?? [],
                    is_active:          editing.is_active,
                });
            } else {
                const cashier = roles.find((r) => r.name === 'Cashier');
                setForm({
                    ...EMPTY_FORM,
                    role_ids: cashier ? [cashier.id] : [],
                });
            }
        }
    }, [open, editing, roles]);

    const saveMutation = useMutation({
        mutationFn: (payload: Record<string, unknown>) =>
            editing
                ? api.put(`/users/${editing.id}`, payload)
                : api.post('/users', payload),
        onSuccess: () => { onSaved(); onClose(); },
        onError: (e) => setError(parseApiError(e)),
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (form.role_ids.length === 0) {
            setError(t('users.selectRole') as string);
            return;
        }
        const payload: Record<string, unknown> = {
            name:               form.name,
            email:              form.email,
            role_ids:           form.role_ids,
            direct_permissions: form.direct_permissions,
            is_active:          form.is_active,
        };
        if (!editing || form.password) payload.password = form.password;
        saveMutation.mutate(payload);
    };

    const set = (k: keyof FormData, v: unknown) => setForm(f => ({ ...f, [k]: v }));

    const toggleRole = (id: string) => {
        setForm((f) => ({
            ...f,
            role_ids: f.role_ids.includes(id)
                ? f.role_ids.filter((x) => x !== id)
                : [...f.role_ids, id],
        }));
    };

    const toggleDirectPerm = (key: string) => {
        setForm((f) => ({
            ...f,
            direct_permissions: f.direct_permissions.includes(key)
                ? f.direct_permissions.filter((x) => x !== key)
                : [...f.direct_permissions, key],
        }));
    };

    /** Permissions inherited from selected roles (for visualisation only). */
    const inheritedPermissions = useMemo(() => {
        const set = new Set<string>();
        for (const r of roles) {
            if (form.role_ids.includes(r.id)) {
                for (const p of r.permissions) set.add(p);
            }
        }
        return set;
    }, [form.role_ids, roles]);

    const inputCls = 'w-full';

    return (
        <>
            {/* Backdrop */}
            <div
                className={cn(
                    'fixed inset-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity duration-200',
                    open ? 'opacity-100' : 'opacity-0 pointer-events-none'
                )}
                onClick={onClose}
            />

            {/* Panel */}
            <div className={cn(
                'fixed inset-y-0 end-0 z-50 w-full max-w-md drawer-panel transition-transform duration-300',
                open ? 'translate-x-0' : isRtl ? '-translate-x-full' : 'translate-x-full'
            )}>
                {/* Header */}
                <div className="drawer-header shrink-0">
                    <div>
                        <p className="text-sm font-semibold">{editing ? t('users.editTitle') : t('users.newTitle')}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            {editing ? t('users.editSubtitle') : t('users.newSubtitle')}
                        </p>
                    </div>
                    <button onClick={onClose} className="modal-close">
                        <X size={15} />
                    </button>
                </div>

                {/* Body */}
                <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
                    <div className="drawer-body space-y-5">
                        {error && (
                            <div className="alert alert-danger">
                                <AlertCircle size={14} className="shrink-0 mt-px" />
                                <span>{error}</span>
                            </div>
                        )}

                        {/* Name */}
                        <div className="form-field">
                            <label className="form-label">{t('users.labelName')} <span className="form-required">*</span></label>
                            <input
                                type="text"
                                value={form.name}
                                onChange={e => set('name', e.target.value)}
                                placeholder={t('customers.namePlaceholder')}
                                required
                                className={inputCls}
                            />
                        </div>

                        {/* Email */}
                        <div className="form-field">
                            <label className="form-label">{t('users.labelEmail')} <span className="form-required">*</span></label>
                            <input
                                type="email"
                                value={form.email}
                                onChange={e => set('email', e.target.value)}
                                placeholder="email@example.com"
                                required
                                className={inputCls}
                            />
                        </div>

                        {/* Password */}
                        <div className="form-field">
                            <label className="form-label">
                                {t('users.labelPassword')} {editing && <span className="text-muted-foreground font-normal text-xs">{t('users.passwordKeepBlank')}</span>}
                            </label>
                            <div className="relative">
                                <input
                                    type={showPw ? 'text' : 'password'}
                                    value={form.password}
                                    onChange={e => set('password', e.target.value)}
                                    placeholder={editing ? '••••••••' : t('users.passwordMin')}
                                    required={!editing}
                                    className={cn(inputCls, 'pe-10')}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPw(v => !v)}
                                    tabIndex={-1}
                                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-text"
                                >
                                    {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                                </button>
                            </div>
                        </div>

                        {/* Roles (multi-select) */}
                        <div className="form-field">
                            <label className="form-label">{t('users.labelRole')}</label>
                            <div className="space-y-1.5 rounded-lg border border-primary-border p-2 max-h-48 overflow-auto">
                                {roles.length === 0 ? (
                                    <p className="text-xs text-muted-foreground p-2">No roles defined.</p>
                                ) : roles.map((r) => {
                                    const checked = form.role_ids.includes(r.id);
                                    return (
                                        <label
                                            key={r.id}
                                            className={cn(
                                                'flex items-start gap-2.5 px-2 py-1.5 rounded-md cursor-pointer hover:bg-accent transition-colors',
                                                checked && 'bg-primary-bg/40',
                                            )}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => toggleRole(r.id)}
                                                className="mt-0.5 w-4 h-4 rounded border-primary-border text-primary focus:ring-2 focus:ring-ring"
                                            />
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-medium">{r.name}</p>
                                                <p className="text-[11px] text-muted-foreground">
                                                    {r.permissions.length} permission{r.permissions.length === 1 ? '' : 's'}
                                                </p>
                                            </div>
                                        </label>
                                    );
                                })}
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Select one or more roles. Permissions stack additively.
                            </p>
                        </div>

                        {/* Direct permissions (advanced) */}
                        <div>
                            <button
                                type="button"
                                onClick={() => setShowAdvanced((v) => !v)}
                                className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-text"
                            >
                                {showAdvanced ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                Advanced: direct permissions
                                {form.direct_permissions.length > 0 && (
                                    <span className="ms-1.5 text-[10px] px-1.5 py-0.5 rounded bg-primary-bg text-primary border border-primary-border">
                                        {form.direct_permissions.length}
                                    </span>
                                )}
                            </button>

                            {showAdvanced && (
                                <div className="mt-3 space-y-2 max-h-72 overflow-auto rounded-lg border border-primary-border p-3">
                                    <p className="text-xs text-muted-foreground">
                                        Direct permissions are added <span className="font-medium text-text">on top of</span> role permissions.
                                        Use sparingly — prefer creating a role.
                                    </p>
                                    {modules.map((mod) => (
                                        <div key={mod.key}>
                                            <p className="text-[11px] uppercase tracking-wider text-muted-foreground mt-3 mb-1.5">
                                                {mod.label}
                                            </p>
                                            <div className="space-y-1">
                                                {mod.permissions.map((p) => {
                                                    const inherited = inheritedPermissions.has(p.name);
                                                    const direct    = form.direct_permissions.includes(p.name);
                                                    return (
                                                        <label
                                                            key={p.name}
                                                            className={cn(
                                                                'flex items-start gap-2 px-2 py-1 rounded-md text-sm transition-colors',
                                                                inherited
                                                                    ? 'opacity-60 cursor-default'
                                                                    : 'hover:bg-accent cursor-pointer',
                                                            )}
                                                        >
                                                            <input
                                                                type="checkbox"
                                                                disabled={inherited}
                                                                checked={inherited || direct}
                                                                onChange={() => !inherited && toggleDirectPerm(p.name)}
                                                                className="mt-0.5 w-3.5 h-3.5 rounded border-primary-border text-primary focus:ring-2 focus:ring-ring"
                                                            />
                                                            <span className="leading-tight flex-1">
                                                                {p.label}
                                                                {inherited && (
                                                                    <span className="ms-1.5 text-[10px] text-muted-foreground bg-muted px-1 py-0.5 rounded">
                                                                        from role
                                                                    </span>
                                                                )}
                                                            </span>
                                                        </label>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Active toggle */}
                        <div className="flex items-center justify-between py-3 rounded-lg border border-primary-border/60 px-4 bg-muted/30">
                            <div>
                                <p className="text-sm font-medium">{t('users.activeLabel')}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{t('users.activeHint')}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => set('is_active', !form.is_active)}
                                className={cn(
                                    'relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                                    form.is_active ? 'bg-primary' : 'bg-muted'
                                )}
                                role="switch"
                                aria-checked={form.is_active}
                            >
                                <span className={cn(
                                    'pointer-events-none inline-block h-4 w-4 rounded-full bg-bg shadow-lg transition-transform',
                                    form.is_active ? 'translate-x-4' : 'translate-x-0'
                                )} />
                            </button>
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="drawer-footer shrink-0 flex gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 h-9 rounded-lg border border-primary-border text-sm font-medium hover:bg-muted transition-colors"
                        >
                            {t('common.cancel')}
                        </button>
                        <button
                            type="submit"
                            disabled={saveMutation.isPending}
                            className="flex-1 h-9 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary-hover disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                        >
                            {saveMutation.isPending && <Loader2 size={13} className="animate-spin" />}
                            {editing ? t('users.saveChanges') : t('users.addEmployee')}
                        </button>
                    </div>
                </form>
            </div>
        </>
    );
}

// ── Delete Confirm ────────────────────────────────────────────────────────────

interface DeleteDialogProps {
    user: UserRecord | null;
    onConfirm: () => void;
    onCancel: () => void;
    loading: boolean;
}

function DeleteDialog({ user, onConfirm, onCancel, loading }: DeleteDialogProps) {
    const { t } = useTranslation();
    if (!user) return null;

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onCancel} />
            <div className="modal-panel modal-panel-sm">
                <div className="modal-body">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
                            <Trash2 size={18} className="text-destructive" />
                        </div>
                        <div>
                            <h3 className="font-semibold text-sm">{t('users.deleteTitle')}</h3>
                            <p className="text-xs text-muted-foreground">{t('users.deleteConfirm')}</p>
                        </div>
                    </div>
                    <p className="text-sm text-muted-foreground">
                        {t('users.deleteAreYouSure')} <span className="font-medium text-text">{user.name}</span>?
                    </p>
                </div>
                <div className="modal-footer">
                    <button onClick={onCancel} className="btn btn-ghost flex-1">
                        {t('common.cancel')}
                    </button>
                    <button
                        onClick={onConfirm}
                        disabled={loading}
                        className="btn btn-destructive flex-1"
                    >
                        {loading && <Loader2 size={13} className="animate-spin" />}
                        {t('common.delete')}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function UsersPage() {
    const { t } = useTranslation();
    const me = useAuthStore((s) => s.user);
    const qc = useQueryClient();

    const [search, setSearch]       = useState('');
    const [page, setPage]           = useState(1);
    const [panelOpen, setPanelOpen] = useState(false);
    const [editing, setEditing]     = useState<UserRecord | null>(null);
    const [deleting, setDeleting]   = useState<UserRecord | null>(null);

    const debouncedSearch = useDebouncedValue(search, 300);

    // Reset page on new search
    useEffect(() => setPage(1), [debouncedSearch]);

    const { data: rolesData } = useQuery<{ data: Role[] }>({
        queryKey: ['roles'],
        queryFn: () => api.get('/roles').then(r => r.data),
        staleTime: 10 * 60_000,
    });

    const roles = rolesData?.data ?? [];

    const { data, isLoading } = useQuery<Paginated>({
        queryKey: ['users', debouncedSearch, page],
        queryFn: () =>
            api.get('/users', { params: { search: debouncedSearch || undefined, page, per_page: 15 } })
               .then(r => ({ data: r.data.data, meta: r.data.meta })),
        placeholderData: (prev) => prev,
    });

    const invalidate = useCallback(() => qc.invalidateQueries({ queryKey: ['users'] }), [qc]);

    const deleteMutation = useMutation({
        mutationFn: (id: string) => api.delete(`/users/${id}`),
        onSuccess: () => { invalidate(); setDeleting(null); },
    });

    const openCreate = () => { setEditing(null); setPanelOpen(true); };
    const openEdit   = (u: UserRecord) => { setEditing(u); setPanelOpen(true); };

    const users = data?.data ?? [];
    const meta  = data?.meta;

    return (
        <div className="flex flex-col h-full">
            {/* Header */}
            <div className="px-6 py-5 border-b border-primary-border/40 flex items-center justify-between gap-4 shrink-0">
                <div>
                    <h1 className="text-lg font-semibold">{t('users.title')}</h1>
                    <p className="text-sm text-muted-foreground">
                        {t('users.subtitle')}
                        {meta && <span className="ms-1 text-text font-medium">{meta.total} total</span>}
                    </p>
                </div>
                <button onClick={openCreate} className="btn btn-primary">
                    <Plus size={15} />
                    {t('users.addEmployee')}
                </button>
            </div>

            {/* Search */}
            <div className="px-6 py-3 border-b border-primary-border/40 shrink-0">
                <div className="search-field max-w-sm w-full">
                    <Search size={15} />
                    <input
                        type="text"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder={t('users.searchPlaceholder')}
                        className="w-full"
                    />
                    {search && (
                        <button type="button" onClick={() => setSearch('')} className="search-clear">
                            <X size={14} />
                        </button>
                    )}
                </div>
            </div>

            {/* Table */}
            <div className="flex-1 overflow-auto">
                {isLoading ? (
                    <div className="flex items-center justify-center h-48">
                        <Loader2 size={20} className="animate-spin text-muted-foreground" />
                    </div>
                ) : users.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-center">
                        <UserCircle2 size={32} className="text-muted-foreground mb-3" />
                        <p className="text-sm font-medium text-muted-foreground">{t('users.noEmployees')}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                            {search ? t('users.noEmployeeSearch') : t('users.noEmployeeHint')}
                        </p>
                    </div>
                ) : (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-primary-border/40 bg-muted">
                                <th className="text-start px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('users.colEmployee')}</th>
                                <th className="text-start px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('users.colRole')}</th>
                                <th className="text-start px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('users.colStatus')}</th>
                                <th className="text-start px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t('users.colLastLogin')}</th>
                                <th className="px-4 py-3" />
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-primary-border/50">
                            {users.map((u) => (
                                <tr key={u.id} className="hover:bg-primary-bg transition-colors group">
                                    <td className="px-6 py-3.5">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-full bg-primary-bg flex items-center justify-center shrink-0">
                                                <span className="text-xs font-semibold text-primary">
                                                    {u.name.charAt(0).toUpperCase()}
                                                </span>
                                            </div>
                                            <div>
                                                <p className="font-medium leading-tight flex items-center gap-2">
                                                    {u.name}
                                                    {u.id === me?.id && (
                                                        <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded font-normal">{t('users.you')}</span>
                                                    )}
                                                </p>
                                                <p className="text-xs text-muted-foreground">{u.email}</p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-4 py-3.5">
                                        {(u.roles && u.roles.length > 0) ? (
                                            <div className="flex flex-wrap gap-1">
                                                {u.roles.map((r) => <RoleBadge key={r.id} name={r.name} />)}
                                            </div>
                                        ) : u.role ? (
                                            <RoleBadge name={u.role.name} />
                                        ) : (
                                            <span className="text-muted-foreground text-xs">—</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3.5">
                                        <StatusPill active={u.is_active} />
                                    </td>
                                    <td className="px-4 py-3.5 text-muted-foreground text-xs">
                                        {formatDate(u.last_login_at)}
                                    </td>
                                    <td className="px-4 py-3.5">
                                        <div className="flex items-center gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button
                                                onClick={() => openEdit(u)}
                                                className="p-1.5 rounded-md text-muted-foreground hover:text-text hover:bg-accent transition-colors"
                                                title="Edit"
                                            >
                                                <Pencil size={14} />
                                            </button>
                                            {u.id !== me?.id && (
                                                <button
                                                    onClick={() => setDeleting(u)}
                                                    className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors"
                                                    title="Delete"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {/* Pagination */}
            {meta && meta.last_page > 1 && (
                <div className="px-6 py-3 border-t border-primary-border/40 flex items-center justify-between text-sm shrink-0">
                    <span className="text-muted-foreground text-xs">
                        {t('common.page', { page: meta.current_page, total: meta.last_page })}
                    </span>
                    <div className="flex gap-2">
                        <button
                            onClick={() => setPage(p => p - 1)}
                            disabled={meta.current_page === 1}
                            className="h-8 px-3 rounded-lg border border-primary-border text-sm font-medium hover:bg-accent disabled:opacity-40 transition-colors"
                        >
                            {t('common.prev')}
                        </button>
                        <button
                            onClick={() => setPage(p => p + 1)}
                            disabled={meta.current_page === meta.last_page}
                            className="h-8 px-3 rounded-lg border border-primary-border text-sm font-medium hover:bg-accent disabled:opacity-40 transition-colors"
                        >
                            {t('common.next')}
                        </button>
                    </div>
                </div>
            )}

            {/* Panel & Dialog */}
            <UserPanel
                open={panelOpen}
                editing={editing}
                roles={roles}
                onClose={() => setPanelOpen(false)}
                onSaved={invalidate}
            />
            <DeleteDialog
                user={deleting}
                onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
                onCancel={() => setDeleting(null)}
                loading={deleteMutation.isPending}
            />
        </div>
    );
}
