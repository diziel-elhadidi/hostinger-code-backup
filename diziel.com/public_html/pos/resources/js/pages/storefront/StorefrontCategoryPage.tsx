import { Link, useOutletContext, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import storefrontApi from '@/services/storefrontApi';
import { StorefrontProductCard } from './components/StorefrontProductCard';
import { useStorefrontCartStore, buildCartKey } from '@/stores/storefrontCartStore';

interface Product {
    id: string;
    name: string;
    price: number;
    image: string | null;
    images: { id: string; url: string; alt: string | null }[];
    unit: string;
    category: { id: string; name: string } | null;
}

export default function StorefrontCategoryPage() {
    const { t, i18n } = useTranslation();
    const { vendorSlug, id } = useParams<{ vendorSlug: string; id: string }>();
    const { vendor } = useOutletContext<{ vendor: { currency: string } | undefined }>();
    const addItem = useStorefrontCartStore((s) => s.addItem);

    const productsQ = useQuery({
        queryKey: ['sf-category-products', vendorSlug, id],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/products`, {
                params: { category_id: id, per_page: 40 },
            }).then((r) => r.data),
        enabled: !!vendorSlug && !!id,
        staleTime: 30_000,
    });

    const products: Product[] = productsQ.data?.data ?? [];
    const title = products[0]?.category?.name ?? t('storefront.category.title');
    const isRtl = i18n.dir() === 'rtl';

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <Link to={`/store/${vendorSlug}/products`} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-text">
                <ArrowLeft className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} /> {t('storefront.category.backToProducts')}
            </Link>

            <div className="mt-4 mb-7">
                <h1 className="text-2xl font-bold text-text">{title}</h1>
                <p className="text-sm text-muted-foreground mt-1">{t('storefront.category.items', { count: products.length })}</p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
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
        </div>
    );
}
