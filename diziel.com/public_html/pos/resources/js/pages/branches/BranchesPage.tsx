import { useState, useEffect, useRef } from 'react';
import {
    Plus, Search, X, AlertCircle, Pencil, Trash2, Loader2, MapPin,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import api from '@/services/api';

interface Branch {
    id: string;
    vendor_id: string;
    name: string;
    location: string | null;
    is_main: boolean;
    is_active: boolean;
    created_at: string;
}

interface BranchFormData {
    name: string;
    location: string;
    is_main: boolean;
    is_active: boolean;
}

const EMPTY_FORM: BranchFormData = {
    name: '',
    location: '',
    is_main: false,
    is_active: true,
};

function parseApiError(err: unknown, fallback = 'Something went wrong.'): string {
    const resp = (err as { response?: { data?: { errors?: Record<string, string[]>; message?: string } } })?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? fallback;
}

function BranchModal({
    open,
    editing,
    onClose,
    onSaved,
}: {
    open: boolean;
    editing: Branch | null;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { t } = useTranslation();
    const [form, setForm] = useState<BranchFormData>(EMPTY_FORM);
    const [error, setError] = useState<string | null>(null);
    const nameRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (open) {
            setError(null);
            if (editing) {
                setForm({
                    name: editing.name,
                    location: editing.location ?? '',
                    is_main: editing.is_main,
                    is_active: editing.is_active,
                });
            } else {
                setForm(EMPTY_FORM);
            }
            setTimeout(() => nameRef.current?.focus(), 50);
        }
    }, [open, editing]);

    useEffect(() => {
        if (!open) return;
        const h = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    }, [open, onClose]);

    const saveMutation = useMutation({
        mutationFn: () => {
            const payload = {
                name: form.name.trim(),
                location: form.location.trim() || undefined,
                is_main: form.is_main,
                is_active: form.is_active,
            };
            return editing
                ? api.put(`/branches/${editing.id}`, payload).then((r) => r.data)
                : api.post('/branches', payload).then((r) => r.data);
        },
        onSuccess: () => {
            onSaved();
            onClose();
        },
        onError: (err: unknown) => setError(parseApiError(err, t('common.somethingWrong'))),
    });

    if (!open) return null;

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel">
                <div className="modal-header">
                    <p className="modal-title">{editing ? t('branches.editBranchTitle') : t('branches.newBranchTitle')}</p>
                    <button type="button" onClick={onClose} className="modal-close">
                        <X size={15} />
                    </button>
                </div>
                <div className="modal-body">
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0 mt-px" />
                            {error}
                        </div>
                    )}
                    <div className="form-field">
                        <label className="form-label">{t('branches.labelName')} <span className="form-required">*</span></label>
                        <input
                            ref={nameRef}
                            value={form.name}
                            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                            onKeyDown={(e) => e.key === 'Enter' && saveMutation.mutate()}
                            placeholder={t('branches.namePlaceholder')}
                            className="w-full"
                        />
                    </div>
                    <div className="form-field">
                        <label className="form-label">{t('branches.labelLocation')}</label>
                        <textarea
                            value={form.location}
                            onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                            placeholder={t('branches.addressPlaceholder')}
                            rows={2}
                            className="w-full resize-none"
                        />
                    </div>
                    <div className="flex flex-col gap-3">
                        <label className="flex items-center gap-2.5 text-sm cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={form.is_main}
                                onChange={(e) => setForm((f) => ({ ...f, is_main: e.target.checked }))}
                                className="rounded border-primary-border"
                            />
                            {t('branches.labelMain')}
                        </label>
                        <label className="flex items-center gap-2.5 text-sm cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={form.is_active}
                                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                                className="rounded border-primary-border"
                            />
                            {t('common.active')}
                        </label>
                    </div>
                </div>
                <div className="modal-footer">
                    <button type="button" onClick={onClose} className="btn btn-ghost">
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        disabled={saveMutation.isPending || !form.name.trim()}
                        onClick={() => saveMutation.mutate()}
                        className="btn btn-primary"
                    >
                        {saveMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {t('common.save')}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function BranchesPage() {
    const { t } = useTranslation();
    const [search, setSearch] = useState('');
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState<Branch | null>(null);
    const qc = useQueryClient();

    const { data, isLoading, isError, refetch } = useQuery<{ data: Branch[] }>({
        queryKey: ['branches', 'manage'],
        queryFn: () => api.get('/branches', { params: { include_inactive: 1 } }).then((r) => r.data),
    });

    const branches = (data?.data ?? []).filter((b) => {
        if (!search.trim()) return true;
        const s = search.toLowerCase();
        return b.name.toLowerCase().includes(s) || (b.location ?? '').toLowerCase().includes(s);
    });

    const deleteMutation = useMutation({
        mutationFn: (id: string) => api.delete(`/branches/${id}`),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['branches'] }),
        onError: (err: unknown) => alert(parseApiError(err, t('common.somethingWrong'))),
    });

    return (
        <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{t('branches.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-1">{t('branches.subtitle')}</p>
                </div>
                <button
                    type="button"
                    onClick={() => { setEditing(null); setModalOpen(true); }}
                    className="btn btn-primary"
                >
                    <Plus className="w-4 h-4" />
                    {t('branches.addBranch')}
                </button>
            </div>

            <div className="search-field max-w-sm w-full">
                <Search className="w-4 h-4" />
                <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('branches.searchPlaceholder')}
                    className="w-full"
                />
                {search && (
                    <button type="button" className="search-clear" onClick={() => setSearch('')}>
                        <X size={13} />
                    </button>
                )}
            </div>

            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0" />
                    {t('branches.loadError')}
                    <button type="button" onClick={() => refetch()} className="ms-auto text-xs underline">
                        {t('common.retry')}
                    </button>
                </div>
            )}

            <div className="rounded-xl border border-primary-border overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="text-start font-medium px-4 py-3">{t('branches.colName')}</th>
                            <th className="text-start font-medium px-4 py-3 hidden md:table-cell">{t('branches.colLocation')}</th>
                            <th className="text-start font-medium px-4 py-3 w-28">{t('branches.colFlags')}</th>
                            <th className="text-end font-medium px-4 py-3 w-28">{t('branches.colActions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading && Array.from({ length: 5 }).map((_, i) => (
                            <tr key={i} className="border-b border-primary-border/40 last:border-0">
                                <td className="px-4 py-3"><div className="shimmer h-4 w-32 rounded" style={{ animationDelay: `${i * 60}ms` }} /></td>
                                <td className="px-4 py-3 hidden md:table-cell"><div className="shimmer h-4 w-40 rounded" style={{ animationDelay: `${i * 60 + 20}ms` }} /></td>
                                <td className="px-4 py-3"><div className="shimmer h-5 w-12 rounded" style={{ animationDelay: `${i * 60 + 40}ms` }} /></td>
                                <td className="px-4 py-3" />
                            </tr>
                        ))}
                        {!isLoading && !isError && branches.length === 0 ? (
                            <tr>
                                <td colSpan={4}>
                                    <div className="empty-state py-16">
                                        <MapPin size={28} className="empty-state-icon" />
                                        <p className="empty-state-title">{t('branches.noBranches')}</p>
                                    </div>
                                </td>
                            </tr>
                            ) : (
                                branches.map((b) => (
                                    <tr key={b.id} className="border-b border-primary-border/40 last:border-0 hover:bg-primary-bg">
                                        <td className="px-4 py-3">
                                            <div className="font-medium">{b.name}</div>
                                            <div className="md:hidden text-xs text-muted-foreground mt-0.5 flex items-start gap-1">
                                                <MapPin className="w-3 h-3 shrink-0 mt-0.5" />
                                                {b.location || '—'}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-muted-foreground hidden md:table-cell max-w-xs truncate">{b.location || '—'}</td>
                                        <td className="px-4 py-3">
                                            <div className="flex flex-wrap gap-1">
                                                {b.is_main && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary-bg text-primary font-medium">{t('branches.flagMain')}</span>
                                                )}
                                                {!b.is_active && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{t('branches.flagInactive')}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-end">
                                            <div className="inline-flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setEditing(b);
                                                        setModalOpen(true);
                                                    }}
                                                    className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-text transition-colors"
                                                    title="Edit"
                                                >
                                                    <Pencil className="w-4 h-4" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        if (confirm(t('branches.deleteConfirm', { name: b.name }))) deleteMutation.mutate(b.id);
                                                    }}
                                                    className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-destructive transition-colors"
                                                    title="Delete"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                    </tbody>
                </table>
            </div>

            <BranchModal
                open={modalOpen}
                editing={editing}
                onClose={() => setModalOpen(false)}
                onSaved={() => qc.invalidateQueries({ queryKey: ['branches'] })}
            />
        </div>
    );
}
