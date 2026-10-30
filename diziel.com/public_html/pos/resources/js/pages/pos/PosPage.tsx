import { useState, useRef, useEffect, useCallback, useMemo, useDeferredValue, memo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
    Search, X, Minus, Plus, Trash2, CreditCard, Banknote,
    ChevronRight, ChevronDown, ShoppingCart, Undo2, Tag, CheckCircle2,
    AlertCircle, Wifi, WifiOff, Loader2, User, Home,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCartStore, type CartItem } from '@/stores/cartStore';
import { useTranslation } from 'react-i18next';
import api from '@/services/api';
import { PosWarehouseSelector } from '@/components/pos/PosWarehouseSelector';
import { PosBranchSelector } from '@/components/pos/PosBranchSelector';
import ReceiptPrint, {
    newPosReceiptTransferToken,
    posReceiptLocalStorageKey,
    type PosReceiptSessionPayload,
    type ReceiptOrderPayload,
} from '@/components/pos/ReceiptPrint';
import { publicPath } from '@/lib/publicPath';
import { getTenantCurrencyCode } from '@/lib/moneyFormat';
import { useTenantMoney } from '@/contexts/TenantMoneyContext';
import { useVendorBrandingStore } from '@/stores/vendorBrandingStore';
import BrandLogoMark from '@/components/shared/BrandLogoMark';

// ── Sound ─────────────────────────────────────────────────────────────────────

let _ctx: AudioContext | null = null;
function getCtx() {
    if (!_ctx) _ctx = new AudioContext();
    if (_ctx.state === 'suspended') _ctx.resume();
    return _ctx;
}
function playBeep(freq: number, dur: number, vol = 0.22) {
    try {
        const ctx = getCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.type = 'sine'; osc.frequency.value = freq;
        gain.gain.setValueAtTime(vol, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
        osc.start(ctx.currentTime); osc.stop(ctx.currentTime + dur);
    } catch { /* audio unavailable */ }
}
const sfx = {
    add:   () => playBeep(1050, 0.07, 0.18),
    scan:  () => playBeep(1300, 0.09, 0.28),
    error: () => { playBeep(260, 0.11, 0.28); setTimeout(() => playBeep(210, 0.16, 0.28), 145); },
    undo:  () => playBeep(680, 0.09, 0.18),
    done:  () => { playBeep(880, 0.08, 0.2); setTimeout(() => playBeep(1100, 0.12, 0.2), 100); },
};

// ── Types ─────────────────────────────────────────────────────────────────────

interface OrderSuccess {
    reference: string;
    change: number;
    method: 'cash' | 'card';
}

// ── API types ─────────────────────────────────────────────────────────────────

interface ApiProduct {
    id: string;
    name: string;
    sku: string | null;
    barcode: string | null;
    price: string | number;
    is_active: boolean;
    track_stock: boolean;
    available_qty: number | null | undefined;
    category: { id: string; name: string } | null;
}

interface ApiCategory {
    id: string;
    name: string;
    is_active: boolean;
}

interface ApiPosBranch {
    id: string;
    name: string;
}

interface ApiPosWarehouse {
    id: string;
    name: string;
    code?: string | null;
    branch_id: string;
}

interface ApiBranchesResponse {
    data: ApiPosBranch[];
}

interface ApiWarehousesResponse {
    data: ApiPosWarehouse[];
}

interface ApiPaginatedResponse<T> {
    data: T[];
    meta?: { current_page: number; last_page: number; total: number };
}

// ── POS types ─────────────────────────────────────────────────────────────────

interface PosProduct {
    id: string;
    name: string;
    price: number;
    sku: string;
    barcode?: string;
    category_id: string;
    track_stock: boolean;
    available_qty: number | null;
}

interface PosCategory {
    id: string;
    name: string;
}

function mapProduct(p: ApiProduct): PosProduct {
    return {
        id: p.id,
        name: p.name,
        price: Number(p.price),
        sku: p.sku ?? '',
        barcode: p.barcode ?? undefined,
        category_id: p.category?.id ?? '',
        track_stock: p.track_stock ?? false,
        available_qty: p.available_qty ?? null,
    };
}

function isOutOfStock(p: PosProduct): boolean {
    if (!p.track_stock) return false;
    // For stock-tracked products: missing/null balance is treated as out of stock,
    // so we never let cashiers ring up items we don't actually have on hand.
    if (p.available_qty === null || p.available_qty === undefined) return true;
    return p.available_qty <= 0;
}

const TAX_RATE = 0.15;

// ── Hooks ─────────────────────────────────────────────────────────────────────

function useOnlineStatus() {
    const [online, setOnline] = useState(navigator.onLine);
    useEffect(() => {
        const up = () => setOnline(true);
        const dn = () => setOnline(false);
        window.addEventListener('online', up);
        window.addEventListener('offline', dn);
        return () => { window.removeEventListener('online', up); window.removeEventListener('offline', dn); };
    }, []);
    return online;
}

function useBarcodeScanner(onScan: (code: string) => void) {
    const buffer = useRef('');
    const lastKey = useRef(0);
    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            if (e.key.length !== 1 && e.key !== 'Enter') return;
            const now = Date.now();
            const gap = now - lastKey.current;
            lastKey.current = now;
            if (e.key === 'Enter') {
                const code = buffer.current;
                buffer.current = '';
                if (code.length >= 6) { e.preventDefault(); e.stopPropagation(); onScan(code); }
                return;
            }
            if (gap < 50) { buffer.current += e.key; e.preventDefault(); }
            else { buffer.current = e.key; }
        }
        window.addEventListener('keydown', onKeyDown, { capture: true });
        return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
    }, [onScan]);
}

// ── OnlineBadge ───────────────────────────────────────────────────────────────

