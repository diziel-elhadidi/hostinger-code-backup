import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Package } from 'lucide-react';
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
    is_featured?: boolean;
}

interface Category {
    id: string;
    name: string;
}

export default function UomoHomePage() {
    const { vendorSlug } = useParams<{ vendorSlug: string }>();
    const { vendor, theme } = useStorefrontTheme();
    const addItem = useStorefrontCartStore((s) => s.addItem);
    const brandName = vendor?.display_name ?? vendor?.name ?? 'Store';

    const { data: productsData } = useQuery({
        queryKey: ['sf-products-home', vendorSlug],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/products`, { params: { per_page: 12 } }).then((r) => r.data),
        enabled: !!vendorSlug,
        staleTime: 60_000,
    });

    const { data: categoriesData } = useQuery({
        queryKey: ['sf-cats', vendorSlug],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/categories`).then((r) => r.data.data),
        enabled: !!vendorSlug,
        staleTime: 60_000,
    });

    const products: Product[] = productsData?.data ?? [];
    const categories: Category[] = categoriesData ?? [];
    const featured = products.filter((p) => p.is_featured).slice(0, 8);
    const grid = featured.length > 0 ? featured : products.slice(0, 8);
    const base = `/store/${vendorSlug}`;

    if (theme === 'uomo-home-5') {
        return (
            <UomoHomeFivePage
                base={base}
                brandName={brandName}
                categories={categories}
                grid={grid}
                products={products}
                vendorSlug={vendorSlug}
                currency={vendor?.currency ?? 'USD'}
                onAdd={addItem}
            />
        );
    }
    return (
        <div>
            {/* ── Hero ────────────────────────────────────────────────────── */}
            <section className="relative overflow-hidden bg-primary-bg" style={{ minHeight: '72vh' }}>
                {vendor?.logo_url && (
                    <div
                        className="absolute inset-0 opacity-[0.06]"
                        style={{
                            backgroundImage: `url(${vendor.logo_url})`,
                            backgroundSize: '40%',
                            backgroundPosition: 'center right',
                            backgroundRepeat: 'no-repeat',
                        }}
                    />
                )}
                <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 flex items-center" style={{ minHeight: '72vh' }}>
                    <div className="max-w-2xl py-20">
                        <p className="uomo-section-label mb-6 text-primary">New Collection</p>
                        <h1 className="uomo-brand text-5xl sm:text-7xl lg:text-8xl text-text leading-[0.95] mb-8">
                            {brandName}
                        </h1>
                        <p className="text-base sm:text-lg text-muted-foreground leading-relaxed mb-10 max-w-md">
                            Discover the finest selection. Curated for those who value quality, elegance, and timeless style.
                        </p>
                        <div className="flex flex-wrap items-center gap-4">
                            <Link
                                to={`${base}/products`}
                                className="inline-flex items-center gap-2.5 bg-text text-bg px-8 py-3.5 text-sm font-bold uppercase tracking-[0.1em] transition-colors duration-200 hover:bg-primary hover:text-primary-foreground"
                            >
                                Shop Now <ArrowRight className="h-4 w-4" />
                            </Link>
                            <Link
                                to={`${base}/about`}
                                className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground border-b border-muted-foreground pb-0.5 transition-colors duration-200 hover:text-text hover:border-text"
                            >
                                Our Story
                            </Link>
                        </div>
                    </div>
                </div>
            </section>

            {/* ── Categories strip ────────────────────────────────────────── */}
            {categories.length > 0 && (
                <section className="border-t border-b border-primary-border">
                    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-5 flex items-center gap-2 overflow-x-auto scrollbar-none">
                        <Link
                            to={`${base}/products`}
                            className="shrink-0 uomo-section-label text-muted-foreground hover:text-primary transition-colors duration-200 px-4 py-1.5 border border-transparent hover:border-primary-border"
                        >
                            All
                        </Link>
                        {categories.map((cat) => (
                            <Link
                                key={cat.id}
                                to={`${base}/category/${cat.id}`}
                                className="shrink-0 uomo-section-label text-muted-foreground hover:text-primary transition-colors duration-200 px-4 py-1.5 border border-transparent hover:border-primary-border whitespace-nowrap"
                            >
                                {cat.name}
                            </Link>
                        ))}
                    </div>
                </section>
            )}

            {/* ── Product grid ────────────────────────────────────────────── */}
            <section className="max-w-7xl mx-auto px-6 sm:px-10 py-16">
                <div className="flex items-end justify-between mb-10">
                    <div>
                        <p className="uomo-section-label mb-2 text-muted-foreground">Featured</p>
                        <h2 className="uomo-brand text-3xl sm:text-4xl text-text">New Arrivals</h2>
                    </div>
                    <Link
                        to={`${base}/products`}
                        className="hidden sm:inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-text transition-colors duration-200"
                    >
                        View All <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                </div>

                {grid.length === 0 ? (
                    <div className="py-24 text-center">
                        <Package className="h-10 w-10 mx-auto mb-4 text-muted-foreground opacity-30" />
                        <p className="text-muted-foreground">No products yet.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
                        {grid.map((p) => (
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
                )}

                <div className="mt-14 text-center sm:hidden">
                    <Link
                        to={`${base}/products`}
                        className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-text transition-colors duration-200 border-b border-muted-foreground pb-0.5"
                    >
                        View All Products <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                </div>
            </section>

            {/* ── Editorial strip ─────────────────────────────────────────── */}
            <section
                className="py-20 px-6 sm:px-10 text-center"
                style={{ background: 'var(--primary-bg)' }}
            >
                <p className="uomo-section-label mb-4 text-primary">Our Promise</p>
                <h2 className="uomo-brand text-4xl sm:text-5xl text-text mb-5 max-w-xl mx-auto leading-tight">
                    Quality You Can Feel
                </h2>
                <p className="text-muted-foreground max-w-md mx-auto mb-8 leading-relaxed">
                    Every product is carefully selected and verified. We stand behind what we sell — always.
                </p>
                <Link
                    to={`${base}/about`}
                    className="inline-flex items-center gap-2 text-sm font-medium text-text border-b border-text pb-0.5 transition-colors duration-200 hover:text-primary hover:border-primary"
                >
                    Learn More <ArrowRight className="h-3.5 w-3.5" />
                </Link>
            </section>
        </div>
    );
}

interface UomoHomeFiveProps {
    base: string;
    brandName: string;
    categories: Category[];
    grid: Product[];
    products: Product[];
    vendorSlug?: string;
    currency: string;
    onAdd: ReturnType<typeof useStorefrontCartStore>['addItem'];
}

function UomoHomeFivePage({
    base,
    brandName,
    categories,
    grid,
    products,
    vendorSlug,
    currency,
    onAdd,
}: UomoHomeFiveProps) {
    const heroImage = products[0]?.images?.[0]?.url ?? products[0]?.image ?? null;
    const topCategories = categories.slice(0, 8);
    const collection = grid.slice(0, 10);
    const deal = products.slice(0, 6);

    return (
        <div>
            <section
                className="relative min-h-[74vh] overflow-hidden text-white"
                style={{
                    backgroundImage: heroImage
                        ? `linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.5)), url(${heroImage})`
                        : 'linear-gradient(130deg, #0f172a, #1f2937)',
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                }}
            >
                <div className="mx-auto flex min-h-[74vh] max-w-7xl items-center px-6 sm:px-10">
                    <div className="max-w-2xl">
                        <h1 className="uomo-brand text-5xl leading-[0.95] sm:text-7xl">
                            Better Things In a Better Way
                        </h1>
                        <div className="mt-8 flex flex-wrap gap-4">
                            <Link to={`${base}/products`} className="border border-white px-6 py-3 text-xs font-semibold uppercase tracking-[0.16em] hover:bg-white hover:text-black transition-colors">
                                Shop Men
                            </Link>
                            <Link to={`${base}/products`} className="border border-white px-6 py-3 text-xs font-semibold uppercase tracking-[0.16em] hover:bg-white hover:text-black transition-colors">
                                Shop Women
                            </Link>
                        </div>
                    </div>
                </div>
            </section>

            {topCategories.length > 0 && (
                <section className="mx-auto max-w-7xl px-6 py-14 sm:px-10">
                    <h2 className="uomo-brand mb-8 text-3xl text-text sm:text-4xl">Top Categories</h2>
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                        {topCategories.map((cat) => (
                            <Link
                                key={cat.id}
                                to={`${base}/category/${cat.id}`}
                                className="border border-primary-border bg-card px-4 py-6 text-center text-sm font-medium uppercase tracking-[0.12em] text-text transition-colors hover:border-primary hover:text-primary"
                            >
                                {cat.name}
                            </Link>
                        ))}
                    </div>
                </section>
            )}

            {collection.length > 0 && (
                <section className="mx-auto max-w-7xl px-6 py-6 sm:px-10">
                    <div className="mb-8 flex items-center justify-between">
                        <h2 className="uomo-brand text-3xl text-text sm:text-4xl">Our Top Collection</h2>
                        <Link to={`${base}/products`} className="text-xs uppercase tracking-[0.16em] text-muted-foreground hover:text-text">
                            View All
                        </Link>
                    </div>
                    <div className="grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
                        {collection.map((p) => (
                            <UomoProductCard
                                key={p.id}
                                product={p}
                                currency={currency}
                                vendorSlug={vendorSlug!}
                                onAdd={() => onAdd(vendorSlug!, {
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
                </section>
            )}

            {deal.length > 0 && (
                <section className="mx-auto max-w-7xl px-6 py-14 sm:px-10">
                    <div className="mb-6 border-s-2 border-primary ps-4">
                        <p className="uomo-section-label text-primary">Deal Of The Week</p>
                        <h3 className="uomo-brand mt-1 text-3xl text-text">Up to 60% Off</h3>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {deal.map((p) => (
                            <Link
                                key={p.id}
                                to={`${base}/products/${p.id}`}
                                className="flex items-center gap-4 border border-primary-border bg-card p-4 hover:border-primary transition-colors"
                            >
                                <div className="h-20 w-20 shrink-0 overflow-hidden bg-primary-bg">
                                    {(p.images[0]?.url || p.image) && (
                                        <img src={p.images[0]?.url ?? p.image ?? ''} alt={p.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-medium text-text">{p.name}</p>
                                    <p className="mt-1 text-sm text-primary">{new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(p.price)}</p>
                                </div>
                            </Link>
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
}
