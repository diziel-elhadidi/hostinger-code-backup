import { useState } from 'react';
import useDebouncedValue from '@/hooks/useDebouncedValue';
import { useParams, useOutletContext } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, SlidersHorizontal, ChevronLeft, ChevronRight, Package } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import storefrontApi from '@/services/storefrontApi';
import { useStorefrontCartStore, buildCartKey } from '@/stores/storefrontCartStore';
import { StorefrontProductCard } from './components/StorefrontProductCard';
import { useStorefrontTheme } from '@/storefront/ThemeContext';

interface Product {
    id: string;
    name: string;
    price: number;
    image: string | null;
    images: { id: string; url: string; alt: string | null }[];
    unit: string;
    category: { id: string; name: string } | null;
}

export default function StorefrontProductsPage() {
    const { t, i18n } = useTranslation();
    const { vendorSlug } = useParams<{ vendorSlug: string }>();
    const { vendor } = useOutletContext<{ vendor: { name: string; currency: string } | undefined }>();
    const addItem = useStorefrontCartStore((s) => s.addItem);
    const { components } = useStorefrontTheme();
    if (components?.ProductsPage) return <components.ProductsPage />;

    const [search, setSearch] = useState('');
    const debouncedSearch = useDebouncedValue(search);
    const [categoryId, setCategoryId] = useState('');
    const [page, setPage] = useState(1);

    const catsQ = useQuery({
        queryKey: ['sf-cats', vendorSlug],
        queryFn: () => storefrontApi.get(`/store/${vendorSlug}/categories`).then((r) => r.data.data),
        enabled: !!vendorSlug,
        staleTime: 60_000,
    });
    const cats: { id: string; name: string }[] = catsQ.data ?? [];

    const productsQ = useQuery({
        queryKey: ['sf-products', vendorSlug, debouncedSearch, categoryId, page],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/products`, {
                params: { search: debouncedSearch || undefined, category_id: categoryId || undefined, page, per_page: 24 },
            }).then((r) => r.data),
        enabled: !!vendorSlug,
        staleTime: 30_000,
        placeholderData: (prev: any) => prev,
    });

    const products: Product[] = productsQ.data?.data ?? [];
    const meta = productsQ.data?.meta;
    const isRtl = i18n.dir() === 'rtl';

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <div className="mb-7">
                <h1 className="text-2xl font-bold text-text">{t('storefront.products.title')}</h1>
                {meta?.total != null && (
                    <p className="text-sm text-muted-foreground mt-1">{t('storefront.products.itemsAvailable', { count: meta.total })}</p>
                )}
            </div>

            {/* ── Filters ── */}
            <div className="mb-7 flex flex-wrap gap-3">
                {/* Search */}
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                        placeholder={t('storefront.products.searchPlaceholder')}
                        className="w-full ps-9 pe-4 py-2.5 rounded-xl border border-primary-border bg-card text-text text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 transition-all duration-200"
                    />
                </div>

                {/* Category chips */}
                {cats.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            onClick={() => { setCategoryId(''); setPage(1); }}
                            className={`rounded-full border px-4 py-2 text-sm font-medium transition-all duration-200 ${
                                categoryId === ''
                                    ? 'border-primary-border bg-primary text-primary-foreground'
                                    : 'border-primary-border bg-bg text-muted-foreground hover:bg-primary-bg'
                            }`}
                        >
                            {t('storefront.products.all')}
                        </button>
                        {cats.map((c) => (
                            <button
                                key={c.id}
                                onClick={() => { setCategoryId(c.id); setPage(1); }}
                                className={`rounded-full border px-4 py-2 text-sm font-medium transition-all duration-200 ${
                                    categoryId === c.id
                                        ? 'border-primary-border bg-primary text-primary-foreground'
                                        : 'border-primary-border bg-bg text-muted-foreground hover:bg-primary-bg'
                                }`}
                            >
                                {c.name}
                            </button>
                        ))}
                    </div>
                )}

                {/* Fallback select for many categories */}
                {cats.length > 6 && (
                    <div className="relative">
                        <SlidersHorizontal className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                        <select
                            value={categoryId}
                            onChange={(e) => { setCategoryId(e.target.value); setPage(1); }}
                            className="ps-9 pe-4 py-2.5 rounded-xl border border-primary-border bg-card text-text text-sm focus:outline-none appearance-none transition-all duration-200"
                        >
                            <option value="">{t('storefront.products.allCategories')}</option>
                            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </div>
                )}
            </div>

            {/* ── Grid ── */}
            {productsQ.isLoading ? (
                <div className="grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4">
                    {Array.from({ length: 8 }).map((_, i) => (
                        <div key={i} className="rounded-2xl overflow-hidden border border-primary-border bg-card">
                            <div className="aspect-[4/5] bg-primary-bg animate-pulse" />
                            <div className="p-4 space-y-2">
                                <div className="h-2.5 bg-primary-bg rounded-full animate-pulse w-1/4" />
                                <div className="h-4 bg-primary-bg rounded-lg animate-pulse" />
                                <div className="h-4 bg-primary-bg rounded-lg animate-pulse w-3/4" />
                                <div className="h-5 bg-primary-bg rounded-lg animate-pulse w-1/3 mt-3" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : products.length === 0 ? (
                <div className="py-24 text-center">
                    <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-primary-border bg-card">
                        <Package className="h-8 w-8 text-muted-foreground" />
                    </div>
                    <p className="mb-1 text-lg font-semibold text-text">{t('storefront.products.emptyTitle')}</p>
                    <p className="text-sm text-muted-foreground">{t('storefront.products.emptyDescription')}</p>
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4">
                        {products.map((p, idx) => (
                            <StorefrontProductCard
                                key={p.id}
                                product={p}
                                currency={vendor?.currency ?? 'USD'}
                                vendorSlug={vendorSlug!}
                                badge={idx === 0 ? 'BEST SELLER' : idx === 1 ? 'NEW' : undefined}
                                stockLabel={idx % 5 === 0 ? 'Low stock' : 'In stock'}
                                onAdd={() => addItem(vendorSlug!, {
                                    cart_key:         buildCartKey(p.id, [], null),
                                    product_id:       p.id,
                                    name:             p.name,
                                    price:            p.price,
                                    image:            p.images[0]?.url ?? p.image,
                                    options:          [],
                                    option_value_ids: [],
                                    variant_id:       null,
                                })}
                            />
                        ))}
                    </div>

                    {/* Pagination */}
                    {meta && meta.last_page > 1 && (
                        <div className="flex items-center justify-center gap-3 mt-12">
                            <button
                                disabled={page === 1}
                                onClick={() => setPage((p) => p - 1)}
                                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-primary-border bg-card text-sm font-medium text-text hover:border-primary hover:bg-primary-bg transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />} {t('storefront.products.previous')}
                            </button>
                            <span className="text-sm text-muted-foreground px-2">
                                {meta.current_page} / {meta.last_page}
                            </span>
                            <button
                                disabled={page === meta.last_page}
                                onClick={() => setPage((p) => p + 1)}
                                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-primary-border bg-card text-sm font-medium text-text hover:border-primary hover:bg-primary-bg transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                {t('storefront.products.next')} {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