function OnlineBadge({ online }: { online: boolean }) {
    const { t } = useTranslation();
    return (
        <div className={cn(
            'hidden lg:flex items-center gap-1.5 text-[11px] font-medium px-2 py-1 rounded-md',
            online ? 'text-primary' : 'text-muted-foreground'
        )}>
            {online ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {online ? t('pos.online') : t('pos.offline')}
        </div>
    );
}

// ── ScanToast ─────────────────────────────────────────────────────────────────

interface Toast { id: number; message: string; ok: boolean }

function ScanToast({ toast }: { toast: Toast | null }) {
    if (!toast) return null;
    return (
        <div
            key={toast.id}
            className={cn(
                'fixed top-3 left-1/2 -translate-x-1/2 z-50',
                'flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold shadow-2xl',
                'animate-in fade-in slide-in-from-top-2 duration-150',
                toast.ok ? 'bg-primary text-primary-foreground' : 'bg-destructive text-destructive-foreground'
            )}
        >
            {toast.ok
                ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
            {toast.message}
        </div>
    );
}

// ── ProductSkeleton ───────────────────────────────────────────────────────────

function ProductSkeleton() {
    return (
        <div
            className="rounded-xl border border-primary-border bg-muted p-4 animate-pulse flex flex-col justify-between"
            style={{ minHeight: '100px' }}
        >
            <div className="space-y-2">
                <div className="h-3.5 w-3/4 rounded bg-muted" />
                <div className="h-3 w-1/2 rounded bg-muted" />
            </div>
            <div className="h-4 w-14 rounded bg-muted mt-4" />
        </div>
    );
}

// ── ProductCard ───────────────────────────────────────────────────────────────

const ProductCard = memo(function ProductCard({ product, qty, onAdd }: {
    product: PosProduct; qty: number; onAdd: (p: PosProduct) => void;
}) {
    const { t } = useTranslation();
    const { format: fmtCurrency } = useTenantMoney();
    const inCart    = qty > 0;
    const outOfStock = isOutOfStock(product);

    return (
        <button
            onClick={outOfStock ? undefined : () => onAdd(product)}
            disabled={outOfStock}
            aria-disabled={outOfStock}
            className={cn(
                'relative flex flex-col items-start justify-between rounded-xl p-4 text-start',
                'border transition-all duration-100 select-none',
                outOfStock
                    ? 'bg-muted/40 border-primary-border cursor-not-allowed opacity-60'
                    : inCart
                        ? 'bg-primary-bg text-text border-primary-border ring-1 ring-primary-border shadow-lg active:scale-[0.97]'
                        : 'bg-muted border-primary-border hover:bg-muted hover:border-primary-border text-text active:scale-[0.97]'
            )}
            style={{ minHeight: '100px' }}
        >
            {/* Cart qty badge */}
            {inCart && !outOfStock && (
                <span className="absolute end-2.5 top-2.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">
                    {qty}
                </span>
            )}

            <div className={cn('w-full flex-1', inCart && !outOfStock && 'pe-7')}>
                {outOfStock && (
                    <span className="mb-1.5 inline-flex max-w-full rounded-md border border-destructive/25 bg-destructive/10 px-2 py-1 text-[10px] font-semibold leading-tight text-destructive">
                        {t('pos.outOfStock')}
                    </span>
                )}
                <p
                    dir="auto"
                    className={cn(
                        'line-clamp-2 text-start text-sm font-semibold leading-snug',
                        outOfStock ? 'text-muted-foreground' : 'text-text',
                    )}
                >
                    {product.name}
                </p>
            </div>
            <p
                dir="ltr"
                className={cn(
                    'mt-2 text-start text-base font-bold tabular-nums',
                    outOfStock ? 'text-muted-foreground' : 'text-text',
                )}
            >
                {fmtCurrency(product.price)}
            </p>
        </button>
    );
});

// ── CartLineItem ──────────────────────────────────────────────────────────────

const CartLineItem = memo(function CartLineItem({ item, onQty, onRemove }: {
    item: CartItem;
    onQty: (id: string, qty: number) => void;
    onRemove: (id: string) => void;
}) {
    const { format: fmtCurrency } = useTenantMoney();
    return (
        <div className="group flex min-w-0 items-center gap-3 border-b border-primary-border/40 py-3">
            <div className="min-w-0 flex-1">
                <p dir="auto" className="truncate text-sm font-medium leading-none text-text">
                    {item.product_name}
                </p>
                <p dir="ltr" className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                    {fmtCurrency(item.price)}
                </p>
            </div>
            <div className="flex shrink-0 items-center gap-1" dir="ltr">
                <button onClick={() => onQty(item.product_id, item.quantity - 1)} className="h-9 w-9 rounded-lg bg-muted hover:bg-muted text-muted-foreground hover:text-text flex items-center justify-center transition-colors">
                    <Minus className="w-3 h-3" />
                </button>
                <span className="w-8 text-center text-sm font-semibold text-text tabular-nums">{item.quantity}</span>
                <button onClick={() => onQty(item.product_id, item.quantity + 1)} className="h-9 w-9 rounded-lg bg-muted hover:bg-muted text-muted-foreground hover:text-text flex items-center justify-center transition-colors">
                    <Plus className="w-3 h-3" />
                </button>
            </div>
            <span dir="ltr" className="w-16 shrink-0 text-end text-sm font-semibold tabular-nums text-text">
                {fmtCurrency(item.total)}
            </span>
            <button onClick={() => onRemove(item.product_id)} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all" tabIndex={-1}>
                <Trash2 className="w-3.5 h-3.5" />
            </button>
        </div>
    );
});

// ── DiscountModal ─────────────────────────────────────────────────────────────

function DiscountModal({ onClose }: { onClose: () => void }) {
    const { discountType, discountValue, setDiscount } = useCartStore();
    const { t } = useTranslation();
    const [type, setType] = useState<'percent' | 'flat'>(discountType);
    const [value, setValue] = useState(discountValue > 0 ? String(discountValue) : '');
    const inputRef = useRef<HTMLInputElement>(null);
    useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);
    function apply() {
        const num = parseFloat(value);
        setDiscount(type, isNaN(num) || num <= 0 ? 0 : num);
        onClose();
    }
    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
            if (e.key === 'Enter')  { e.stopPropagation(); apply(); }
        }
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [value, type]);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
            <div className="relative w-full max-w-sm bg-bg border border-primary-border rounded-2xl p-6 shadow-2xl mx-3">
                <div className="flex items-center justify-between mb-5">
                    <h2 className="text-sm font-semibold text-text flex items-center gap-2"><Tag className="w-4 h-4 text-muted-foreground" /> {t('pos.discountTitle')}</h2>
                    <button onClick={onClose} className="text-muted-foreground hover:text-text transition-colors"><X className="w-4 h-4" /></button>
                </div>
                <div className="flex gap-1.5 p-1 rounded-lg bg-muted mb-4">
                    {(['percent', 'flat'] as const).map((tp) => (
                        <button key={tp} onClick={() => setType(tp)} className={cn('flex-1 h-10 rounded-md text-sm font-semibold transition-all border border-transparent', type === tp ? 'bg-primary-bg text-primary border-primary-border' : 'text-muted-foreground hover:text-text')}>
                            {tp === 'percent' ? t('pos.discountPct') : t('pos.discountFlat')}
                        </button>
                    ))}
                </div>
                <div className="relative mb-5">
                    <span className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground text-base select-none">{type === 'percent' ? '%' : '$'}</span>
                    <input ref={inputRef} type="number" min="0" max={type === 'percent' ? 100 : undefined} step="0.01" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0" className="w-full h-12 bg-muted border border-primary-border rounded-lg ps-8 pe-3 text-text text-xl font-semibold text-end focus:outline-none focus:border-primary-border focus:ring-2 focus:ring-primary/35 transition-colors" />
                </div>
                <div className="flex gap-2">
                    {discountValue > 0 && (
                        <button onClick={() => { setDiscount('flat', 0); onClose(); }} className="h-10 px-4 rounded-lg bg-muted text-muted-foreground hover:text-text text-sm transition-colors">{t('common.remove')}</button>
                    )}
                    <button onClick={apply} className="flex-1 h-10 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:bg-primary-hover transition-colors">{t('common.apply')}</button>
                </div>
            </div>
        </div>
    );
}

// ── PaymentModal ──────────────────────────────────────────────────────────────

