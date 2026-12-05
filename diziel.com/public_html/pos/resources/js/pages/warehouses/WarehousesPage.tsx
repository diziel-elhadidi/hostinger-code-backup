import { useState } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
    Plus, Search, Pencil, Trash2, Star, Warehouse,
    CheckCircle, XCircle, ChevronLeft, ChevronRight, Filter,
} from 'lucide-react';
import api from '@/services/api';
import { invalidateResource } from '@/lib/invalidateResource';
import { useAuthStore } from '@/stores/authStore';
import { type Warehouse as WarehouseType, type Branch, WAREHOUSE_TYPES } from './components/warehouseTypes';
import { useTranslation } from 'react-i18next';

const typeMap = Object.fromEntries(WAREHOUSE_TYPES.map((t) => [t.value, t]));

export default function WarehousesPage() {
    const { t } = useTranslation();
    const can = useAuthStore((s) => s.can);
    const qc = useQueryClient();
    const canManage = can('warehouses.manage');

    const [search, setSearch] = useState('');
    const debouncedSearch = useDebouncedValue(search);
    const [branchFilter, setBranchFilter] = useState('');
    const [page, setPage] = useState(1);
    const [deleteTarget, setDeleteTarget] = useState<WarehouseType | null>(null);
    const [deleteError, setDeleteError] = useState('');

    const { data: branchRes } = useQuery({
        queryKey: ['branches-simple'],
        queryFn: () => api.get('/branches').then((r) => r.data),
        staleTime: 10 * 60_000,
    });
    const branches: Branch[] = branchRes?.data ?? [];

    const { data, isLoading, isFetching } = useQuery({
        queryKey: ['warehouses', page, debouncedSearch, branchFilter],
        queryFn: () =>
            api.get('/warehouses', {
                params: {
                    page,
                    search: debouncedSearch || undefined,
                    branch_id: branchFilter || undefined,
                    per_page: 25,
                },
            }).then((r) => r.data),
        staleTime: 20_000,
        placeholderData: (prev) => prev,
    });

    const warehouses: WarehouseType[] = data?.data ?? [];
    const meta = data?.meta ?? {};

    const invalidate = () => invalidateResource(qc, 'warehouses');

    const setDefault = useMutation({
        mutationFn: (id: string) => api.post(`/warehouses/${id}/set-default`),
        onSuccess: invalidate,
    });

    const remove = useMutation({
        mutationFn: (id: string) => api.delete(`/warehouses/${id}`),
        onSuccess: () => { setDeleteTarget(null); setDeleteError(''); invalidate(); },
        onError: (err: any) => setDeleteError(err.response?.data?.message ?? t('warehousesPage.deleteFailed')),
    });

    const handleSearch = (v: string) => { setSearch(v); setPage(1); };
    const handleBranch = (v: string) => { setBranchFilter(v); setPage(1); };

    return (
        <div className="min-h-screen bg-bg">
            <div className="max-w-6xl mx-auto px-6 py-8">

                {/* Page header */}
                <div className="flex items-start justify-between mb-8">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center shadow-sm">
                            <Warehouse className="w-5 h-5 text-primary-foreground" />
                        </div>
                        <div>
                            <h1 className="text-xl font-bold text-text leading-tight">{t('warehousesPage.title')}</h1>
                            <p className="text-sm text-muted-foreground mt-0.5">{t('warehousesPage.subtitle')}</p>
                        </div>
                    </div>
                    {canManage && (
                        <Link
                            to="/warehouses/create"
                            className="flex items-center gap-2 bg-primary hover:bg-primary-hover text-primary-foreground text-sm font-medium px-4 py-2.5 rounded-xl shadow-sm transition-colors"
                        >
                            <Plus className="w-4 h-4" />
                            {t('warehousesPage.newWarehouse')}
                        </Link>
                    )}
                </div>

                {/* Filters bar */}
                <div className="flex flex-wrap items-center gap-3 mb-5">
                    <div className="relative flex-1 min-w-56">
                        <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                        <input
                            type="search"
                            placeholder={t('warehousesPage.searchPlaceholder')}
                            value={search}
                            onChange={(e) => handleSearch(e.target.value)}
                            className="w-full ps-9 pe-4 py-2.5 text-sm bg-bg border border-primary-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary-border transition-colors"
                        />
                    </div>

                    <div className="flex items-center gap-2">
                        <Filter className="w-4 h-4 text-muted-foreground" />
                        <select
                            value={branchFilter}
                            onChange={(e) => handleBranch(e.target.value)}
                            className="text-sm bg-bg border border-primary-border rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary-border transition-colors"
                        >
                            <option value="">{t('common.allBranches')}</option>
                            {branches.map((b) => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>
                    </div>

                    {(search || branchFilter) && (
                        <button
                            onClick={() => { handleSearch(''); handleBranch(''); }}
                            className="text-xs text-muted-foreground hover:text-text underline"
                        >
                            {t('warehousesPage.clearFilters')}
                        </button>
                    )}
                </div>

                {/* Table card */}
                <div className={`bg-bg rounded-2xl border border-primary-border shadow-sm overflow-hidden transition-opacity ${isFetching && !isLoading ? 'opacity-70' : ''}`}>
                    {isLoading ? (
                        <SkeletonRows />
                    ) : warehouses.length === 0 ? (
                        <EmptyState canManage={canManage} hasFilters={!!(search || branchFilter)} />
                    ) : (
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-primary-border/40 bg-muted">
                                    <Th>{t('warehousesPage.colCode')}</Th>
                                    <Th>{t('warehousesPage.colName')}</Th>
                                    <Th>{t('warehousesPage.colBranch')}</Th>
                                    <Th>{t('warehousesPage.colType')}</Th>
                                    <Th>{t('warehousesPage.colStatus')}</Th>
                                    <Th>{t('warehousesPage.colDefault')}</Th>
                                    <th className="w-24 px-4 py-3" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-primary-border/50">
                                {warehouses.map((w) => {
                                    const typeMeta = typeMap[w.type];
                                    return (
                                        <tr key={w.id} className="group hover:bg-primary-bg transition-colors">
                                            <td className="px-4 py-3.5 font-mono text-xs font-medium text-muted-foreground tracking-wide">
                                                {w.code}
                                            </td>
                                            <td className="px-4 py-3.5">
                                                <span className="font-semibold text-text">{w.name}</span>
                                            </td>
                                            <td className="px-4 py-3.5 text-muted-foreground">{w.branch?.name ?? '—'}</td>
                                            <td className="px-4 py-3.5">
                                                {typeMeta && (
                                                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold ${typeMeta.bg} ${typeMeta.color}`}>
                                                        {t(`warehouseFormPage.types.${w.type}`)}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3.5">
                                                {w.is_active ? (
                                                    <span className="flex items-center gap-1.5 text-primary text-xs font-medium">
                                                        <CheckCircle className="w-3.5 h-3.5" /> {t('common.active')}
                                                    </span>
                                                ) : (
                                                    <span className="flex items-center gap-1.5 text-muted-foreground text-xs font-medium">
                                                        <XCircle className="w-3.5 h-3.5" /> {t('common.inactive')}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3.5">
                                                {w.is_default ? (
                                                    <span className="flex items-center gap-1.5 text-primary text-xs font-semibold">
                                                        <Star className="w-3.5 h-3.5 fill-primary" /> {t('warehousesPage.default')}
                                                    </span>
                                                ) : canManage ? (
                                                    <button
                                                        onClick={() => setDefault.mutate(w.id)}
                                                        disabled={setDefault.isPending}
                                                        className="text-xs text-muted-foreground hover:text-primary transition-colors disabled:opacity-40"
                                                    >
                                                        {t('warehousesPage.setDefault')}
                                                    </button>
                                                ) : null}
                                            </td>
                                            <td className="px-4 py-3.5">
                                                {canManage && (
                                                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                        <Link
                                                            to={`/warehouses/${w.id}/edit`}
                                                            className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary-bg transition-colors"
                                                            title="Edit"
                                                        >
                                                            <Pencil className="w-3.5 h-3.5" />
                                                        </Link>
                                                        <button
                                                            onClick={() => { setDeleteTarget(w); setDeleteError(''); }}
                                                            className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-muted transition-colors"
                                                            title="Delete"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>

                {/* Pagination */}
                {meta.last_page > 1 && (
                    <div className="flex items-center justify-between mt-4 px-1">
                        <p className="text-sm text-muted-foreground">
                            {t('warehousesPage.pagination', { total: meta.total, page: meta.current_page, lastPage: meta.last_page })}
                        </p>
                        <div className="flex gap-1.5">
                            <PaginationBtn disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
                            </PaginationBtn>
                            <PaginationBtn disabled={page === meta.last_page} onClick={() => setPage((p) => p + 1)}>
                                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                            </PaginationBtn>
                        </div>
                    </div>
                )}
            </div>

            {/* Delete confirmation dialog */}
            {deleteTarget && (
                <Dialog onClose={() => { setDeleteTarget(null); setDeleteError(''); }}>
                    <div className="text-center px-6 pb-6">
                        <div className="w-14 h-14 rounded-2xl bg-muted border border-destructive flex items-center justify-center mx-auto mb-4">
                            <Trash2 className="w-7 h-7 text-destructive" />
                        </div>
                        <h3 className="text-lg font-bold text-text mb-1">{t('warehousesPage.deleteTitle')}</h3>
                        <p className="text-sm text-muted-foreground mb-1">
                            <span className="font-semibold text-text">{deleteTarget.name}</span> ({deleteTarget.code})
                        </p>
                        <p className="text-xs text-muted-foreground mb-5">{t('warehousesPage.deleteHint')}</p>

                        {deleteError && (
                            <div className="alert alert-danger mb-4 text-start">
                                {deleteError}
                            </div>
                        )}

                        <div className="flex gap-3">
                            <button
                                onClick={() => { setDeleteTarget(null); setDeleteError(''); }}
                                className="btn btn-ghost flex-1"
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                onClick={() => remove.mutate(deleteTarget.id)}
                                disabled={remove.isPending}
                                className="btn btn-destructive flex-1"
                            >
                                {remove.isPending ? t('warehousesPage.deleting') : t('common.delete')}
                            </button>
                        </div>
                    </div>
                </Dialog>
            )}
        </div>
    );
}

// ─── Sub-components ────────────────────────────────────────────────────────────

function Th({ children }: { children: React.ReactNode }) {
    return (
        <th className="text-start px-4">
            {children}
        </th>
    );
}

function PaginationBtn({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            disabled={disabled}
            onClick={onClick}
            className="flex items-center justify-center w-8 h-8 rounded-lg border border-primary-border bg-bg text-muted-foreground hover:bg-primary-bg hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
            {children}
        </button>
    );
}

function Dialog({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel modal-panel-sm">
                {children}
            </div>
        </div>
    );
}

function SkeletonRows() {
    return (
        <div className="divide-y divide-primary-border/50">
            {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4 px-4 py-3.5 animate-pulse">
                    <div className="h-3 w-16 bg-muted rounded" />
                    <div className="h-3 w-32 bg-muted rounded" />
                    <div className="h-3 w-24 bg-muted rounded" />
                    <div className="h-5 w-16 bg-muted rounded-lg" />
                    <div className="h-3 w-12 bg-muted rounded" />
                </div>
            ))}
        </div>
    );
}

function EmptyState({ canManage, hasFilters }: { canManage: boolean; hasFilters: boolean }) {
    const { t } = useTranslation();
    return (
        <div className="py-16 text-center">
            <Warehouse className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground font-medium mb-1">
                {hasFilters ? t('warehousesPage.emptyFiltered') : t('warehousesPage.empty')}
            </p>
            <p className="text-muted-foreground text-sm mb-5">
                {hasFilters ? t('warehousesPage.emptyFilteredHint') : t('warehousesPage.emptyHint')}
            </p>
            {canManage && !hasFilters && (
                <Link
                    to="/warehouses/create"
                    className="btn btn-primary"
                >
                    <Plus className="w-4 h-4" />
                    {t('warehousesPage.createWarehouse')}
                </Link>
            )}
        </div>
    );
}
