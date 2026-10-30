import { useState, useRef, useEffect, useMemo } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import {
    Plus, Search, X, ChevronRight, Folder, FolderOpen,
    AlertCircle, Pencil, Trash2, Loader2,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { invalidateResource } from '@/lib/invalidateResource';
import { useTranslation } from 'react-i18next';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Category {
    id: string;
    name: string;
    parent_id: string | null;
    sort_order: number;
    is_active: boolean;
    parent: { id: string; name: string } | null;
    children: Category[];
    products_count: number;
    created_at: string;
}

interface CategoryFormData {
    name: string;
    parent_id: string;
    sort_order: string;
    is_active: boolean;
}

interface ImportResult {
    created: number;
    updated: number;
    skipped: number;
    failed: number;
    errors: string[];
}

const EMPTY_FORM: CategoryFormData = {
    name: '',
    parent_id: '',
    sort_order: '0',
    is_active: true,
};

// ── API helpers ───────────────────────────────────────────────────────────────

function fetchCategories(): Promise<{ data: Category[] }> {
    return api.get('/categories').then(r => r.data);
}

function createCategory(data: CategoryFormData) {
    return api.post('/categories', {
        name: data.name,
        parent_id: data.parent_id || null,
        sort_order: parseInt(data.sort_order) || 0,
        is_active: data.is_active,
    }).then(r => r.data);
}

function updateCategory(id: string, data: CategoryFormData) {
    return api.put(`/categories/${id}`, {
        name: data.name,
        parent_id: data.parent_id || null,
        sort_order: parseInt(data.sort_order) || 0,
        is_active: data.is_active,
    }).then(r => r.data);
}

function deleteCategory(id: string) {
    return api.delete(`/categories/${id}`).then(r => r.data);
}

// ── Error parser ──────────────────────────────────────────────────────────────

function parseApiError(err: unknown): string {
    const resp = (err as any)?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors as Record<string, string[]>)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? 'Something went wrong.';
}

// ── Category Form Modal ───────────────────────────────────────────────────────

interface CategoryModalProps {
    open: boolean;
    editing: Category | null;
    allCategories: Category[];
    onClose: () => void;
    onSaved: () => void;
}