function PaymentModal({ total, onClose, onConfirm, submitting, submitError, success, onNewOrder }: {
    total: number;
    onClose: () => void;
    onConfirm: (method: 'cash' | 'card') => void;
    submitting: boolean;
    submitError: string | null;
    success: OrderSuccess | null;
    onNewOrder: () => void;
}) {
    const { format: fmtCurrency } = useTenantMoney();
    const [method, setMethod] = useState<'cash' | 'card'>('cash');
    const { t } = useTranslation();

    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            if (submitting) return;
            if (success) {
                if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); onNewOrder(); }
                return;
            }
            if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
            if (e.key === 'Enter')  { e.stopPropagation(); onConfirm(method); }
            if (e.key === '1') setMethod('cash');
            if (e.key === '2') setMethod('card');
        }
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [method, onClose, onConfirm, submitting, success, onNewOrder]);

    if (success) {
        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center">
                <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" />
                <div className="relative w-full max-w-md bg-bg border border-primary-border rounded-2xl p-7 shadow-2xl text-center mx-3">
                    <div className="w-12 h-12 rounded-full bg-primary-bg border border-primary-border flex items-center justify-center mx-auto mb-4">
                        <CheckCircle2 className="w-6 h-6 text-primary" />
                    </div>
                    <h2 className="text-base font-semibold text-text mb-1">{t('pos.paymentReceived')}</h2>
                    <p className="text-xs text-muted-foreground mb-5">{success.reference}</p>

                    {success.method === 'cash' && success.change > 0 && (
                        <div className="rounded-xl bg-muted border border-primary-border px-5 py-4 mb-5">
                            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">{t('pos.change')}</p>
                            <p className="text-4xl font-bold text-primary tabular-nums">{fmtCurrency(success.change)}</p>
                        </div>
                    )}

                    <button
                        onClick={onNewOrder}
                        className="w-full h-11 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary-hover transition-colors"
                    >
                        {t('pos.newOrder')} <span className="text-[10px] text-muted-foreground font-normal">↵ Enter</span>
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={submitting ? undefined : onClose} />
            <div className="relative w-full max-w-md bg-bg border border-primary-border rounded-2xl p-7 shadow-2xl mx-3">
                <div className="flex items-center justify-between mb-6">
                    <h2 className="text-base font-semibold text-text">{t('pos.chargeTitle')}</h2>
                    {!submitting && (
                    <button onClick={onClose} className="rounded-md p-1.5 text-muted-foreground hover:text-text transition-colors"><X className="w-4 h-4" /></button>
                    )}
                </div>
                <div className="text-center mb-6">
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">{t('pos.total')}</p>
                    <p className="text-5xl font-bold text-primary tabular-nums">{fmtCurrency(total)}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 mb-6">
                    {(['cash', 'card'] as const).map((m) => (
                        <button key={m} onClick={() => !submitting && setMethod(m)} className={cn('flex flex-col items-center gap-2 rounded-xl p-4 border transition-all', method === m ? 'bg-primary-bg border-primary-border text-primary' : 'bg-muted border-primary-border text-muted-foreground hover:border-primary-border', submitting && 'opacity-50 pointer-events-none')}>
                            {m === 'cash' ? <Banknote className="w-5 h-5" /> : <CreditCard className="w-5 h-5" />}
                            <span className="text-sm font-semibold">{m === 'cash' ? t('pos.cash') : t('pos.card')}</span>
                            <span className="text-[10px] text-muted-foreground">{t('pos.pressKey', { key: m === 'cash' ? '1' : '2' })}</span>
                        </button>
                    ))}
                </div>

                {submitError && (
                    <div className="flex items-center gap-2 mb-3 px-3 py-2 rounded-lg bg-muted border border-destructive">
                        <AlertCircle className="w-3.5 h-3.5 text-destructive shrink-0" />
                        <p className="text-xs text-destructive">{submitError}</p>
                    </div>
                )}

                <button
                    onClick={() => onConfirm(method)}
                    disabled={submitting}
                    className="w-full h-12 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary-hover transition-colors flex items-center justify-center gap-2 disabled:opacity-70 disabled:pointer-events-none"
                >
                    {submitting ? (
                        <><Loader2 className="w-4 h-4 animate-spin" /> {t('pos.chargeTitle')}…</>
                    ) : (
                        <>{method === 'cash' ? t('pos.confirmCash') : t('pos.confirmCard')} <span className="text-[10px] text-muted-foreground font-normal">↵ Enter</span></>
                    )}
                </button>
            </div>
        </div>
    );
}

// ── CustomerPicker ────────────────────────────────────────────────────────────

interface ApiCustomer { id: string; name: string; phone: string | null }

