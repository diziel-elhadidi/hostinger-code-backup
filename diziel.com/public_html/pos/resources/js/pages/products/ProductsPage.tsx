import { useState, useMemo, useRef, useEffect } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import {
    Search,
    X,
    ChevronLeft,
    ChevronRight,
    Package,
    ChevronUp,
    ChevronDown,
    AlertCircle,
    Plus,
    Image as ImageIcon,
    Save,
    Settings2,
} from 'lucide-react';
import { StoreOptionsTab } from '@/components/products/StoreOptionsTab';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import api from '@/services/api';
import { invalidateResource } from '@/lib/invalidateResource';
import { Button } from '@/components/ui/button';
import { AddProductModal } from '@/components/products/AddProductModal';
import { useTenantMoney } from '@/contexts/TenantMoneyContext';
import { useTranslation } from 'react-i18next';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Category {
    id: string;
    name: string;
}

interface Product {
    id: string;
    vendor_id: string;
    name: string;
    sku: string | null;
    barcode: string | null;
    price: number;
    cost: number | null;
    unit: string;
    track_stock: boolean;
    low_stock_threshold: number | null;
    is_active: boolean;
    is_published: boolean;
    is_online: boolean;
    has_options: boolean;
    description: string | null;
    image: string | null;
    image_url: string | null;
    category: Category | null;
    created_at: string;
}

// ── API types ─────────────────────────────────────────────────────────────────

interface ApiMeta {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
}

interface ProductsResponse {
    data: Product[];
    meta: ApiMeta;
}

interface CategoriesResponse {
    data: Category[];
}

interface ImportResult {
    created: number;
    updated: number;
    skipped: number;
    failed: number;
    errors: string[];
}

const PAGE_SIZE = 8;

// ── Sort ──────────────────────────────────────────────────────────────────────

type SortKey = 'name' | 'price' | 'created_at';
type SortDir = 'asc' | 'desc';

interface Sort { key: SortKey; dir: SortDir }

interface ColConfig {
    key: string;
    labelKey: string;
    sortKey?: SortKey;
    align: 'left' | 'right';
}