function CategoryModal({ open, editing, allCategories, onClose, onSaved }: CategoryModalProps) {
    const { t } = useTranslation();
    const [form, setForm] = useState<CategoryFormData>(EMPTY_FORM);
    const [error, setError] = useState<string | null>(null);
    const nameRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (open) {
            setError(null);
            if (editing) {
                setForm({
                    name: editing.name,
                    parent_id: editing.parent_id ?? '',
                    sort_order: String(editing.sort_order),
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
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [open, onClose]);

    const saveMutation = useMutation({
        mutationFn: () =>
            editing ? updateCategory(editing.id, form) : createCategory(form),
        onSuccess: () => { onSaved(); onClose(); },
        onError: (err) => setError(parseApiError(err)),
    });

    const set = (patch: Partial<CategoryFormData>) => setForm(f => ({ ...f, ...patch }));

    // Filter out self and descendants to avoid circular parent assignment
    const validParents = allCategories.filter(c => {
        if (!editing) return true;
        if (c.id === editing.id) return false;
        // exclude descendants
        const isDescendant = (cat: Category): boolean =>
            cat.parent_id === editing.id || allCategories.some(p => p.id === cat.parent_id && isDescendant(p));
        return !isDescendant(c);
    });

    if (!open) return null;

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel">
                <div className="modal-header">
                    <p className="modal-title">
                        {editing ? t('categories.editTitle') : t('categories.newTitle')}
                    </p>
                    <button onClick={onClose} className="modal-close">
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
                        <label className="form-label">{t('categories.labelName')} <span className="form-required">*</span></label>
                        <input
                            ref={nameRef}
                            value={form.name}
                            onChange={e => set({ name: e.target.value })}
                            onKeyDown={e => e.key === 'Enter' && saveMutation.mutate()}
                            placeholder="e.g. Beverages"
                            className="w-full"
                        />
                    </div>

                    <div className="form-field">
                        <label className="form-label">{t('categories.labelParent')}</label>
                        <select
                            value={form.parent_id}
                            onChange={e => set({ parent_id: e.target.value })}
                            className="w-full"
                        >
                            <option value="">— {t('categories.noParent')} —</option>
                            {validParents.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="form-field">
                        <label className="form-label">{t('categories.labelSortOrder')}</label>
                        <input
                            type="number"
                            min={0}
                            value={form.sort_order}
                            onChange={e => set({ sort_order: e.target.value })}
                            className="w-full"
                        />
                        <p className="form-hint">{t('categories.sortHint')}</p>
                    </div>

                    <div className="flex items-center justify-between py-0.5">
                        <div>
                            <p className="text-sm font-medium">{t('categories.activeLabel')}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">{t('categories.activeHint')}</p>
                        </div>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={form.is_active}
                            onClick={() => set({ is_active: !form.is_active })}
                            className={cn(
                                'relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                                form.is_active ? 'bg-primary' : 'bg-muted'
                            )}
                        >
                            <span className={cn(
                                'pointer-events-none inline-block h-4 w-4 rounded-full bg-bg shadow-sm transition-transform',
                                form.is_active ? 'translate-x-4' : 'translate-x-0'
                            )} />
                        </button>
                    </div>
                </div>

                <div className="modal-footer">
                    <button onClick={onClose} className="btn btn-ghost">
                        {t('common.cancel')}
                    </button>
                    <button
                        onClick={() => saveMutation.mutate()}
                        disabled={!form.name.trim() || saveMutation.isPending}
                        className="btn btn-primary"
                    >
                        {saveMutation.isPending && <Loader2 size={13} className="animate-spin" />}
                        {editing ? t('categories.saveChanges') : t('categories.createCategory')}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Delete Confirm Dialog ─────────────────────────────────────────────────────

interface DeleteDialogProps {
    category: Category | null;
    onClose: () => void;
    onDeleted: () => void;
}

function DeleteDialog({ category, onClose, onDeleted }: DeleteDialogProps) {
    const { t } = useTranslation();
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!category) return;
        setError(null);
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [category, onClose]);

    const deleteMutation = useMutation({
        mutationFn: () => deleteCategory(category!.id),
        onSuccess: () => { onDeleted(); onClose(); },
        onError: (err) => setError(parseApiError(err)),
    });

    if (!category) return null;

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel modal-panel-sm">
                <div className="modal-body">
                    <div>
                        <p className="text-sm font-semibold mb-1">{t('categories.deleteTitle')}</p>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                            {t('categories.deleteConfirm')} <span className="font-medium text-text">"{category.name}"</span>?
                            {category.products_count > 0 && (
                                <span className="block mt-1 text-destructive">
                                    {t('categories.hasProducts', { count: category.products_count })}
                                </span>
                            )}
                            {category.products_count === 0 && category.children.length > 0 && (
                                <span className="block mt-1">
                                    {t('categories.childrenMoved')}
                                </span>
                            )}
                        </p>
                    </div>
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0 mt-px" />
                            {error}
                        </div>
                    )}
                </div>
                <div className="modal-footer">
                    <button onClick={onClose} className="btn btn-ghost">
                        {t('common.cancel')}
                    </button>
                    <button
                        onClick={() => deleteMutation.mutate()}
                        disabled={category.products_count > 0 || deleteMutation.isPending}
                        className="btn btn-destructive"
                    >
                        {deleteMutation.isPending && <Loader2 size={13} className="animate-spin" />}
                        {t('common.delete')}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Category Row ──────────────────────────────────────────────────────────────

interface CategoryRowProps {
    category: Category;
    depth: number;
    expanded: Set<string>;
    onToggle: (id: string) => void;
    onEdit: (c: Category) => void;
    onDelete: (c: Category) => void;
}

function CategoryRow({ category, depth, expanded, onToggle, onEdit, onDelete }: CategoryRowProps) {
    const { t } = useTranslation();
    const hasChildren = category.children.length > 0;
    const isExpanded = expanded.has(category.id);

    return (
        <>
            <tr className="group border-b border-primary-border/40 hover:bg-primary-bg transition-colors">
                <td className="py-3 pe-4">
                    <div className="flex items-center gap-2" style={{ paddingLeft: depth * 24 }}>
                        {hasChildren ? (
                            <button
                                onClick={() => onToggle(category.id)}
                                className="p-0.5 rounded text-muted-foreground hover:text-text transition-colors"
                            >
                                <ChevronRight
                                    size={14}
                                    className={cn('transition-transform', isExpanded && 'rotate-90')}
                                />
                            </button>
                        ) : (
                            <span className="w-[22px]" />
                        )}
                        {isExpanded
                            ? <FolderOpen size={15} className="text-primary shrink-0" />
                            : <Folder size={15} className={cn('shrink-0', depth > 0 ? 'text-muted-foreground' : 'text-primary')} />
                        }
                        <span className="text-sm font-medium">{category.name}</span>
                    </div>
                </td>
                <td className="py-3 px-4 text-sm text-muted-foreground">
                    {category.parent?.name ?? <span className="text-muted-foreground">—</span>}
                </td>
                <td className="py-3 px-4 text-sm text-center">
                    {category.products_count > 0
                        ? <span className="text-text font-medium">{category.products_count}</span>
                        : <span className="text-muted-foreground">0</span>
                    }
                </td>
                <td className="py-3 px-4 text-sm text-center">{category.sort_order}</td>
                <td className="py-3 ps-4">
                    <div className="flex items-center justify-end gap-1">
                        <span className={cn(
                            'inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium',
                            category.is_active
                                ? 'bg-primary-bg text-primary border border-primary-border'
                                : 'bg-muted text-muted-foreground border border-primary-border'
                        )}>
                            <span className={cn('w-1.5 h-1.5 rounded-full', category.is_active ? 'bg-primary' : 'bg-muted-foreground')} />
                            {category.is_active ? t('common.active') : t('common.inactive')}
                        </span>
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity ms-2">
                            <button
                                onClick={() => onEdit(category)}
                                className="p-1.5 rounded-md text-muted-foreground hover:text-text hover:bg-muted transition-colors"
                                title="Edit"
                            >
                                <Pencil size={13} />
                            </button>
                            <button
                                onClick={() => onDelete(category)}
                                className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors"
                                title="Delete"
                            >
                                <Trash2 size={13} />
                            </button>
                        </div>
                    </div>
                </td>
            </tr>
            {isExpanded && category.children.map(child => (
                <CategoryRow
                    key={child.id}
                    category={child}
                    depth={depth + 1}
                    expanded={expanded}
                    onToggle={onToggle}
                    onEdit={onEdit}
                    onDelete={onDelete}
                />
            ))}
        </>
    );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function CategoriesPage() {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const [search, setSearch] = useState('');
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState<Category | null>(null);
    const [deleting, setDeleting] = useState<Category | null>(null);
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>('skip');
    const [importing, setImporting] = useState(false);
    const [importResult, setImportResult] = useState<ImportResult | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const { data, isLoading, isError } = useQuery({
        queryKey: ['categories'],
        queryFn: fetchCategories,
        staleTime: 2 * 60 * 1000,
        placeholderData: (prev) => prev,
    });

    const allCategories = data?.data ?? [];
    const debouncedSearch = useDebouncedValue(search, 200);

    const topLevel = useMemo(
        () => allCategories.filter(c => c.parent_id === null),
        [allCategories],
    );

    const filtered = useMemo(
        () => debouncedSearch.trim()
            ? allCategories.filter(c =>
                c.name.toLowerCase().includes(debouncedSearch.toLowerCase())
              )
            : null,
        [allCategories, debouncedSearch],
    );

    const toggleExpand = (id: string) => {
        setExpanded(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    const handleNew = () => {
        setEditing(null);
        setModalOpen(true);
    };

    const handleEdit = (c: Category) => {
        setEditing(c);
        setModalOpen(true);
    };

    const handleSaved = () => {
        invalidateResource(queryClient, 'categories');
    };

    const handleDeleted = () => {
        invalidateResource(queryClient, 'categories');
    };

    async function downloadCategories(template = false) {
        const response = await api.get('/export/categories', {
            params: template ? { template: 1 } : undefined,
            responseType: 'blob',
        });
        const blob = new Blob([response.data], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = template ? 'categories-template.xlsx' : 'categories-export.xlsx';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
    }

    async function onImportFile(file: File) {
        const payload = new FormData();
        payload.append('file', file);
        payload.append('duplicate_mode', duplicateMode);

        setImporting(true);
        try {
            const response = await api.post('/import/categories', payload, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            setImportResult(response.data?.data ?? null);
            invalidateResource(queryClient, 'categories');
        } catch {
            setImportResult({
                created: 0,
                updated: 0,
                skipped: 0,
                failed: 1,
                errors: [t('categories.importFailed')],
            });
        } finally {
            setImporting(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    }

    return (
        <section className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{t('categories.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        {t('categories.subtitle')}
                    </p>
                </div>
                <button onClick={handleNew} className="btn btn-primary">
                    <Plus size={15} />
                    {t('categories.newCategory')}
                </button>
            </div>
            <div className="flex items-center gap-2">
                <select
                    value={duplicateMode}
                    onChange={(e) => setDuplicateMode(e.target.value as 'skip' | 'update')}
                    className="h-8 rounded-md border border-primary-border bg-bg px-2.5 text-xs text-text focus:outline-none focus:ring-1 focus:ring-ring"
                >
                    <option value="skip">{t('categories.duplicateSkip')}</option>
                    <option value="update">{t('categories.duplicateUpdate')}</option>
                </select>
                <button
                    onClick={() => downloadCategories(true)}
                    className="h-8 rounded-md border border-primary-border px-3 text-xs font-medium hover:bg-muted transition-colors"
                >
                    {t('categories.downloadTemplate')}
                </button>
                <button
                    onClick={() => downloadCategories(false)}
                    className="h-8 rounded-md border border-primary-border px-3 text-xs font-medium hover:bg-muted transition-colors"
                >
                    {t('categories.exportFile')}
                </button>
                <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={importing}
                    className="h-8 rounded-md border border-primary-border px-3 text-xs font-medium hover:bg-muted transition-colors disabled:opacity-60"
                >
                    {importing ? t('categories.importing') : t('categories.uploadFile')}
                </button>
                <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                            void onImportFile(file);
                        }
                    }}
                />
            </div>

            {importResult && (
                <div className="rounded-lg border border-primary-border bg-bg px-3 py-2 text-xs text-muted-foreground">
                    <p className="font-medium text-text">{t('categories.importSummary')}</p>
                    <p>
                        {t('categories.importCounts', {
                            created: importResult.created,
                            updated: importResult.updated,
                            skipped: importResult.skipped,
                            failed: importResult.failed,
                        })}
                    </p>
                    {importResult.errors.length > 0 && (
                        <ul className="mt-2 list-disc space-y-1 ps-5">
                            {importResult.errors.slice(0, 10).map((error) => (
                                <li key={error}>{error}</li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            {/* Search bar */}
            <div className="search-field max-w-sm w-full">
                <Search size={15} />
                <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder={t('categories.searchPlaceholder')}
                    className="w-full"
                />
                {search && (
                    <button type="button" onClick={() => setSearch('')} className="search-clear">
                        <X size={13} />
                    </button>
                )}
            </div>

            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0 mt-px" />
                    {t('categories.loadError')}
                </div>
            )}

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="py-3 pe-4 ps-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('categories.colName')}</th>
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('categories.colParent')}</th>
                            <th className="py-3 px-4 text-center text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('categories.colProducts')}</th>
                            <th className="py-3 px-4 text-center text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('categories.colOrder')}</th>
                            <th className="py-3 ps-4 pe-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('categories.colStatus')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading && Array.from({ length: 6 }).map((_, i) => (
                            <tr key={i} className="border-b border-primary-border/40 last:border-0">
                                <td className="py-3 pe-4 ps-4"><div className="shimmer h-4 w-36 rounded" style={{ animationDelay: `${i * 55}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-4 w-24 rounded" style={{ animationDelay: `${i * 55 + 15}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-4 w-8 rounded mx-auto" style={{ animationDelay: `${i * 55 + 30}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-4 w-6 rounded mx-auto" style={{ animationDelay: `${i * 55 + 45}ms` }} /></td>
                                <td className="py-3 ps-4 pe-4" />
                            </tr>
                        ))}

                        {!isLoading && !isError && allCategories.length === 0 && (
                            <tr>
                                <td colSpan={5}>
                                    <div className="empty-state py-16">
                                        <Folder size={28} className="empty-state-icon" />
                                        <p className="empty-state-title">{t('categories.noCategories')}</p>
                                        <p className="empty-state-body">{t('categories.createFirst')}</p>
                                        <button onClick={handleNew} className="btn btn-primary btn-sm">
                                            <Plus size={13} />
                                            {t('categories.newCategory')}
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        )}

                        {/* Flat filtered list */}
                        {filtered && filtered.map(c => (
                            <CategoryRow
                                key={c.id}
                                category={c}
                                depth={0}
                                expanded={expanded}
                                onToggle={toggleExpand}
                                onEdit={handleEdit}
                                onDelete={setDeleting}
                            />
                        ))}

                        {/* No search match */}
                        {filtered && filtered.length === 0 && (
                            <tr>
                                <td colSpan={5} className="py-12 text-center text-sm text-muted-foreground">
                                    {t('categories.noMatchSearch', { search })}
                                </td>
                            </tr>
                        )}

                        {/* Tree view (no search) */}
                        {!filtered && topLevel.map(c => (
                            <CategoryRow
                                key={c.id}
                                category={c}
                                depth={0}
                                expanded={expanded}
                                onToggle={toggleExpand}
                                onEdit={handleEdit}
                                onDelete={setDeleting}
                            />
                        ))}
                    </tbody>
                </table>

                {/* Footer count */}
                {!isLoading && !isError && allCategories.length > 0 && (
                    <div className="px-4 py-3 border-t border-primary-border/40 bg-muted text-xs text-muted-foreground">
                        {t('categories.countTotal', { count: allCategories.length })}
                        {filtered && ` ${t('categories.matchingCount', { count: filtered.length })}`}
                    </div>
                )}
            </div>

            {/* Modals */}
            <CategoryModal
                open={modalOpen}
                editing={editing}
                allCategories={allCategories}
                onClose={() => setModalOpen(false)}
                onSaved={handleSaved}
            />

            <DeleteDialog
                category={deleting}
                onClose={() => setDeleting(null)}
                onDeleted={handleDeleted}
            />
        </section>
    );
}