function CustomerPicker() {
    const { customerId, customerName, customerPhone, setCustomer } = useCartStore();
    const { t } = useTranslation();
    const [open, setOpen]       = useState(false);
    const [mode, setMode]       = useState<'search' | 'create'>('search');
    const [search, setSearch]   = useState('');
    const [newName, setNewName] = useState('');
    const [newPhone, setNewPhone] = useState('');
    const [createError, setCreateError] = useState<string | null>(null);

    const containerRef = useRef<HTMLDivElement>(null);
    const inputRef     = useRef<HTMLInputElement>(null);
    const nameRef      = useRef<HTMLInputElement>(null);

    const [debouncedSearch, setDebouncedSearch] = useState('');
    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(search), 220);
        return () => clearTimeout(timer);
    }, [search]);

    const { data, isFetching } = useQuery<ApiCustomer[]>({
        queryKey: ['pos-customers', debouncedSearch],
        queryFn: () =>
            api.get('/customers', {
                params: { search: debouncedSearch || undefined, is_active: 1, per_page: 8 },
            }).then(r => r.data.data as ApiCustomer[]),
        enabled: open && mode === 'search',
        staleTime: 60_000,
    });
    const customers = data ?? [];

    const qc = useQueryClient();

    const { mutate: createCustomer, isPending: creating } = useMutation({
        mutationFn: () => api.post('/customers', { name: newName.trim(), phone: newPhone.trim() || undefined }),
        onSuccess: (res) => {
            const c = res.data?.data ?? res.data;
            qc.invalidateQueries({ queryKey: ['pos-customers'] });
            select(c.id, c.name, c.phone ?? null);
        },
        onError: (err: any) => {
            const resp = err?.response?.data;
            const first = resp?.errors ? Object.values(resp.errors as Record<string, string[]>)[0] : null;
            setCreateError(Array.isArray(first) ? first[0] : (resp?.message ?? t('pos.failedCreateCustomer')));
        },
    });

    useEffect(() => {
        if (!open) return;
        const h = (e: MouseEvent) => {
            if (!containerRef.current?.contains(e.target as Node)) closeDropdown();
        };
        document.addEventListener('mousedown', h);
        return () => document.removeEventListener('mousedown', h);
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const ref = mode === 'search' ? inputRef : nameRef;
        setTimeout(() => ref.current?.focus(), 30);
    }, [open, mode]);

    useEffect(() => {
        if (!open) return;
        const h = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            if (mode === 'create') { setMode('search'); } else { closeDropdown(); }
        };
        window.addEventListener('keydown', h, { capture: true });
        return () => window.removeEventListener('keydown', h, { capture: true });
    }, [open, mode]);

    function closeDropdown() {
        setOpen(false);
        setMode('search');
        setSearch('');
        setNewName('');
        setNewPhone('');
        setCreateError(null);
    }

    const select = (id: string | null, name: string | null, phone: string | null = null) => {
        setCustomer(id, name, phone);
        closeDropdown();
    };

    function openCreate() {
        setNewName(search);
        setNewPhone('');
        setCreateError(null);
        setMode('create');
    }

    function submitCreate(e: React.FormEvent) {
        e.preventDefault();
        if (!newName.trim()) return;
        setCreateError(null);
        createCustomer();
    }

    return (
        <div ref={containerRef} className="relative px-4 py-2.5 border-b border-primary-border/40 shrink-0">
            {customerId ? (
                <div className="flex items-center gap-2.5 bg-muted border border-primary-border rounded-xl px-3 py-2">
                    <div className="w-8 h-8 rounded-full bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0 text-xs font-bold">
                        {customerName?.charAt(0).toUpperCase()}
                    </div>
                    <button onClick={() => setOpen(v => !v)} className="flex-1 min-w-0 text-start">
                        <p className="text-xs font-semibold text-text truncate">{customerName}</p>
                        {customerPhone
                            ? <p className="text-[10px] text-muted-foreground truncate">{customerPhone}</p>
                            : <p className="text-[10px] text-muted-foreground">{t('pos.noPhone')}</p>
                        }
                    </button>
                    <button
                        onClick={e => { e.stopPropagation(); select(null, null, null); }}
                        title={t('pos.removeCustomer')}
                        className="p-1 rounded-md text-muted-foreground hover:text-text hover:bg-muted transition-colors shrink-0"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>
            ) : (
                <button
                    onClick={() => setOpen(v => !v)}
                    className="w-full flex items-center gap-2 h-10 px-3 rounded-lg text-xs text-muted-foreground hover:bg-muted hover:text-muted-foreground transition-colors"
                >
                    <User className="w-3.5 h-3.5 shrink-0" />
                    <span className="flex-1 text-start font-medium">{t('pos.walkIn')}</span>
                    <ChevronDown className={cn('w-3 h-3 transition-transform', open && 'rotate-180')} />
                </button>
            )}

            {open && (
                <div className="absolute start-4 end-4 top-full z-50 mt-1 overflow-hidden rounded-xl border border-primary-border bg-muted shadow-2xl">
                    {mode === 'create' ? (
                        <form onSubmit={submitCreate} className="p-3 space-y-2">
                            <div className="flex items-center justify-between mb-1">
                                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{t('pos.newCustomerTitle')}</span>
                                <button type="button" onClick={() => setMode('search')} className="text-muted-foreground hover:text-text transition-colors">
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            </div>
                            <input
                                ref={nameRef}
                                value={newName}
                                onChange={e => setNewName(e.target.value)}
                                placeholder={t('pos.fullName')}
                                required
                                className="w-full h-10 bg-bg border border-primary-border rounded-lg px-3 text-xs text-text placeholder:text-muted-foreground focus:outline-none focus:border-primary-border focus:ring-2 focus:ring-primary/35 transition-colors"
                            />
                            <input
                                value={newPhone}
                                onChange={e => setNewPhone(e.target.value)}
                                placeholder={t('pos.phoneOptional')}
                                className="w-full h-10 bg-bg border border-primary-border rounded-lg px-3 text-xs text-text placeholder:text-muted-foreground focus:outline-none focus:border-primary-border focus:ring-2 focus:ring-primary/35 transition-colors"
                            />
                            {createError && (
                                <p className="text-[11px] text-destructive px-0.5">{createError}</p>
                            )}
                            <button
                                type="submit"
                                disabled={creating || !newName.trim()}
                                className="w-full h-10 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:pointer-events-none"
                            >
                                {creating
                                    ? <><Loader2 className="w-3 h-3 animate-spin" /> {t('pos.creating')}</>
                                    : t('pos.saveSelect')
                                }
                            </button>
                        </form>
                    ) : (
                    <>
                        <div className="p-2 border-b border-primary-border/40">
                            <div className="relative">
                                <Search className="absolute start-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground pointer-events-none" />
                                <input
                                    ref={inputRef}
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    placeholder={t('pos.searchCustomer')}
                                    className="w-full h-10 bg-bg border border-primary-border rounded-lg ps-8 pe-2 text-xs text-text placeholder:text-muted-foreground focus:outline-none focus:border-primary-border focus:ring-2 focus:ring-primary/35 transition-colors"
                                />
                            </div>
                        </div>

                        <div className="max-h-52 overflow-y-auto py-1">
                            <button
                                onClick={() => select(null, null)}
                                className={cn(
                                    'w-full flex items-center gap-2.5 px-3 py-2 text-start transition-colors hover:bg-muted',
                                    !customerId ? 'text-text' : 'text-muted-foreground'
                                )}
                            >
                                <div className="w-6 h-6 rounded-full bg-accent flex items-center justify-center shrink-0">
                                    <User className="w-3 h-3 text-muted-foreground" />
                                </div>
                                <span className="flex-1 text-xs">{t('pos.walkInShort')}</span>
                                {!customerId && <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />}
                            </button>

                            {isFetching && customers.length === 0 && (
                                <div className="flex items-center justify-center py-3">
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                                </div>
                            )}

                            {customers.map(c => (
                                <button
                                    key={c.id}
                                    onClick={() => select(c.id, c.name, c.phone)}
                                    className={cn(
                                        'w-full flex items-center gap-2.5 px-3 py-2 text-start transition-colors hover:bg-muted',
                                        customerId === c.id ? 'text-text' : 'text-muted-foreground'
                                    )}
                                >
                                    <div className="w-6 h-6 rounded-full bg-accent flex items-center justify-center shrink-0 text-[10px] font-semibold text-text">
                                        {c.name.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p dir="auto" className="truncate text-xs font-medium">
                                            {c.name}
                                        </p>
                                        {c.phone && <p className="text-[10px] text-muted-foreground">{c.phone}</p>}
                                    </div>
                                    {customerId === c.id && <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />}
                                </button>
                            ))}

                            {!isFetching && customers.length === 0 && debouncedSearch && (
                                <div className="px-3 py-2.5 space-y-1.5">
                                    <p className="text-xs text-muted-foreground">{t('pos.noCustomers')}</p>
                                    <button
                                        onClick={openCreate}
                                        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-text transition-colors"
                                    >
                                        <Plus className="w-3 h-3" />
                                        {t('pos.newCustomerTitle')} "{debouncedSearch}"
                                    </button>
                                </div>
                            )}
                        </div>

                        <div className="border-t border-primary-border/40 px-3 py-2">
                            <button
                                onClick={openCreate}
                                className="flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-muted-foreground transition-colors"
                            >
                                <Plus className="w-3 h-3" />
                                {t('pos.newCustomer')}
                            </button>
                        </div>
                    </>
                    )}
                </div>
            )}
        </div>
    );
}

// ── PosPage ───────────────────────────────────────────────────────────────────

