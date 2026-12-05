import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Plus } from 'lucide-react';
import { formatPrice } from '@/pages/storefront/components/StorefrontProductCard';

interface Product {
    id: string;
    name: string;
    price: number;
    old_price?: number;
    image: string | null;
    images: { id: string; url: string; alt: string | null }[];
    category?: { id: string; name: string } | null;
}

interface Props {
    product: Product;
    currency: string;
    vendorSlug: string;
    onAdd?: () => void;
}

export default function UomoProductCard({ product, currency, vendorSlug, onAdd }: Props) {
    const [hovered, setHovered] = useState(false);
    const [added, setAdded] = useState(false);

    const imgSrc = product.images?.[0]?.url ?? product.image;
    const hasDiscount = product.old_price != null && product.old_price > product.price;

    function handleAdd(e: React.MouseEvent) {
        e.preventDefault();
        e.stopPropagation();
        onAdd?.();
        setAdded(true);
        setTimeout(() => setAdded(false), 1400);
    }

    return (
        <Link
            to={`/store/${vendorSlug}/products/${product.id}`}
            className="group block"
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
        >
            {/* Image block */}
            <div className="relative overflow-hidden bg-primary-bg aspect-[3/4]">
                {imgSrc ? (
                    <img
                        src={imgSrc}
                        alt={product.name}
                        loading="lazy"
                        decoding="async"
                        className={`h-full w-full object-cover transition-transform duration-700 ease-out ${
                            hovered ? 'scale-105' : 'scale-100'
                        }`}
                    />
                ) : (
                    <div className="h-full w-full flex items-center justify-center">
                        <ShoppingCart className="h-8 w-8 text-muted-foreground opacity-20" />
                    </div>
                )}

                {/* Discount badge */}
                {hasDiscount && (
                    <span className="absolute top-3 left-3 bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-wider px-2 py-0.5">
                        Sale
                    </span>
                )}

                {/* Slide-up add button */}
                <div
                    className={`absolute inset-x-0 bottom-0 transition-transform duration-300 ease-out ${
                        hovered ? 'translate-y-0' : 'translate-y-full'
                    }`}
                >
                    <button
                        type="button"
                        onClick={handleAdd}
                        className={`w-full flex items-center justify-center gap-2 py-3 text-xs font-bold uppercase tracking-[0.12em] transition-colors duration-200 ${
                            added
                                ? 'bg-green-600 text-white'
                                : 'bg-text text-bg hover:bg-primary hover:text-primary-foreground'
                        }`}
                    >
                        <Plus className="h-3.5 w-3.5" />
                        {added ? 'Added' : 'Add to Cart'}
                    </button>
                </div>
            </div>

            {/* Info */}
            <div className="pt-3 pb-1 space-y-0.5">
                {product.category && (
                    <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground font-medium">
                        {product.category.name}
                    </p>
                )}
                <p className="text-sm font-medium text-text leading-snug line-clamp-2">
                    {product.name}
                </p>
                <div className="flex items-center gap-2 pt-0.5">
                    <span className="text-sm font-semibold text-text">
                        {formatPrice(product.price, currency)}
                    </span>
                    {hasDiscount && (
                        <span className="text-xs text-muted-foreground line-through">
                            {formatPrice(product.old_price!, currency)}
                        </span>
                    )}
                </div>
            </div>
        </Link>
    );
}
