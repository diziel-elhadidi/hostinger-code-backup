import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
    BellRing, CheckCircle2, ChefHat, Clock,
    MapPin, Package2, PartyPopper, Search, Users, XCircle,
} from 'lucide-react';
import { useOrderTracking, type TrackingData, type TrackingStatusColor } from '@/hooks/useOrderTracking';

// ── Helpers ────────────────────────────────────────────────────────────────────

function fmt(amount: number, currency: string): string {
    try {
        return new Intl.NumberFormat(undefined, {
            style: 'currency',
            currency: currency.toUpperCase(),
            minimumFractionDigits: 2,
        }).format(amount);
    } catch {
        return `${currency} ${amount.toFixed(2)}`;
    }
}

// ── Color maps ─────────────────────────────────────────────────────────────────

const CARD_BG: Record<TrackingStatusColor, string> = {
    orange: 'from-orange-50 to-amber-50/60 ring-orange-200/60 dark:from-orange-950/40 dark:to-amber-950/20 dark:ring-orange-700/30',
    blue:   'from-blue-50 to-sky-50/60 ring-blue-200/60 dark:from-blue-950/40 dark:to-sky-950/20 dark:ring-blue-700/30',
    green:  'from-emerald-50 to-green-50/60 ring-emerald-200/60 dark:from-emerald-950/40 dark:to-green-950/20 dark:ring-emerald-700/30',
    red:    'from-rose-50 to-red-50/60 ring-red-200/60 dark:from-rose-950/40 dark:to-red-950/20 dark:ring-red-700/30',
};
const ICON_CLS: Record<TrackingStatusColor, string> = {
    orange: 'text-orange-500', blue: 'text-blue-500', green: 'text-emerald-500', red: 'text-rose-500',
};
const LABEL_CLS: Record<TrackingStatusColor, string> = {
    orange: 'text-orange-600 dark:text-orange-400',
    blue:   'text-blue-600 dark:text-blue-400',
    green:  'text-emerald-600 dark:text-emerald-400',
    red:    'text-rose-600 dark:text-rose-400',
};
const BAR_CLS: Record<TrackingStatusColor, string> = {
    orange: 'bg-orange-400', blue: 'bg-blue-500', green: 'bg-emerald-500', red: 'bg-rose-400',
};
const STEP_RING: Record<TrackingStatusColor, string> = {
    orange: 'border-orange-400 bg-orange-50 dark:bg-orange-950/60',
    blue:   'border-blue-400 bg-blue-50 dark:bg-blue-950/60',
    green:  'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60',
    red:    'border-rose-400 bg-rose-50 dark:bg-rose-950/60',
};
const DOT_CLS: Record<TrackingStatusColor, string> = {
    orange: 'bg-orange-400', blue: 'bg-blue-500', green: 'bg-emerald-500', red: 'bg-rose-500',
};

// ── Sub-components ─────────────────────────────────────────────────────────────

function StatusIcon({ icon, color, size = 'md' }: { icon: string; color: TrackingStatusColor; size?: 'sm' | 'md' }) {
    const cls = `${size === 'md' ? 'h-7 w-7' : 'h-5 w-5'} ${ICON_CLS[color]}`;
    if (icon === 'chef-hat')     return <ChefHat className={cls} />;
    if (icon === 'bell')         return <BellRing className={cls} />;
    if (icon === 'check-circle') return <CheckCircle2 className={cls} />;
    return <XCircle className={cls} />;
}

function Skeleton({ className }: { className: string }) {
    return <div className={`animate-pulse rounded-2xl bg-muted/60 ${className}`} />;
}

function EtaCountdown({ isoTime }: { isoTime: string }) {
    const [label, setLabel] = useState('');
    useEffect(() => {
        const tick = () => {
            const diff = new Date(isoTime).getTime() - Date.now();
            if (diff <= 0) { setLabel('Any moment…'); return; }
            const m = Math.floor(diff / 60_000);
            const s = Math.floor((diff % 60_000) / 1_000);
            setLabel(`${m}:${String(s).padStart(2, '0')}`);
        };
        tick();
        const id = setInterval(tick, 1_000);
        return () => clearInterval(id);
    }, [isoTime]);
    return <span className="font-mono font-bold tabular-nums">{label}</span>;
}