function mapApiToReceiptPayload(apiRow: Record<string, unknown>, paymentMethod: 'cash' | 'card'): ReceiptOrderPayload {
    const itemsRaw = Array.isArray(apiRow.items) ? apiRow.items : [];
    const items = itemsRaw.map((it: Record<string, unknown>) => ({
        product_name: String(it.product_name ?? ''),
        quantity: Number(it.quantity ?? 0),
        unit_price: it.unit_price ?? 0,
        discount: it.discount,
        total: it.total ?? 0,
    }));
    const payRaw = Array.isArray(apiRow.payments) ? apiRow.payments : [];
    const payments = payRaw.map((p: Record<string, unknown>) => ({
        method: String(p.method ?? paymentMethod),
        amount: p.amount ?? 0,
    }));
    return {
        reference:      String(apiRow.reference ?? ''),
        tracking_token: (apiRow.tracking_token as string | null) ?? null,
        subtotal:  apiRow.subtotal ?? 0,
        discount:  apiRow.discount ?? 0,
        tax:       apiRow.tax ?? 0,
        total:     apiRow.total ?? 0,
        change:    apiRow.change ?? 0,
        note:      (apiRow.note as string | null) ?? null,
        paid_at:   (apiRow.paid_at as string | null) ?? null,
        cashier:   (apiRow.cashier as ReceiptOrderPayload['cashier']) ?? null,
        customer:  (apiRow.customer as ReceiptOrderPayload['customer']) ?? null,
        items,
        payments:  payments.length ? payments : [{ method: paymentMethod, amount: apiRow.total ?? 0 }],
        paymentMethod,
    };
}

function tryOpenReceiptPrintTab(session: PosReceiptSessionPayload): boolean {
    let token: string;
    try {
        token = newPosReceiptTransferToken();
        localStorage.setItem(posReceiptLocalStorageKey(token), JSON.stringify(session));
    } catch {
        return false;
    }
    const url = `${publicPath('/pos/receipt')}?close=1&k=${encodeURIComponent(token)}`;
    const win = window.open(url, '_blank', 'noopener,noreferrer,width=420,height=900');
    return Boolean(win);
}