const COL_CONFIG: ColConfig[] = [
    { key: 'product',  labelKey: 'products.colProduct',  sortKey: 'name',  align: 'left'  },
    { key: 'category', labelKey: 'products.colCategory',                    align: 'left'  },
    { key: 'show_in_store', labelKey: 'products.colShowInStore',            align: 'left'  },
    { key: 'unit',     labelKey: 'products.colUnit',                        align: 'left'  },
    { key: 'price',    labelKey: 'products.colPrice',    sortKey: 'price', align: 'right' },
    { key: 'status',   labelKey: 'products.colStatus',                      align: 'right' },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

// ── StatusBadge ───────────────────────────────────────────────────────────────

function StatusBadge({ active }: { active: boolean }) {
    const { t } = useTranslation();
    return (
        <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', active ? 'text-text' : 'text-muted-foreground')}>
            <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', active ? 'bg-primary' : 'bg-muted-foreground')} />
            {active ? t('common.active') : t('common.inactive')}
        </span>
    );
}

// ── FilterBar ─────────────────────────────────────────────────────────────────

type StatusFilter = 'all' | 'active' | 'inactive';

interface Filters {
    search: string;
    categoryId: string;
    status: StatusFilter;
}

function FilterBar({
    filters,
    onChange,
    categories,
    total,
}: {
    filters: Filters;
    onChange: (f: Partial<Filters>) => void;
    categories: Category[];
    total: number;
}) {
    const { t } = useTranslation();

    const STATUS_LABELS: Record<StatusFilter, string> = {
        all:      t('products.filterAll'),
        active:   t('products.filterActive'),
        inactive: t('products.filterInactive'),
    };

    return (
        <div className="flex items-center gap-2 flex-wrap">
            {/* Search */}
            <div className="relative">
                <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                <input
                    type="text"
                    placeholder={t('products.searchPlaceholder')}
                    value={filters.search}
                    onChange={(e) => onChange({ search: e.target.value })}
                    className="h-8 w-56 rounded-md border border-primary-border bg-bg ps-8 pe-3 text-sm text-text placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                />
                {filters.search && (
                    <button
                        onClick={() => onChange({ search: '' })}
                        className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-text"
                    >
                        <X className="w-3 h-3" />
                    </button>
                )}
            </div>

            {/* Category */}
            <select
                value={filters.categoryId}
                onChange={(e) => onChange({ categoryId: e.target.value })}
                className="h-8 rounded-md border border-primary-border bg-bg px-2.5 text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            >
                <option value="">{t('common.allCategories')}</option>
                {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>

            {/* Status */}
            <div className="segment-control">
                {(['all', 'active', 'inactive'] as StatusFilter[]).map((s) => (
                    <button
                        key={s}
                        onClick={() => onChange({ status: s })}
                        className={cn('segment-btn', filters.status === s && 'active')}
                    >
                        {STATUS_LABELS[s]}
                    </button>
                ))}
            </div>

            <span className="ms-auto text-xs text-muted-foreground">{t('products.count', { count: total })}</span>
        </div>
    );
}

// ── ProductTable ──────────────────────────────────────────────────────────────

function SkeletonRow() {
    return (
        <tr className="border-b border-primary-border/40">
            <td className="py-3 ps-1 pe-3">
                <div className="h-3 w-32 rounded shimmer" />
                <div className="h-2.5 w-16 rounded shimmer mt-1.5" />
            </td>
            <td className="py-3 px-3"><div className="h-3 w-20 rounded shimmer" /></td>
            <td className="py-3 px-3"><div className="h-3 w-16 rounded shimmer" /></td>
            <td className="py-3 px-3"><div className="h-3 w-10 rounded shimmer" /></td>
            <td className="py-3 px-3 flex justify-end"><div className="h-3 w-14 rounded shimmer" /></td>
            <td className="py-3 ps-3 pe-1">
                <div className="h-3 w-14 rounded shimmer ms-auto" />
            </td>
        </tr>
    );
}

function ProductTable({
    products,
    onRowClick,
    selected,
    cursor,
    sort,
    onSort,
    loading,
    onToggleOnline,
}: {
    products: Product[];
    onRowClick: (p: Product) => void;
    selected: Product | null;
    cursor: number | null;
    sort: Sort;
    onSort: (k: SortKey) => void;
    loading: boolean;
    onToggleOnline: (p: Product, next: boolean) => void;
}) {
    const { t } = useTranslation();
    const { format: fmtPrice } = useTenantMoney();
    const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);

    useEffect(() => {
        if (cursor !== null) {
            rowRefs.current[cursor]?.scrollIntoView({ block: 'nearest' });
        }
    }, [cursor]);

    return (
        <table className="w-full text-sm">
            <thead>
                <tr className="border-b border-primary-border/40">
                    {COL_CONFIG.map((col) => {
                        const isSortable = !!col.sortKey;
                        const isActive   = sort.key === col.sortKey;
                        const SortIcon   = isActive && sort.dir === 'desc' ? ChevronDown : ChevronUp;

                        return (
                            <th
                                key={col.key}
                                onClick={() => isSortable && onSort(col.sortKey!)}
                                className={cn(
                                    'py-2.5 text-[11px] font-semibold uppercase tracking-widest',
                                    col.align === 'right' ? 'text-end pe-1' : 'text-start',
                                    col.key === 'product' ? 'ps-1' : 'px-3',
                                    isSortable
                                        ? 'cursor-pointer select-none'
                                        : '',
                                    isActive ? 'text-text' : 'text-muted-foreground',
                                    isSortable && !isActive ? 'hover:text-text' : ''
                                )}
                            >
                                <span className="inline-flex items-center gap-1">
                                    {t(col.labelKey)}
                                    {isSortable && (
                                        <SortIcon className={cn(
                                            'w-3 h-3 transition-opacity',
                                            isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-40'
                                        )} />
                                    )}
                                </span>
                            </th>
                        );
                    })}
                </tr>
            </thead>
            <tbody>
                {loading ? (
                    Array.from({ length: PAGE_SIZE }).map((_, i) => <SkeletonRow key={i} />)
                ) : products.length === 0 ? (
                    <tr>
                        <td colSpan={COL_CONFIG.length}>
                            <div className="empty-state py-20">
                                <Package className="w-8 h-8 text-muted-foreground/50" />
                                <p className="empty-state-title">{t('products.noProducts')}</p>
                                <p className="empty-state-body">{t('common.tryAdjustingFilters')}</p>
                            </div>
                        </td>
                    </tr>
                ) : (
                    products.map((p, i) => (
                        <tr
                            key={p.id}
                            ref={(el) => { rowRefs.current[i] = el; }}
                            onClick={() => onRowClick(p)}
                            className={cn(
                                'clickable border-b border-primary-border/40',
                                (selected?.id === p.id || cursor === i) && 'bg-muted'
                            )}
                        >
                            <td className="py-3 ps-1 pe-3">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="font-medium text-text leading-none">{p.name}</p>
                                    {p.has_options && (
                                        <span className="inline-flex items-center gap-0.5 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-primary-bg text-primary border border-primary-border">
                                            <Settings2 className="w-2.5 h-2.5" />
                                            {t('storeOptions.badge')}
                                        </span>
                                    )}
                                </div>
                                {p.sku && (
                                    <p className="text-[11px] text-muted-foreground mt-0.5">{p.sku}</p>
                                )}
                            </td>
                            <td className="py-3 px-3 text-muted-foreground">
                                {p.category?.name ?? <span className="text-border">—</span>}
                            </td>
                            <td className="py-3 px-3">
                                <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                                    <input
                                        type="checkbox"
                                        checked={!!p.is_online}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) => onToggleOnline(p, e.target.checked)}
                                        className="h-4 w-4 rounded border-primary-border bg-bg"
                                    />
                                    {p.is_online ? t('common.yes') : t('common.no')}
                                </label>
                            </td>
                            <td className="py-3 px-3 text-muted-foreground capitalize">{p.unit}</td>
                            <td className="py-3 px-3 text-end font-medium tabular-nums text-text">
                                {fmtPrice(p.price)}
                            </td>
                            <td className="py-3 ps-3 pe-1 text-end">
                                <StatusBadge active={p.is_active} />
                            </td>
                        </tr>
                    ))
                )}
            </tbody>
        </table>
    );
}

