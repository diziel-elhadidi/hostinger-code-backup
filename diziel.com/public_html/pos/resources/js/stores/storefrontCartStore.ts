import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface SelectedOption {
    option_id: string;
    option_name: string;
    value_id: string;
    value: string;
    price_delta: number;
}

export interface StorefrontCartItem {
    cart_key: string;         // product_id + sorted value ids → unique line per option combo
    product_id: string;
    name: string;
    price: number;            // base price + sum(price_delta)
    image: string | null;
    quantity: number;
    options: SelectedOption[];         // human-readable labels for display
    option_value_ids: string[];        // raw IDs sent to backend
    variant_id: string | null;
}

interface StorefrontCartState {
    vendorSlug: string | null;
    items: StorefrontCartItem[];

    addItem: (vendorSlug: string, item: Omit<StorefrontCartItem, 'quantity'>) => void;
    removeItem: (cartKey: string) => void;
    updateQty: (cartKey: string, qty: number) => void;
    clearCart: () => void;
    total: () => number;
    itemCount: () => number;
}

export function buildCartKey(productId: string, optionValueIds: string[], variantId: string | null): string {
    const sorted = [...optionValueIds].sort().join('|');
    return [productId, sorted, variantId ?? ''].join('::');
}

export const useStorefrontCartStore = create<StorefrontCartState>()(
    persist(
        (set, get) => ({
            vendorSlug: null,
            items: [],

            addItem: (vendorSlug, item) =>
                set((state) => {
                    const base = state.vendorSlug !== vendorSlug
                        ? { vendorSlug, items: [] as StorefrontCartItem[] }
                        : { vendorSlug: state.vendorSlug, items: state.items };

                    const existing = base.items.find((i) => i.cart_key === item.cart_key);
                    if (existing) {
                        return {
                            ...base,
                            items: base.items.map((i) =>
                                i.cart_key === item.cart_key
                                    ? { ...i, quantity: i.quantity + 1 }
                                    : i
                            ),
                        };
                    }
                    return { ...base, items: [...base.items, { ...item, quantity: 1 }] };
                }),

            removeItem: (cartKey) =>
                set((state) => ({
                    items: state.items.filter((i) => i.cart_key !== cartKey),
                })),

            updateQty: (cartKey, qty) =>
                set((state) => ({
                    items: qty <= 0
                        ? state.items.filter((i) => i.cart_key !== cartKey)
                        : state.items.map((i) =>
                              i.cart_key === cartKey ? { ...i, quantity: qty } : i
                          ),
                })),

            clearCart: () => set({ items: [], vendorSlug: null }),
            total: () => get().items.reduce((sum, i) => sum + i.price * i.quantity, 0),
            itemCount: () => get().items.reduce((sum, i) => sum + i.quantity, 0),
        }),
        { name: 'storefront-cart' }
    )
);