export default function PosPage() {
    const { t, i18n } = useTranslation();
    const { format: fmtCurrency } = useTenantMoney();
    const vendorBranding = useVendorBrandingStore();
    const navigate = useNavigate();
    const [search, setSearch]               = useState('');
    const deferredSearch                    = useDeferredValue(search);
    const [activeCategory, setActiveCategory] = useState('all');
    const [showPayment, setShowPayment]     = useState(false);
    const [showDiscount, setShowDiscount]   = useState(false);
    const [scanToast, setScanToast]         = useState<Toast | null>(null);
    const [undoStack, setUndoStack]         = useState<CartItem[][]>([]);
    const [orderSuccess, setOrderSuccess]   = useState<OrderSuccess | null>(null);
    const [pendingPrint, setPendingPrint]   = useState<ReceiptOrderPayload | null>(null);
    const [showMobileCart, setShowMobileCart] = useState(false);

    const searchRef  = useRef<HTMLInputElement>(null);
    const cartEndRef = useRef<HTMLDivElement>(null);
    const toastTimer = useRef<ReturnType<typeof setTimeout>>();

    const isOnline = useOnlineStatus();

    const { data: branchesData, isLoading: branchesLoading } = useQuery<ApiBranchesResponse>({
        queryKey: ['pos-branches'],
        queryFn: () => api.get('/branches').then((r) => r.data),
        staleTime: 5 * 60_000,
    });

    const branches = branchesData?.data ?? [];

    const [branchId, setBranchIdState] = useState<string | null>(() => localStorage.getItem('pos_branch_id'));
    const [warehouseId, setWarehouseId] = useState<string | null>(() => localStorage.getItem('pos_warehouse_id'));

    const selectBranch = useCallback((id: string) => {
        const v = id.trim();
        if (!v) return;
        localStorage.setItem('pos_branch_id', v);
        localStorage.removeItem('pos_warehouse_id');
        setBranchIdState(v);
        setWarehouseId(null);
    }, []);

    useEffect(() => {
        if (branchesLoading) return;
        const ids = new Set(branches.map((b) => b.id));
        if (branches.length === 0) {
            if (branchId) { localStorage.removeItem('pos_branch_id'); setBranchIdState(null); }
            return;
        }
        if (branchId && !ids.has(branchId)) { localStorage.removeItem('pos_branch_id'); setBranchIdState(null); }
    }, [branches, branchesLoading, branchId]);

    useEffect(() => {
        if (branchesLoading || branches.length !== 1 || branchId) return;
        selectBranch(branches[0].id);
    }, [branches, branchesLoading, branchId, selectBranch]);

    const { data: warehousesData, isLoading: warehousesLoading } = useQuery<ApiWarehousesResponse>({
        queryKey: ['pos-warehouses', branchId],
        queryFn: () => api.get('/warehouses', { params: { branch_id: branchId } }).then((r) => r.data),
        enabled: Boolean(branchId),
        staleTime: 60 * 1000,
    });

    const warehouses = warehousesData?.data ?? [];

    const selectWarehouse = useCallback((id: string) => {
        const v = id.trim();
        if (!v) return;
        localStorage.setItem('pos_warehouse_id', v);
        setWarehouseId(v);
    }, []);

    useEffect(() => {
        if (!branchId || warehousesLoading) return;
        const ids = new Set(warehouses.map((w) => w.id));
        if (warehouses.length === 0) {
            if (warehouseId) { localStorage.removeItem('pos_warehouse_id'); setWarehouseId(null); }
            return;
        }
        if (warehouseId && !ids.has(warehouseId)) { localStorage.removeItem('pos_warehouse_id'); setWarehouseId(null); }
    }, [warehouses, warehousesLoading, warehouseId, branchId]);

    useEffect(() => {
        if (!branchId || warehousesLoading || warehouses.length !== 1 || warehouseId) return;
        selectWarehouse(warehouses[0].id);
    }, [branchId, warehouses, warehousesLoading, warehouseId, selectWarehouse]);

    const {
        items, addItem, updateQty, removeItem, clearCart, setItems,
        setDiscount, discountType, discountValue,
        subtotal, discountAmount, taxAmount, total, note, customerId,
    } = useCartStore();

    // Ref keeps items current for snapshot without adding it as a dep
    const itemsRef = useRef(items);
    useEffect(() => { itemsRef.current = items; }, [items]);

    const sub     = subtotal();
    const discAmt = discountAmount();
    const tax     = taxAmount(TAX_RATE);
    const tot     = total(TAX_RATE);
    const itemCount = useMemo(() => items.reduce((s, i) => s + i.quantity, 0), [items]);

    const {
        data: productsData,
        isLoading: loadingProducts,
        isError: productsError,
        refetch: refetchProducts,
    } = useQuery<ApiPaginatedResponse<ApiProduct>>({
        queryKey: ['pos-products', warehouseId],
        queryFn: () => api.get('/products', {
            params: {
                active_only: true,
                per_page: 100,
                ...(warehouseId ? { warehouse_id: warehouseId } : {}),
            },
        }).then(r => r.data),
        staleTime: 2 * 60 * 1000,
    });

    const { data: categoriesData } = useQuery<{ data: ApiCategory[] }>({
        queryKey: ['pos-categories'],
        queryFn: () => api.get('/categories').then(r => r.data),
        staleTime: 10 * 60 * 1000,
    });

    const products = useMemo(
        () => (productsData?.data ?? []).map(mapProduct),
        [productsData?.data],
    );

    // O(1) cart qty lookup keyed by product id — avoids O(n×m) scan in the product grid
    const cartQtyMap = useMemo(
        () => new Map(items.map((i) => [i.product_id, i.quantity])),
        [items],
    );

    const categories = useMemo<PosCategory[]>(
        () => [
            { id: 'all', name: t('pos.all') },
            ...(categoriesData?.data ?? [])
                .filter(c => c.is_active)
                .map(c => ({ id: c.id, name: c.name })),
        ],
        [categoriesData?.data, t],
    );

    const branchLabel = branches.find((b) => b.id === branchId)?.name;
    const warehouseLabel = warehouses.find((w) => w.id === warehouseId)?.name;

    const receiptBranding = useMemo(
        () => ({
            companyName:   vendorBranding.vendor_name?.trim() || t('common.brand'),
            vendorSlug:    vendorBranding.vendor_slug ?? null,
            logoUrl:       vendorBranding.logo_url,
            phone:         null as string | null,
            website:
                vendorBranding.domain && typeof window !== 'undefined'
                    ? `https://${vendorBranding.domain}`
                    : typeof window !== 'undefined'
                      ? window.location.origin
                      : null,
            primaryColor:  vendorBranding.primary_color,
            secondaryColor: vendorBranding.secondary_color,
        }),
        [t, vendorBranding.vendor_name, vendorBranding.vendor_slug, vendorBranding.logo_url, vendorBranding.domain, vendorBranding.primary_color, vendorBranding.secondary_color],
    );

    const {
        mutate: submitOrder,
        isPending: submitting,
        error: submitRawError,
        reset: resetSubmit,
    } = useMutation({
        mutationFn: (method: 'cash' | 'card') =>
            api.post('/orders', {
                branch_id:   branchId,
                warehouse_id: warehouseId,
                customer_id: customerId || undefined,
                discount:    discAmt || undefined,
                tax_rate:    TAX_RATE * 100,
                note:        note || undefined,
                items: items.map(i => ({
                    product_id: i.product_id,
                    quantity:   i.quantity,
                    discount:   i.discount || undefined,
                })),
                payments: [{ method, amount: tot }],
            }).then(r => r.data),
        onSuccess: (result, method) => {
            sfx.done();
            const row = (result?.data ?? result) as Record<string, unknown>;
            setOrderSuccess({
                reference: String(row.reference ?? ''),
                change:    Number(row.change ?? 0),
                method,
            });
            const orderPayload = mapApiToReceiptPayload(row, method);
            const session: PosReceiptSessionPayload = {
                v: 1,
                locale: i18n.language,
                currency: getTenantCurrencyCode(),
                order: orderPayload,
                location: {
                    branch: branchLabel,
                    warehouse: warehouseLabel,
                },
                branding: receiptBranding,
            };
            if (!tryOpenReceiptPrintTab(session)) {
                setPendingPrint(orderPayload);
            } else {
                setPendingPrint(null);
            }
        },
    });

    function handleNewOrder() {
        clearCart();
        setUndoStack([]);
        setOrderSuccess(null);
        setPendingPrint(null);
        setShowPayment(false);
        resetSubmit();
    }

    const submitError = submitRawError
        ? (() => {
            const resp = (submitRawError as any)?.response?.data;
            if (resp?.errors) {
                const first = Object.values(resp.errors as Record<string, string[]>)[0];
                return Array.isArray(first) ? first[0] : String(first);
            }
            return resp?.message ?? t('pos.orderFailed');
        })()
        : null;

    const snapshot = useCallback(() => {
        setUndoStack(s => [...s.slice(-19), [...itemsRef.current]]);
    }, []);

    const undo = useCallback(() => {
        setUndoStack(s => {
            if (s.length === 0) return s;
            setItems(s[s.length - 1]);
            sfx.undo();
            return s.slice(0, -1);
        });
    }, [setItems]);

    function showToast(message: string, ok: boolean) {
        clearTimeout(toastTimer.current);
        setScanToast({ id: Date.now(), message, ok });
        toastTimer.current = setTimeout(() => setScanToast(null), 1600);
    }

    const handleScan = useCallback((code: string) => {
        setSearch('');
        const product = products.find(p => p.barcode === code || p.sku === code);
        if (product) {
            if (isOutOfStock(product)) {
                sfx.error();
                showToast(t('pos.outOfStock'), false);
                return;
            }
            sfx.scan();
            snapshot();
            addItem({ product_id: product.id, product_name: product.name, sku: product.sku, price: product.price, discount: 0 });
            showToast(product.name, true);
        } else {
            sfx.error();
            showToast(t('pos.notFound', { code }), false);
        }
    }, [products, addItem, snapshot, t]);

    useBarcodeScanner(handleScan);

    useEffect(() => {
        cartEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [items.length]);

    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            const tag = (e.target as HTMLElement).tagName;
            const isInput = tag === 'INPUT' || tag === 'TEXTAREA';
            if (e.key === '/' && !isInput) { e.preventDefault(); searchRef.current?.focus(); return; }
            if (e.key === 'Escape' && !showPayment && !showDiscount) {
                if (isInput) { searchRef.current?.blur(); setSearch(''); } return;
            }
            if (e.key === 'Enter' && !isInput && !showPayment && !showDiscount && items.length > 0) {
                e.preventDefault(); setShowPayment(true); return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !isInput) { e.preventDefault(); undo(); return; }
            if (e.key === 'd' && !isInput && !showPayment && !showDiscount && items.length > 0) {
                e.preventDefault(); setShowDiscount(true); return;
            }
            const catIndex = ['F1','F2','F3','F4','F5'].indexOf(e.key);
            if (catIndex !== -1 && !isInput && catIndex < categories.length) {
                e.preventDefault(); setActiveCategory(categories[catIndex].id);
            }
        }
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [items.length, showPayment, showDiscount, undo, categories]);

    const handleAdd = useCallback((p: PosProduct) => {
        sfx.add(); snapshot(); addItem({ product_id: p.id, product_name: p.name, sku: p.sku, price: p.price, discount: 0 });
    }, [snapshot, addItem]);
    const handleQty = useCallback((id: string, qty: number) => { snapshot(); updateQty(id, qty); }, [snapshot, updateQty]);
    const handleRemove = useCallback((id: string) => { snapshot(); removeItem(id); }, [snapshot, removeItem]);
    function handleClear() { snapshot(); clearCart(); }

    const visible = useMemo(() => products.filter(p => {
        const matchCat    = activeCategory === 'all' || p.category_id === activeCategory;
        const q           = deferredSearch.toLowerCase();
        const matchSearch = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
        return matchCat && matchSearch;
    }), [products, activeCategory, deferredSearch]);

    function handleBackToDashboard() {
        if (items.length > 0) {
            if (!window.confirm(t('pos.leavePosConfirm'))) return;
        }
        navigate('/dashboard');
    }

    return (
        <>
        <div className="pos-no-print flex h-full min-h-0 w-full flex-col overflow-hidden bg-bg text-text lg:flex-row">
            <ScanToast toast={scanToast} />

            {/* ── Left: product area ── */}
            <div className="flex flex-1 flex-col overflow-hidden">

                {/* Header */}
                <div className="flex h-auto min-h-14 flex-wrap items-center gap-2 border-b border-primary-border/40 px-3 py-2 sm:px-4 shrink-0 min-w-0">
                    <div className="flex items-center gap-2 shrink-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-primary-border bg-muted/40 p-0.5">
                            <BrandLogoMark
                                logoUrl={vendorBranding.logo_url}
                                useStaticFallback
                                vendorName={vendorBranding.vendor_name}
                                size="sm"
                                fallback="letter"
                                imgClassName="max-h-7 max-w-7"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={handleBackToDashboard}
                            className="flex items-center gap-1.5 h-8 ps-2 pe-2.5 rounded-lg border border-primary-border bg-muted text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-text transition-colors shrink-0"
                        >
                            <Home className="w-3.5 h-3.5 shrink-0" />
                            <span className="hidden sm:inline">{t('pos.backToDashboard')}</span>
                        </button>
                    </div>
                    <div className="relative min-w-0 flex-1 md:max-w-sm">
                        <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                        <input ref={searchRef} type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('pos.searchHint')} className="w-full h-8 bg-muted border border-primary-border rounded-lg ps-8 pe-8 text-sm text-text placeholder:text-muted-foreground focus:outline-none focus:border-primary-border focus:ring-2 focus:ring-primary/35 transition-colors" />
                        {search && <button onClick={() => setSearch('')} className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-text"><X className="w-3.5 h-3.5" /></button>}
                    </div>
                    <div className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
                        <OnlineBadge online={isOnline} />
                        <PosBranchSelector branches={branches} value={branchId} loading={branchesLoading} onSelect={selectBranch} />
                        <PosWarehouseSelector warehouses={warehouses} value={warehouseId} loading={Boolean(branchId) && warehousesLoading} onSelect={selectWarehouse} disabled={!branchId} />
                        <button
                            type="button"
                            onClick={() => setShowMobileCart(true)}
                            className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary-hover lg:hidden"
                        >
                            <ShoppingCart className="h-4 w-4" />
                            {t('pos.order')} ({itemCount})
                        </button>
                        <div className="hidden lg:flex items-center gap-3 text-[11px] text-muted-foreground ps-2 border-s border-primary-border">
                            <span><kbd className="text-muted-foreground">F1–F5</kbd> {t('pos.kbdCat')}</span>
                            <span><kbd className="text-muted-foreground">/</kbd> {t('pos.kbdSearch')}</span>
                            <span><kbd className="text-muted-foreground">D</kbd> {t('pos.kbdDiscount')}</span>
                            <span><kbd className="text-muted-foreground">⌃Z</kbd> {t('pos.kbdUndo')}</span>
                            <span><kbd className="text-muted-foreground">↵</kbd> {t('pos.kbdCharge')}</span>
                        </div>
                    </div>
                </div>

                {!branchesLoading && branches.length > 1 && !branchId && (
                    <div className="flex items-center gap-2 px-4 py-2 bg-muted border-b border-primary-border/40 shrink-0 text-[11px] text-primary">
                        {t('pos.selectBranchHint')}
                    </div>
                )}
                {!branchesLoading && branches.length === 0 && (
                    <div className="flex items-center gap-2 px-4 py-2 bg-muted border-b border-destructive shrink-0 text-[11px] text-destructive">
                        {t('pos.noBranches')}
                    </div>
                )}
                {branchId && !warehousesLoading && warehouses.length > 1 && !warehouseId && (
                    <div className="flex items-center gap-2 px-4 py-2 bg-muted border-b border-primary-border/40 shrink-0 text-[11px] text-primary">
                        {t('pos.selectWarehouseHint')}
                    </div>
                )}
                {branchId && !warehousesLoading && warehouses.length === 0 && (
                    <div className="flex items-center gap-2 px-4 py-2 bg-muted border-b border-destructive shrink-0 text-[11px] text-destructive">
                        {t('pos.noWarehouses')}
                    </div>
                )}

                {/* Category tabs */}
                <div className="flex items-center gap-1 px-4 py-2.5 border-b border-primary-border/40 overflow-x-auto shrink-0">
                    {categories.map((cat, i) => (
                        <button key={cat.id} onClick={() => setActiveCategory(cat.id)} className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all border border-transparent', activeCategory === cat.id ? 'bg-primary-bg text-primary border-primary-border' : 'text-muted-foreground hover:text-text hover:bg-muted')}>
                            {cat.name}
                            {i < 5 && (
                                <span
                                    className={cn(
                                        'text-[10px] font-normal',
                                        activeCategory === cat.id ? 'text-primary' : 'text-muted-foreground',
                                    )}
                                >
                                    F{i + 1}
                                </span>
                            )}
                        </button>
                    ))}
                </div>

                {/* Product grid */}
                <div className="flex-1 overflow-y-auto p-3 sm:p-4">
                    {loadingProducts ? (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                            {Array.from({ length: 12 }).map((_, i) => <ProductSkeleton key={i} />)}
                        </div>
                    ) : productsError ? (
                        <div className="flex flex-col items-center justify-center h-full gap-3">
                            <AlertCircle className="w-8 h-8 text-destructive" />
                            <p className="text-sm text-muted-foreground">{t('pos.failedLoadProducts')}</p>
                            <button onClick={() => refetchProducts()} className="text-xs bg-muted hover:bg-muted text-muted-foreground px-4 py-2 rounded-lg transition-colors">
                                {t('common.retry')}
                            </button>
                        </div>
                    ) : visible.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full">
                            <ShoppingCart className="w-8 h-8 text-muted-foreground mb-3" />
                            <p className="text-sm text-muted-foreground">{t('pos.noProducts')}</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                            {visible.map(p => (
                                <ProductCard key={p.id} product={p} qty={cartQtyMap.get(p.id) ?? 0} onAdd={handleAdd} />
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* ── Right: cart panel ── */}
            <div className="hidden w-full max-w-sm shrink-0 flex-col border-s border-primary-border bg-bg lg:flex">

                {/* Cart header */}
                <div className="flex items-center justify-between h-14 px-4 border-b border-primary-border/40 shrink-0">
                    <div className="flex items-center gap-2">
                        <h2 className="text-sm font-semibold text-text">{t('pos.order')}</h2>
                        {itemCount > 0 && <span className="text-[11px] text-muted-foreground">{itemCount} {itemCount !== 1 ? t('pos.items') : t('pos.item')}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                        {undoStack.length > 0 && (
                            <button onClick={undo} title="Undo (Ctrl+Z)" className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-muted-foreground transition-colors">
                                <Undo2 className="w-3.5 h-3.5" /> {t('pos.undo')}
                            </button>
                        )}
                        {items.length > 0 && (
                            <button onClick={handleClear} className="text-[11px] text-muted-foreground hover:text-destructive transition-colors">{t('pos.clear')}</button>
                        )}
                    </div>
                </div>

                {/* Customer picker */}
                <CustomerPicker />

                {/* Cart items */}
                <div className="flex-1 overflow-y-auto px-4">
                    {items.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full text-center">
                            <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center mb-3">
                                <ShoppingCart className="w-5 h-5 text-muted-foreground" />
                            </div>
                            <p className="text-sm font-medium text-muted-foreground">{t('pos.cartEmpty')}</p>
                            <p className="text-xs text-muted-foreground mt-1">{t('pos.cartEmptyHint')}</p>
                        </div>
                    ) : (
                        <>
                            {items.map(item => <CartLineItem key={item.product_id} item={item} onQty={handleQty} onRemove={handleRemove} />)}
                            <div ref={cartEndRef} />
                        </>
                    )}
                </div>

                {/* Totals + charge */}
                <div className="shrink-0 border-t border-primary-border/40">
                    <div className="space-y-2 px-4 pb-2 pt-4">
                        <div className="flex min-w-0 justify-between gap-3 text-xs text-muted-foreground">
                            <span className="min-w-0 truncate text-start">{t('pos.subtotal')}</span>
                            <span dir="ltr" className="shrink-0 tabular-nums text-end">
                                {fmtCurrency(sub)}
                            </span>
                        </div>

                        {discountValue > 0 ? (
                            <div className="flex min-w-0 items-center justify-between gap-3 text-xs">
                                <button onClick={() => setShowDiscount(true)} className="flex min-w-0 items-center gap-1 text-start text-muted-foreground transition-colors hover:text-text">
                                    <Tag className="h-3 w-3 shrink-0" />
                                    <span className="min-w-0 truncate">
                                        {t('pos.discount')}{' '}
                                        {discountType === 'percent'
                                            ? t('pos.discountPercent', { value: discountValue })
                                            : t('pos.discountFixed')}
                                    </span>
                                </button>
                                <div className="flex shrink-0 items-center gap-2">
                                    <span dir="ltr" className="tabular-nums text-muted-foreground">
                                        -{fmtCurrency(discAmt)}
                                    </span>
                                    <button onClick={() => { snapshot(); setDiscount('flat', 0); }} className="text-muted-foreground hover:text-destructive transition-colors"><X className="w-3 h-3" /></button>
                                </div>
                            </div>
                        ) : items.length > 0 && (
                            <button onClick={() => setShowDiscount(true)} className="flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-muted-foreground transition-colors">
                                <Tag className="w-3 h-3" /> {t('pos.addDiscount')} <kbd className="text-muted-foreground">D</kbd>
                            </button>
                        )}

                        <div className="flex min-w-0 justify-between gap-3 text-xs text-muted-foreground">
                            <span className="min-w-0 truncate text-start">{t('pos.tax', { rate: TAX_RATE * 100 })}</span>
                            <span dir="ltr" className="shrink-0 tabular-nums text-end">
                                {fmtCurrency(tax)}
                            </span>
                        </div>
                        <div className="flex min-w-0 justify-between gap-3 border-t border-primary-border/40 pt-2">
                            <span className="text-start text-sm font-semibold text-text">{t('pos.total')}</span>
                            <span dir="ltr" className="shrink-0 text-end text-sm font-bold tabular-nums text-primary">
                                {fmtCurrency(tot)}
                            </span>
                        </div>
                    </div>

                    <div className="p-4">
                        <button
                            disabled={
                                items.length === 0
                                || !branchId
                                || !warehouseId
                                || warehouses.length === 0
                                || branches.length === 0
                            }
                            onClick={() => { resetSubmit(); setOrderSuccess(null); setShowPayment(true); }}
                            className={cn(
                                'w-full h-12 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2',
                                items.length > 0 && branchId && warehouseId && warehouses.length > 0 && branches.length > 0
                                    ? 'bg-primary text-primary-foreground hover:bg-primary-hover active:scale-[0.98]'
                                    : 'bg-muted text-muted-foreground cursor-not-allowed'
                            )}
                        >
                            {items.length > 0 && branchId && warehouseId && warehouses.length > 0 && branches.length > 0
                                ? <><span>{t('pos.charge', { amount: fmtCurrency(tot) })}</span><ChevronRight className="h-4 w-4 rtl:rotate-180" /></>
                                : items.length > 0
                                    ? !branchId
                                        ? t('pos.selectBranch')
                                        : !warehouseId || warehouses.length === 0
                                            ? t('pos.selectWarehouse')
                                            : t('pos.chargeBtn')
                                    : t('pos.chargeBtn')
                            }
                        </button>
                    </div>
                </div>
            </div>

            {showMobileCart && (
                <div className="fixed inset-0 z-40 lg:hidden">
                    <button type="button" aria-label={t('common.close')} className="absolute inset-0 bg-black/60" onClick={() => setShowMobileCart(false)} />
                    <div className="absolute inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col rounded-t-2xl border border-primary-border bg-bg">
                        <div className="flex items-center justify-between border-b border-primary-border/40 px-4 py-3">
                            <h2 className="text-sm font-semibold text-text">{t('pos.order')}</h2>
                            <button type="button" onClick={() => setShowMobileCart(false)} className="rounded p-1 text-muted-foreground hover:text-text">
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <CustomerPicker />
                        <div className="flex-1 overflow-y-auto px-4">
                            {items.length === 0 ? (
                                <div className="flex h-full flex-col items-center justify-center text-center">
                                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
                                        <ShoppingCart className="h-5 w-5 text-muted-foreground" />
                                    </div>
                                    <p className="text-sm font-medium text-muted-foreground">{t('pos.cartEmpty')}</p>
                                </div>
                            ) : (
                                <>
                                    {items.map(item => <CartLineItem key={item.product_id} item={item} onQty={handleQty} onRemove={handleRemove} />)}
                                    <div ref={cartEndRef} />
                                </>
                            )}
                        </div>
                        <div className="shrink-0 border-t border-primary-border/40 p-4">
                            <button
                                disabled={items.length === 0 || !branchId || !warehouseId || warehouses.length === 0 || branches.length === 0}
                                onClick={() => { resetSubmit(); setOrderSuccess(null); setShowPayment(true); setShowMobileCart(false); }}
                                className={cn(
                                    'flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold transition-all',
                                    items.length > 0 && branchId && warehouseId && warehouses.length > 0 && branches.length > 0
                                        ? 'bg-primary text-primary-foreground hover:bg-primary-hover'
                                        : 'bg-muted text-muted-foreground cursor-not-allowed'
                                )}
                            >
                                {t('pos.charge', { amount: fmtCurrency(tot) })}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modals */}
            {showDiscount && <DiscountModal onClose={() => setShowDiscount(false)} />}
            {showPayment  && (
                <PaymentModal
                    total={tot}
                    onClose={() => { if (!submitting && !orderSuccess) { setShowPayment(false); resetSubmit(); } }}
                    onConfirm={(method) => submitOrder(method)}
                    submitting={submitting}
                    submitError={submitError}
                    success={orderSuccess}
                    onNewOrder={handleNewOrder}
                />
            )}
        </div>
        <ReceiptPrint
            order={pendingPrint}
            location={{
                branch: branchLabel,
                warehouse: warehouseLabel,
            }}
            branding={receiptBranding}
            currency={getTenantCurrencyCode()}
            autoPrint
            onAfterPrint={() => setPendingPrint(null)}
        />
        </>
    );
}