// ── Pagination ────────────────────────────────────────────────────────────────

function Pagination({
    page,
    total,
    pageSize,
    onChange,
}: {
    page: number;
    total: number;
    pageSize: number;
    onChange: (p: number) => void;
}) {
    const { t } = useTranslation();
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const from = Math.min((page - 1) * pageSize + 1, total);
    const to = Math.min(page * pageSize, total);

    return (
        <div className="flex items-center justify-between pt-3">
            <p className="text-xs text-muted-foreground">
                {total === 0 ? t('common.noResults') : t('common.showingOf', { from, to, total })}
            </p>
            <div className="flex items-center gap-1">
                <button disabled={page === 1} onClick={() => onChange(page - 1)} className="pagination-btn">
                    <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
                <span className="pagination-info px-2">{page} / {totalPages}</span>
                <button disabled={page >= totalPages} onClick={() => onChange(page + 1)} className="pagination-btn">
                    <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
            </div>
        </div>
    );
}

// ── ProductSlideOver ──────────────────────────────────────────────────────────
function ProductSlideOver({
    product,
    categories,
    onClose,
    onSaved,
}: {
    product: Product | null;
    categories: Category[];
    onClose: () => void;
    onSaved: (message: string) => void;
}) {
    const { t, i18n } = useTranslation();
    const isRtl = i18n.dir() === 'rtl';
    const open = product !== null;
    const qc = useQueryClient();
    const [tab, setTab] = useState<'details' | 'options'>('details');
    const [name, setName] = useState('');
    const [price, setPrice] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [unit, setUnit] = useState('');
    const [description, setDescription] = useState('');
    const [isOnline, setIsOnline] = useState(false);
    const [isPublished, setIsPublished] = useState(false);
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    useEffect(() => {
        if (!open || !product) return;
        setTab('details');
        setName(product.name ?? '');
        setPrice(String(product.price ?? ''));
        setCategoryId(product.category?.id ?? '');
        setUnit(product.unit ?? '');
        setDescription(product.description ?? '');
        setIsOnline(!!product.is_online);
        setIsPublished(!!product.is_published);
        setImageFile(null);
        setPreviewUrl(product.image_url ?? null);
    }, [open, product]);

    useEffect(() => {
        if (!imageFile) return;
        const objectUrl = URL.createObjectURL(imageFile);
        setPreviewUrl(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [imageFile]);

    useEffect(() => {
        if (!open) return;
        const handler = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [open, onClose]);

    const saveMutation = useMutation({
        mutationFn: async () => {
            if (!product) return;
            const fd = new FormData();
            fd.append('_method', 'PUT');
            fd.append('name', name.trim());
            fd.append('price', String(Number.parseFloat(price)));
            fd.append('category_id', categoryId);
            fd.append('unit', unit.trim());
            fd.append('description', description.trim());
            fd.append('is_online', isOnline ? '1' : '0');
            fd.append('is_published', isOnline ? '1' : '0');
            if (imageFile) fd.append('image', imageFile);
            await api.post(`/products/${product.id}`, fd, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
        },
        onSuccess: async () => {
            await invalidateResource(qc, 'products');
            onSaved(t('products.productUpdated'));
            onClose();
        },
    });

    return (
        <>
            <div
                onClick={onClose}
                className={cn(
                    'fixed inset-0 z-40 bg-black/50 transition-opacity duration-200',
                    open ? 'opacity-100' : 'opacity-0 pointer-events-none'
                )}
            />

            <div
                className={cn(
                    'fixed inset-y-0 end-0 z-50 w-[420px] bg-bg border-s border-primary-border shadow-xl',
                    'flex flex-col transition-transform duration-250 ease-in-out',
                    open ? 'translate-x-0' : isRtl ? '-translate-x-full' : 'translate-x-full'
                )}
            >
                <div className="flex items-start justify-between p-5 border-b border-primary-border/40 shrink-0">
                    <div className="min-w-0 pe-4">
                        <p className="text-sm font-semibold text-text leading-snug truncate">{product?.name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{product?.sku ?? t('products.noSku')}</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="shrink-0 w-6 h-6 flex items-center justify-center rounded-md text-muted-foreground hover:text-text hover:bg-card transition-colors"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>

                {/* Tabs */}
                {product && (
                    <div className="flex border-b border-primary-border/40 shrink-0">
                        <button
                            type="button"
                            onClick={() => setTab('details')}
                            className={cn(
                                'flex-1 py-2.5 text-xs font-semibold transition-colors',
                                tab === 'details'
                                    ? 'text-primary border-b-2 border-primary -mb-px'
                                    : 'text-muted-foreground hover:text-text'
                            )}
                        >
                            {t('storeOptions.tabs.details')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('options')}
                            className={cn(
                                'flex-1 py-2.5 text-xs font-semibold transition-colors flex items-center justify-center gap-1',
                                tab === 'options'
                                    ? 'text-primary border-b-2 border-primary -mb-px'
                                    : 'text-muted-foreground hover:text-text'
                            )}
                        >
                            <Settings2 className="w-3.5 h-3.5" />
                            {t('storeOptions.tabs.storeOptions')}
                        </button>
                    </div>
                )}

                {product && tab === 'options' && (
                    <div className="flex-1 overflow-y-auto p-5">
                        <StoreOptionsTab productId={product.id} />
                    </div>
                )}

                {product && tab === 'details' && (
                    <div className="flex-1 overflow-y-auto p-5 space-y-4">
                        <div className="space-y-1.5">
                            <label className="text-xs text-muted-foreground">{t('addProduct.labelName')}</label>
                            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-primary-border bg-bg px-3 py-2 text-sm text-text" />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs text-muted-foreground">{t('addProduct.labelPrice')}</label>
                            <input type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className="w-full rounded-md border border-primary-border bg-bg px-3 py-2 text-sm text-text" />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs text-muted-foreground">{t('addProduct.labelCategory')}</label>
                            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full rounded-md border border-primary-border bg-bg px-3 py-2 text-sm text-text">
                                <option value="">{t('addProduct.noCategory')}</option>
                                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs text-muted-foreground">{t('addProduct.labelUnit')}</label>
                            <input value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full rounded-md border border-primary-border bg-bg px-3 py-2 text-sm text-text" />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs text-muted-foreground">{t('addProduct.labelDescription')}</label>
                            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="w-full rounded-md border border-primary-border bg-bg px-3 py-2 text-sm text-text" />
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs text-muted-foreground">{t('addProduct.labelImage')}</label>
                            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setImageFile(e.target.files?.[0] ?? null)} className="w-full rounded-md border border-primary-border bg-bg px-3 py-2 text-sm text-text" />
                            <div className="h-16 w-16 rounded-md border border-primary-border bg-card overflow-hidden">
                                {previewUrl ? (
                                    <img src={previewUrl} alt="" className="h-full w-full object-cover" />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                                        <ImageIcon className="h-4 w-4" />
                                    </div>
                                )}
                            </div>
                        </div>

                        <label className="inline-flex items-center gap-2 text-sm text-text">
                            <input type="checkbox" checked={isOnline} onChange={(e) => setIsOnline(e.target.checked)} className="h-4 w-4 rounded border-primary-border bg-bg" />
                            {t('addProduct.labelShowInStore')}
                        </label>
                    </div>
                )}

                {tab === 'details' && (
                    <div className="border-t border-primary-border/40 p-4">
                        <Button type="button" size="sm" className="w-full" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                            <Save className="size-3.5" />
                            {saveMutation.isPending ? t('common.saving') : t('common.save')}
                        </Button>
                    </div>
                )}
            </div>
        </>
    );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function ProductsPage() {
    const { t } = useTranslation();
    const [filters, setFilters] = useState<Filters>({ search: '', categoryId: '', status: 'all' });
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState<Product | null>(null);
    const [cursor, setCursor] = useState<number | null>(null);
    const [sort, setSort] = useState<Sort>({ key: 'name', dir: 'asc' });
    const [addProductOpen, setAddProductOpen] = useState(false);
    const [successToast, setSuccessToast] = useState<string | null>(null);
    const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>('skip');
    const [importing, setImporting] = useState(false);
    const [importResult, setImportResult] = useState<ImportResult | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const debouncedSearch = useDebouncedValue(filters.search, 250);

    // ── API queries ────────────────────────────────────────────────────────────

    const { data: categoriesData } = useQuery<CategoriesResponse>({
        queryKey: ['categories'],
        queryFn: () => api.get('/categories').then((r) => r.data),
        staleTime: 10 * 60 * 1000,
    });

    const { data: productsData, isLoading, isError } = useQuery<ProductsResponse>({
        queryKey: ['products', debouncedSearch, filters.categoryId, filters.status],
        queryFn: () =>
            api.get('/products', {
                params: {
                    search: debouncedSearch || undefined,
                    category_id: filters.categoryId || undefined,
                    active_only: filters.status === 'active' ? true : undefined,
                    per_page: 100,
                },
            }).then((r) => r.data),
        staleTime: 2 * 60 * 1000,
        placeholderData: (prev) => prev,
    });

    const categories = categoriesData?.data ?? [];

    const toggleOnlineMutation = useMutation({
        mutationFn: async ({ productId, isOnline }: { productId: string; isOnline: boolean }) => {
            await api.put(`/products/${productId}`, {
                is_online: isOnline,
                is_published: isOnline,
            });
        },
        onMutate: async ({ productId, isOnline }) => {
            const snapshots = queryClient.getQueriesData<ProductsResponse>({ queryKey: ['products'] });
            snapshots.forEach(([key, value]) => {
                if (!value) return;
                queryClient.setQueryData<ProductsResponse>(key, {
                    ...value,
                    data: value.data.map((p) => (
                        p.id === productId ? { ...p, is_online: isOnline, is_published: isOnline } : p
                    )),
                });
            });
            return { snapshots };
        },
        onError: (_err, _vars, context) => {
            context?.snapshots?.forEach(([key, value]) => queryClient.setQueryData(key, value));
        },
        onSettled: () => {
            invalidateResource(queryClient, 'products');
        },
    });

    function handleToggleOnline(p: Product, next: boolean) {
        toggleOnlineMutation.mutate({ productId: p.id, isOnline: next });
    }

    // ── Client-side filter + sort (inactive filter, sort) ─────────────────────

    const filtered = useMemo(() => {
        const list = (productsData?.data ?? []).filter((p) => {
            if (filters.status === 'inactive' && p.is_active) return false;
            return true;
        });

        const dir = sort.dir === 'asc' ? 1 : -1;
        return [...list].sort((a, b) => {
            if (sort.key === 'name')       return a.name.localeCompare(b.name) * dir;
            if (sort.key === 'price')      return (a.price - b.price) * dir;
            if (sort.key === 'created_at') return a.created_at.localeCompare(b.created_at) * dir;
            return 0;
        });
    }, [productsData, filters.status, sort]);

    const paginated = useMemo(
        () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
        [filtered, page]
    );

    // Reset cursor when the visible rows change.
    useEffect(() => { setCursor(null); }, [paginated]);

    // Keyboard navigation.
    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            const tag = (e.target as HTMLElement).tagName;
            if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                setCursor((c) => Math.min((c ?? -1) + 1, paginated.length - 1));
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setCursor((c) => Math.max((c ?? 1) - 1, 0));
            } else if (e.key === 'Enter') {
                if (cursor !== null) setSelected(paginated[cursor]);
            } else if (e.key === 'Escape') {
                setSelected(null);
            }
        }
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [paginated, cursor]);

    function handleFilterChange(patch: Partial<Filters>) {
        setFilters((f) => ({ ...f, ...patch }));
        setPage(1);
    }

    function handleSort(key: SortKey) {
        setSort((s) => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }));
        setPage(1);
    }

    function handleRowClick(p: Product) {
        setSelected((prev) => (prev?.id === p.id ? null : p));
    }

    async function downloadProducts(template = false) {
        const response = await api.get('/export/products', {
            params: template ? { template: 1 } : undefined,
            responseType: 'blob',
        });

        const blob = new Blob([response.data], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = template ? 'products-template.xlsx' : 'products-export.xlsx';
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
            const response = await api.post('/import/products', payload, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            setImportResult(response.data?.data ?? null);
        } catch {
            setImportResult({
                created: 0,
                updated: 0,
                skipped: 0,
                failed: 1,
                errors: [t('products.importFailed')],
            });
        } finally {
            setImporting(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    }

    return (
        <>
            <div className="space-y-4">
                {/* Page header */}
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-sm font-semibold text-text">{t('products.title')}</h2>
                    <div className="flex items-center gap-2">
                        <select
                            value={duplicateMode}
                            onChange={(e) => setDuplicateMode(e.target.value as 'skip' | 'update')}
                            className="h-8 rounded-md border border-primary-border bg-bg px-2.5 text-xs text-text focus:outline-none focus:ring-1 focus:ring-ring"
                        >
                            <option value="skip">{t('products.duplicateSkip')}</option>
                            <option value="update">{t('products.duplicateUpdate')}</option>
                        </select>
                        <Button type="button" size="sm" variant="outline" onClick={() => downloadProducts(true)}>
                            {t('products.downloadTemplate')}
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => downloadProducts(false)}>
                            {t('products.exportFile')}
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={importing}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            {importing ? t('products.importing') : t('products.uploadFile')}
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            className="shrink-0"
                            onClick={() => setAddProductOpen(true)}
                        >
                            <Plus data-icon="inline-start" className="size-3.5" />
                            {t('products.addProduct')}
                        </Button>
                    </div>
                </div>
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

                {importResult && (
                    <div className="rounded-lg border border-primary-border bg-bg px-3 py-2 text-xs text-muted-foreground">
                        <p className="font-medium text-text">{t('products.importSummary')}</p>
                        <p>
                            {t('products.importCounts', {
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

                {/* Error banner */}
                {isError && (
                    <div className="flex items-center gap-2 rounded-lg border border-primary-border bg-bg px-3 py-2.5 text-xs text-muted-foreground">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        {t('products.loadError')}
                    </div>
                )}

                {/* Filters */}
                <FilterBar
                    filters={filters}
                    onChange={handleFilterChange}
                    categories={categories}
                    total={filtered.length}
                />

                {/* Table card */}
                <div className="rounded-xl border border-primary-border bg-card">
                    <div className="px-4 pt-1">
                        <ProductTable
                            products={paginated}
                            onRowClick={handleRowClick}
                            selected={selected}
                            cursor={cursor}
                            sort={sort}
                            onSort={handleSort}
                            loading={isLoading}
                            onToggleOnline={handleToggleOnline}
                        />
                    </div>
                    <div className="px-4 pb-4">
                        <Pagination
                            page={page}
                            total={filtered.length}
                            pageSize={PAGE_SIZE}
                            onChange={setPage}
                        />
                    </div>
                </div>
            </div>

            {/* Slide-over */}
            <ProductSlideOver
                product={selected}
                categories={categories}
                onClose={() => setSelected(null)}
                onSaved={(message) => {
                    setSuccessToast(message);
                    window.setTimeout(() => setSuccessToast(null), 3200);
                }}
            />

            <AddProductModal
                open={addProductOpen}
                onOpenChange={setAddProductOpen}
                categories={categories}
                onCreated={() => {
                    setSuccessToast(t('products.productCreated'));
                    window.setTimeout(() => setSuccessToast(null), 3200);
                }}
            />

            {successToast && (
                <div
                    role="status"
                    className="fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-lg border border-primary-border bg-bg px-4 py-2.5 text-sm font-medium text-text shadow-lg"
                >
                    {successToast}
                </div>
            )}
        </>
    );
}
