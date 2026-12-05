import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Package, ChevronLeft, ChevronRight } from 'lucide-react';
import storefrontApi from '@/services/storefrontApi';
import { useStorefrontTheme } from '@/storefront/ThemeContext';
import { useStorefrontCartStore, buildCartKey } from '@/stores/storefrontCartStore';
import UomoProductCard from './ThemeProductCard';

interface Product {
    id: string;
    name: string;
    price: number;
    old_price?: number;
    image: string | null;
    images: { id: string; url: string; alt: string | null }[];
    category: { id: string; name: string } | null;
}

export default function UomoProductsPage() {
    const { vendorSlug } = useParams<{ vendorSlug: string }>();
    const { vendor } = useStorefrontTheme();
    const addItem = useStorefrontCartStore((s) => s.addItem);

    const [search, setSearch] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [page, setPage] = useState(1);

    const catsQ = useQuery({
        queryKey: ['sf-cats', vendorSlug],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/categories`).then((r) => r.data.data),
        enabled: !!vendorSlug,
        staleTime: 60_000,
    });
    const cats: { id: string; name: string }[] = catsQ.data ?? [];

    const productsQ = useQuery({
        queryKey: ['sf-products', vendorSlug, search, categoryId, page],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/products`, {
                params: { search: search || undefined, category_id: categoryId || undefined, page, per_page: 24 },
            }).then((r) => r.data),
        enabled: !!vendorSlug,
        staleTime: 30_000,
    });

    const products: Product[] = productsQ.data?.data ?? [];
    const meta = productsQ.data?.meta;

    return (
        <div className="max-w-7xl mx-auto px-6 sm:px-10">
            {/* ── Page header ── */}
            <div className="py-12 border-b border-primary-border">
                <p className="uomo-section-label mb-2 text-muted-foreground">Collection</p>
                <h1 className="uomo-brand text-4xl sm:text-5xl text-text">All Products</h1>
                {meta?.total != null && (
                    <p className="mt-3 text-sm text-muted-foreground">{meta.total} items</p>
                )}
            </div>

            {/* ── Filters ── */}
            <div className="py-6 flex flex-wrap items-center gap-3 border-b border-primary-border">
                {/* Search */}
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                        placeholder="Search products..."
                        className="w-full ps-9 pe-4 py-2.5 border border-primary-border bg-bg text-text text-sm placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors duration-200"
                    />
                </div>

                {/* Category tabs */}
                {cats.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap">
                        <button
                            onClick={() => { setCategoryId(''); setPage(1); }}
                            className={`uomo-section-label px-4 py-2 border transition-colors duration-200 ${
                                categoryId === ''
                                    ? 'border-text bg-text text-bg'
                                    : 'border-primary-border text-muted-foreground hover:text-text hover:border-text'
                            }`}
                        >
                            All
                        </button>
                        {cats.map((c) => (
                            <button
                                key={c.id}
                                onClick={() => { setCategoryId(c.id); setPage(1); }}
                                className={`uomo-section-label px-4 py-2 border transition-colors duration-200 ${
                                    categoryId === c.id
                                        ? 'border-text bg-text text-bg'
                                        : 'border-primary-border text-muted-foreground hover:text-text hover:border-text'
                                }`}
                            >
                                {c.name}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* ── Grid ── */}
            <div className="py-10">
                {productsQ.isLoading ? (
                    <div className="grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
                        {Array.from({ length: 8 }).map((_, i) => (
                            <div key={i}>
                                <div className="aspect-[3/4] bg-primary-bg animate-pulse" />
                                <div className="mt-3 space-y-2">
                                    <div className="h-2.5 bg-primary-bg animate-pulse w-1/4" />
                                    <div className="h-4 bg-primary-bg animate-pulse" />
                                    <div className="h-4 bg-primary-bg animate-pulse w-1/3" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : products.length === 0 ? (
                    <div className="py-32 text-center">
                        <Package className="h-10 w-10 mx-auto mb-4 text-muted-foreground opacity-30" />
                        <p className="font-semibold text-text mb-1">No products found</p>
                        <p className="text-sm text-muted-foreground">Try adjusting your search or filters.</p>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
                            {products.map((p) => (
                                <UomoProductCard
                                    key={p.id}
                                    product={p}
                                    currency={vendor?.currency ?? 'USD'}
                                    vendorSlug={vendorSlug!}
                                    onAdd={() => addItem(vendorSlug!, {
                                        cart_key: buildCartKey(p.id, [], null),
                                        product_id: p.id,
                                        name: p.name,
                                        price: p.price,
                                        image: p.images[0]?.url ?? p.image,
                                        options: [],
                                        option_value_ids: [],
                                        variant_id: null,
                                    })}
                                />
                            ))}
                        </div>

                        {meta && meta.last_page > 1 && (
                            <div className="flex items-center justify-center gap-4 mt-16">
                                <button
                                    disabled={page === 1}
                                    onClick={() => setPage((p) => p - 1)}
                                    className="flex items-center gap-2 px-5 py-2.5 border border-primary-border text-sm text-text hover:border-text transition-colors duration-200 disabled:opacity-30 disabled:cursor-not-allowed"
                                >
                                    <ChevronLeft className="w-4 h-4" /> Previous
                                </button>
                                <span className="uomo-section-label text-muted-foreground">
                                    {meta.current_page} / {meta.last_page}
                                </span>
                                <button
                                    disabled={page === meta.last_page}
                                    onClick={() => setPage((p) => p + 1)}
                                    className="flex items-center gap-2 px-5 py-2.5 border border-primary-border text-sm text-text hover:border-text transition-colors duration-200 disabled:opacity-30 disabled:cursor-not-allowed"
                                >
                                    Next <ChevronRight className="w-4 h-4" />
                                </button>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
