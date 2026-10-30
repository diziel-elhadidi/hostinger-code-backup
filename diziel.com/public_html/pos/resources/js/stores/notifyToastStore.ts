import { create } from 'zustand';

export type OrderToastPayload = {
    id: string;
    message: string;
    orderId?: string;
};

type State = {
    toasts: OrderToastPayload[];
    push: (t: Omit<OrderToastPayload, 'id'>) => void;
    dismiss: (id: string) => void;
};

export const useNotifyToastStore = create<State>((set) => ({
    toasts: [],
    push: (t) =>
        set((s) => ({
            toasts: [...s.toasts, { ...t, id: crypto.randomUUID() }],
        })),
    dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));