function CelebrationOverlay({ onDone }: { onDone: () => void }) {
    useEffect(() => {
        const t = setTimeout(onDone, 2_200);
        return () => clearTimeout(t);
    }, [onDone]);
    return (
        <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        >
            <motion.div
                className="relative flex flex-col items-center rounded-3xl bg-white dark:bg-slate-900 px-12 py-10 shadow-2xl text-center"
                initial={{ scale: 0.75, y: 24 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.8, opacity: 0 }}
                transition={{ type: 'spring', damping: 18 }}
            >
                <motion.div
                    className="mb-4"
                    animate={{ rotate: [0, -15, 15, -10, 10, 0] }}
                    transition={{ duration: 0.7, delay: 0.1 }}
                >
                    <PartyPopper className="h-14 w-14 text-emerald-500" />
                </motion.div>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-white">Your order is ready!</p>
                <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">Enjoy 🎉</p>
            </motion.div>
        </motion.div>
    );
}

// ── Loading skeleton ───────────────────────────────────────────────────────────

function LoadingSkeleton() {
    return (
        <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white dark:from-slate-950 dark:to-slate-900">
            <div className="mx-auto max-w-md px-4 py-10 space-y-4">
                <Skeleton className="h-14 w-full rounded-2xl" />
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-48 w-full" />
                <Skeleton className="h-36 w-full" />
                <Skeleton className="h-52 w-full" />
            </div>
        </div>
    );
}

// ── Not found state ────────────────────────────────────────────────────────────

