import { create } from 'zustand';

export interface CartItem {
    product_id: string;
    product_name: string;
    sku: string;
    price: number;
    quantity: number;
    discount: number;
    total: number;
}

interface CartState {
    items: CartItem[];
    customerId: string | null;
    customerName: string | null;
    customerPhone: string | null;
    discountType: 'flat' | 'percent';
    discountValue: number;
    note: string;

    addItem: (item: Omit<CartItem, 'quantity' | 'total'>) => void;
    updateQty: (productId: string, qty: number) => void;
    removeItem: (productId: string) => void;
    setCustomer: (id: string | null, name: string | null, phone?: string | null) => void;
    setDiscount: (type: 'flat' | 'percent', value: number) => void;
    setNote: (note: string) => void;
    setItems: (items: CartItem[]) => void;
    clearCart: () => void;

    subtotal: () => number;
    discountAmount: () => number;
    taxAmount: (rate?: number) => number;
    total: (taxRate?: number) => number;
}

export const useCartStore = create<CartState>()((set, get) => ({
    items: [],
    customerId: null,
    customerName: null,
    customerPhone: null,
    discountType: 'flat',
    discountValue: 0,
    note: '',

    addItem: (item) =>
        set((s) => {
            const existing = s.items.find((i) => i.product_id === item.product_id);
            if (existing) {
                return {
                    items: s.items.map((i) =>
                        i.product_id === item.product_id
                            ? { ...i, quantity: i.quantity + 1, total: (i.quantity + 1) * i.price }
                            : i
                    ),
                };
            }
            return {
                items: [...s.items, { ...item, quantity: 1, total: item.price }],
            };
        }),

    updateQty: (productId, qty) =>
        set((s) => ({
            items:
                qty <= 0
                    ? s.items.filter((i) => i.product_id !== productId)
                    : s.items.map((i) =>
                          i.product_id === productId
                              ? { ...i, quantity: qty, total: qty * i.price }
                              : i
                      ),
        })),

    removeItem: (productId) =>
        set((s) => ({ items: s.items.filter((i) => i.product_id !== productId) })),

    setCustomer: (id, name, phone = null) => set({ customerId: id, customerName: name, customerPhone: phone ?? null }),
    setDiscount: (type, value) => set({ discountType: type, discountValue: value }),
    setNote: (note) => set({ note }),
    setItems: (items) => set({ items }),

    clearCart: () =>
        set({ items: [], customerId: null, customerName: null, customerPhone: null, discountType: 'flat', discountValue: 0, note: '' }),

    subtotal: () => get().items.reduce((acc, i) => acc + i.total, 0),

    discountAmount: () => {
        const { subtotal, discountType, discountValue } = get();
        const sub = subtotal();
        return discountType === 'percent'
            ? Math.min((sub * discountValue) / 100, sub)
            : Math.min(discountValue, sub);
    },

    taxAmount: (rate = 0.15) => {
        const { subtotal, discountAmount } = get();
        return Math.round((subtotal() - discountAmount()) * rate * 100) / 100;
    },

    total: (taxRate = 0.15) => {
        const { subtotal, discountAmount, taxAmount } = get();
        return Math.round((subtotal() - discountAmount() + taxAmount(taxRate)) * 100) / 100;
    },
}));
