import { Star } from 'lucide-react';

interface Props {
    rating: number; // 0–5, supports .5 increments
    size?: 'sm' | 'md';
}

export function StarRating({ rating, size = 'sm' }: Props) {
    const sz = size === 'md' ? 'h-4 w-4' : 'h-3 w-3';
    return (
        <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((i) => {
                const filled = i <= Math.floor(rating);
                const half = !filled && i - 0.5 <= rating;
                return (
                    <span key={i} className="relative inline-flex">
                        {/* Empty star base */}
                        <Star className={`${sz} text-muted-foreground opacity-30`} />
                        {/* Filled overlay */}
                        {(filled || half) && (
                            <span
                                className="absolute inset-0 overflow-hidden"
                                style={{ width: filled ? '100%' : '50%' }}
                            >
                                <Star className={`${sz} fill-primary text-primary`} />
                            </span>
                        )}
                    </span>
                );
            })}
        </div>
    );
}

/** Deterministic pseudo-rating from product ID — always same result per product. */
export function pseudoRating(id: string): number {
    let h = 5381;
    for (let i = 0; i < id.length; i++) {
        h = (((h << 5) + h) ^ id.charCodeAt(i)) | 0;
    }
    // Distribution: mostly 4–4.5, occasionally 3.5 or 5
    return [3.5, 4.0, 4.0, 4.0, 4.5, 4.5, 4.5, 5.0][Math.abs(h) % 8];
}