function NotFound({ vendorSlug }: { vendorSlug?: string }) {
    return (
        <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white dark:from-slate-950 dark:to-slate-900 flex items-center justify-center px-4">
            <div className="w-full max-w-sm text-center">
                <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-slate-100 dark:bg-slate-800">
                    <Package2 className="h-10 w-10 text-slate-400" />
                </div>
                <p className="text-xl font-bold text-slate-900 dark:text-white">Order not found</p>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    This tracking link may be invalid or have expired.
                </p>
                {vendorSlug && (
                    <Link
                        to={`/track/${vendorSlug}`}
                        className="mt-6 inline-flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-3 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                        <Search className="h-4 w-4" />
                        Search by order number
                    </Link>
                )}
            </div>
        </div>
    );
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function OrderTrackingPage() {
    const { vendorSlug, trackingToken } = useParams<{ vendorSlug: string; trackingToken: string }>();
    const didCelebrate = useRef(false);
    const [showCelebration, setShowCelebration] = useState(false);

    const { data, isLoading, isError } = useOrderTracking({
        vendorSlug,
        trackingToken,
        onStatusChange: (status) => {
            if (status === 'completed' && !didCelebrate.current) {
                didCelebrate.current = true;
                setShowCelebration(true);
            }
        },
    });

    if (isLoading) return <LoadingSkeleton />;
    if (isError || !data) return <NotFound vendorSlug={vendorSlug} />;

    return <TrackingView data={data} vendorSlug={vendorSlug} onCelebrationDone={() => setShowCelebration(false)} showCelebration={showCelebration} />;
}

// ── Tracking view (split out to keep JSX readable) ────────────────────────────

function TrackingView({
    data,
    vendorSlug,
    showCelebration,
    onCelebrationDone,
}: {
    data: TrackingData;
    vendorSlug: string | undefined;
    showCelebration: boolean;
    onCelebrationDone: () => void;
}) {
    const color       = data.status.color as TrackingStatusColor;
    const currency    = data.currency ?? 'USD';
    const isCancelled = data.status.key === 'cancelled';
    const isCompleted = data.status.key === 'completed';
    const isTerminal  = data.is_terminal;
    const vendorColor = data.vendor.primary_color ?? '#111827';

    return (
        <div
            className="min-h-screen bg-gradient-to-b from-slate-50 to-white dark:from-slate-950 dark:to-slate-900"
            style={{ '--vendor-color': vendorColor } as React.CSSProperties}
        >
            {/* Celebration */}
            <AnimatePresence>
                {showCelebration && <CelebrationOverlay onDone={onCelebrationDone} />}
            </AnimatePresence>

            {/* Vendor header */}
            <header
                className="sticky top-0 z-10 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md"
            >
                <div
                    className="h-1 w-full"
                    style={{ background: vendorColor }}
                />
                <div className="mx-auto flex max-w-md items-center gap-3 px-4 py-3.5">
                    {data.vendor.logo_url ? (
                        <img
                            src={data.vendor.logo_url}
                            alt=""
                            className="h-8 w-8 rounded-lg object-cover flex-shrink-0"
                        />
                    ) : (
                        <div
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white text-xs font-bold"
                            style={{ background: vendorColor }}
                        >
                            {data.vendor.name.charAt(0).toUpperCase()}
                        </div>
                    )}
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white leading-none">
                            {data.vendor.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                            {data.order_number}
                        </p>
                    </div>
                    {!isTerminal && (
                        <LiveBadge />
                    )}
                </div>
            </header>

            {/* Content */}
            <main className="mx-auto max-w-md px-4 pb-12 pt-5 space-y-3">

                {/* ── Status card ── */}
                <motion.div
                    key={data.status.key}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4 }}
                    className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ring-1 p-6 ${CARD_BG[color]}`}
                >
                    <div className="flex items-start gap-4">
                        {/* Icon with pulse ring */}
                        <div className="relative flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-white dark:bg-slate-900 shadow-sm">
                            {!isCancelled && !isCompleted && (
                                <span className="absolute inset-0 rounded-2xl animate-ping opacity-30"
                                    style={{ background: vendorColor }} />
                            )}
                            <StatusIcon icon={data.status.icon} color={color} />
                        </div>

                        <div className="min-w-0 flex-1">
                            <AnimatePresence mode="wait">
                                <motion.p
                                    key={data.status.key}
                                    initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                                    transition={{ duration: 0.2 }}
                                    className={`text-[17px] font-extrabold leading-tight ${LABEL_CLS[color]}`}
                                >
                                    {data.status.label}
                                </motion.p>
                            </AnimatePresence>
                            <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
                                {data.status.description}
                            </p>

                            {/* ETA */}
                            {data.estimated_ready_at && !isCancelled && !isCompleted && (
                                <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/60 dark:bg-slate-800/60 px-3 py-1 text-[12px] font-medium text-slate-700 dark:text-slate-300">
                                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                                    Ready in&nbsp;<EtaCountdown isoTime={data.estimated_ready_at} />
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Progress bar */}
                    {!isCancelled && (
                        <div className="mt-5">
                            <div className="h-2 w-full overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/[0.08]">
                                <motion.div
                                    className={`h-full rounded-full ${BAR_CLS[color]}`}
                                    initial={{ width: 0 }}
                                    animate={{ width: `${data.status.progress}%` }}
                                    transition={{ duration: 0.9, ease: 'easeOut' }}
                                />
                            </div>
                            <div className="mt-1.5 flex justify-between text-[11px] text-slate-400">
                                <span>Placed</span>
                                <span className={`font-bold ${LABEL_CLS[color]}`}>{data.status.progress}%</span>
                            </div>
                        </div>
                    )}

                    {/* Queue position */}
                    {data.status.key === 'preparing' && data.queue_label && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            className="mt-4 flex items-center gap-2.5 rounded-xl bg-white/50 dark:bg-slate-900/40 px-3.5 py-2.5 text-[12px] text-slate-600 dark:text-slate-300"
                        >
                            <Users className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            {data.queue_label}
                        </motion.div>
                    )}
                </motion.div>

                {/* ── Cancelled banner ── */}
                {isCancelled && (
                    <motion.div
                        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                        className="flex items-start gap-3 rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/30 p-4"
                    >
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
                        <div>
                            <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">Order Cancelled</p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                                This order has been cancelled. Contact us if you have questions.
                            </p>
                        </div>
                    </motion.div>
                )}

                {/* ── Timeline ── */}
                <motion.div
                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 }}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-700/60 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
                >
                    <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
                        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                            Order Timeline
                        </p>
                    </div>
                    <div className="px-5 py-3 space-y-0">
                        {data.timeline.map((step, idx) => (
                            <div key={step.key} className="flex gap-3.5">
                                {/* Left spine */}
                                <div className="flex flex-col items-center">
                                    <div className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center">
                                        {step.done ? (
                                            <CheckCircle2 className={`h-5 w-5 ${ICON_CLS[color]}`} />
                                        ) : step.active && !step.cancelled ? (
                                            <div className={`relative flex h-5 w-5 items-center justify-center rounded-full border-2 ${STEP_RING[color]}`}>
                                                <span className={`h-2 w-2 rounded-full ${DOT_CLS[color]} animate-pulse`} />
                                            </div>
                                        ) : (
                                            <div className="h-5 w-5 rounded-full border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900" />
                                        )}
                                    </div>
                                    {idx < data.timeline.length - 1 && (
                                        <div className={`my-1 w-px flex-1 min-h-[12px] ${step.done ? (BAR_CLS[color] + ' opacity-40') : 'bg-slate-200 dark:bg-slate-700'}`} />
                                    )}
                                </div>
                                {/* Content */}
                                <div className="pb-3 min-w-0 flex-1">
                                    <p className={`text-[13px] font-semibold leading-tight ${step.done || step.active ? 'text-slate-900 dark:text-white' : 'text-slate-400 dark:text-slate-500'}`}>
                                        {step.label}
                                    </p>
                                    {step.message && (
                                        <p className="mt-0.5 text-[12px] text-slate-500">{step.message}</p>
                                    )}
                                    {step.timestamp && (
                                        <p className="mt-0.5 text-[11px] text-slate-400">
                                            {new Date(step.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                        </p>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </motion.div>

                {/* ── Order items ── */}
                <motion.div
                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.15 }}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-700/60 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
                >
                    <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
                        <p className="text-[13px] font-bold text-slate-900 dark:text-white">
                            Your Order
                        </p>
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {data.items.length} {data.items.length === 1 ? 'item' : 'items'}
                        </span>
                    </div>
                    <div>
                        {data.items.map((item, i) => (
                            <div
                                key={i}
                                className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-50 dark:border-slate-800/60 last:border-0"
                            >
                                <div className="flex items-start gap-2.5 min-w-0">
                                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-500">
                                        {item.qty}
                                    </span>
                                    <p className="truncate text-[13px] font-medium text-slate-800 dark:text-slate-200">
                                        {item.name}
                                    </p>
                                </div>
                                <p className="shrink-0 text-[13px] font-bold text-slate-900 dark:text-white">
                                    {fmt(item.total, currency)}
                                </p>
                            </div>
                        ))}
                    </div>
                    <div className="flex items-center justify-between px-5 py-4 bg-slate-50/80 dark:bg-slate-800/40">
                        <span className="text-[13px] font-semibold text-slate-600 dark:text-slate-400">Total</span>
                        <span className="text-lg font-extrabold text-slate-900 dark:text-white">
                            {fmt(data.total, currency)}
                        </span>
                    </div>
                </motion.div>

                {/* ── Branch ── */}
                {data.branch.name && (
                    <motion.div
                        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.2 }}
                        className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/60 bg-white dark:bg-slate-900 px-4 py-3 text-[13px] text-slate-600 dark:text-slate-400"
                    >
                        <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
                        {data.branch.name}
                    </motion.div>
                )}

                {/* ── Footer ── */}
                {!isTerminal ? (
                    <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200/80 dark:border-slate-700/60 bg-white dark:bg-slate-900 px-4 py-3 text-[12px] text-slate-400">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        Updates automatically every 10 seconds
                    </div>
                ) : (
                    <div className="pt-1 text-center">
                        <p className="text-[12px] text-slate-400 dark:text-slate-500">
                            Thank you for your order
                        </p>
                    </div>
                )}

                {/* Track another order */}
                {vendorSlug && (
                    <div className="flex justify-center">
                        <Link
                            to={`/track/${vendorSlug}`}
                            className="inline-flex items-center gap-1.5 text-[12px] text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-400 transition-colors"
                        >
                            <Search className="h-3 w-3" />
                            Track another order
                        </Link>
                    </div>
                )}

                {/* Powered by */}
                <div className="flex justify-center pt-1">
                    <p className="text-[11px] text-slate-300 dark:text-slate-600 select-none">
                        Powered by Vendora
                    </p>
                </div>

            </main>
        </div>
    );
}

// ── Live badge ─────────────────────────────────────────────────────────────────

function LiveBadge() {
    return (
        <div className="flex items-center gap-1.5 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1">
            <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Live</span>
        </div>
    );
}
