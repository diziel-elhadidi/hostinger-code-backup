import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
    CalendarCheck, Clock, Users, Phone, Mail, Search, RefreshCw,
    CheckCircle2, XCircle, AlertCircle, Coffee, Ban, X,
    ChevronLeft, ChevronRight, FileText, LayoutList, CalendarDays,
    SlidersHorizontal, Globe, TrendingUp, CircleDot,
    Loader2, ArrowRight, MapPin,
} from 'lucide-react';
import api from '@/services/api';
import { cn } from '@/lib/utils';
import { trackClientEventDeferred } from '@/lib/firebaseClient';
import { useTranslation } from 'react-i18next';

// ── Types ──────────────────────────────────────────────────────────────────────

type ReservationStatus = 'pending' | 'confirmed' | 'seated' | 'completed' | 'cancelled' | 'no_show';
type ViewMode = 'list' | 'calendar';

interface StatusLog {
    id: string;
    from_status: ReservationStatus | null;
    to_status: ReservationStatus;
    changed_by: string | null;
    notes: string | null;
    created_at: string;
}

interface Reservation {
    id: string;
    reference: string;
    customer_name: string;
    customer_phone: string;
    customer_email: string | null;
    guests_count: number;
    reservation_date: string;
    reservation_time: string;
    special_request: string | null;
    status: ReservationStatus;
    source: string;
    notes: string | null;
    created_at: string;
    status_logs?: StatusLog[];
}

interface ReservationListResponse {
    data: Reservation[];
    meta: { current_page: number; per_page: number; total: number; last_page: number };
}

interface Stats {
    total: number;
    pending_today: number;
    confirmed_today: number;
    completed_today: number;
    no_shows_total: number;
    upcoming: number;
}

// ── Status config ──────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<ReservationStatus, {
    color: string;
    dot: string;
    icon: typeof CheckCircle2;
}> = {
    pending:   { color: 'bg-amber-500/15 text-amber-500 border-amber-500/30',     dot: 'bg-amber-400',   icon: AlertCircle },
    confirmed: { color: 'bg-blue-500/15 text-blue-500 border-blue-500/30',       dot: 'bg-blue-400',    icon: CheckCircle2 },
    seated:    { color: 'bg-purple-500/15 text-purple-500 border-purple-500/30', dot: 'bg-purple-400',  icon: Coffee },
    completed: { color: 'bg-green-500/15 text-green-500 border-green-500/30',    dot: 'bg-green-400',   icon: CheckCircle2 },
    cancelled: { color: 'bg-red-500/15 text-red-500 border-red-500/30',          dot: 'bg-red-400',     icon: XCircle },
    no_show:   { color: 'bg-zinc-500/15 text-muted-foreground border-primary-border', dot: 'bg-zinc-400', icon: Ban },
};

const ALLOWED_TRANSITIONS: Record<ReservationStatus, ReservationStatus[]> = {
    pending:   ['confirmed', 'cancelled'],
    confirmed: ['seated', 'cancelled', 'no_show'],
    seated:    ['completed', 'cancelled'],
    completed: [],
    cancelled: [],
    no_show:   [],
};

const ACTION_STYLES: Partial<Record<ReservationStatus, string>> = {
    confirmed: 'bg-blue-500 text-white hover:bg-blue-600 border-transparent',
    seated:    'bg-purple-500 text-white hover:bg-purple-600 border-transparent',
    completed: 'bg-green-500 text-white hover:bg-green-600 border-transparent',
    cancelled: 'bg-red-500/15 text-red-500 hover:bg-red-500/25 border-red-500/30',
    no_show:   'bg-zinc-500/15 text-muted-foreground hover:bg-zinc-500/25 border-primary-border',
};

const SOURCES = ['storefront', 'dashboard', 'manual'] as const;

// ── Helpers ────────────────────────────────────────────────────────────────────

function formatDate(dateStr: string, locale: string): string {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString(locale, {
        weekday: 'short', month: 'short', day: 'numeric',
    });
}

function formatDateLong(dateStr: string, locale: string): string {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString(locale, {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    });
}

function formatTime(timeStr: string, locale: string): string {
    const [h, m] = timeStr.split(':').map((x) => parseInt(x, 10));
    if (Number.isNaN(h)) return timeStr;
    const d = new Date();
    d.setHours(h, Number.isNaN(m) ? 0 : m, 0, 0);
    return d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}

function formatDateTime(dt: string, locale: string): string {
    return new Date(dt).toLocaleString(locale, {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
}

function weekDayShortLabels(locale: string): string[] {
    const base = new Date(2024, 0, 7);
    return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(base);
        d.setDate(base.getDate() + i);
        return d.toLocaleDateString(locale, { weekday: 'short' });
    });
}

function todayString(): string {
    return new Date().toISOString().split('T')[0];
}

// ── Animated counter ───────────────────────────────────────────────────────────

function AnimatedCount({ value }: { value: number }) {
    const [display, setDisplay] = useState(value);
    const rafRef = useRef<number>(0);
    const prev = useRef(value);

    useEffect(() => {
        const from = prev.current;
        prev.current = value;
        if (from === value) return;

        const duration = 400;
        const start = performance.now();
        const diff = value - from;

        const tick = (now: number) => {
            const progress = Math.min((now - start) / duration, 1);
            // Ease-out cubic
            const ease = 1 - Math.pow(1 - progress, 3);
            setDisplay(Math.round(from + diff * ease));
            if (progress < 1) rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(rafRef.current);
    }, [value]);

    return <>{display}</>;
}

// ── Status Badge ───────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: ReservationStatus }) {
    const { t } = useTranslation();
    const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
    const Icon = cfg.icon;
    return (
        <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium', cfg.color)}>
            <Icon className="h-3 w-3" />
            {t(`reservations.status.${status}`)}
        </span>
    );
}

// ── KPI Stats Cards ────────────────────────────────────────────────────────────

const KPI_CARDS = [
    {
        key: 'total' as keyof Stats,
        labelKey: 'reservations.stats.total',
        icon: CalendarCheck,
        gradient: 'from-primary/20 to-primary/5',
        iconColor: 'text-primary',
        border: 'border-primary/20',
    },
    {
        key: 'upcoming' as keyof Stats,
        labelKey: 'reservations.stats.upcoming',
        icon: TrendingUp,
        gradient: 'from-blue-500/20 to-blue-500/5',
        iconColor: 'text-blue-400',
        border: 'border-blue-500/20',
    },
    {
        key: 'pending_today' as keyof Stats,
        labelKey: 'reservations.stats.pendingToday',
        icon: AlertCircle,
        gradient: 'from-amber-500/20 to-amber-500/5',
        iconColor: 'text-amber-400',
        border: 'border-amber-500/20',
    },
    {
        key: 'confirmed_today' as keyof Stats,
        labelKey: 'reservations.stats.confirmedToday',
        icon: CheckCircle2,
        gradient: 'from-green-500/20 to-green-500/5',
        iconColor: 'text-green-400',
        border: 'border-green-500/20',
    },
    {
        key: 'no_shows_total' as keyof Stats,
        labelKey: 'reservations.stats.noShows',
        icon: Ban,
        gradient: 'from-red-500/20 to-red-500/5',
        iconColor: 'text-red-400',
        border: 'border-red-500/20',
    },
] as const;

function StatsRow({ stats, loading }: { stats: Stats | undefined; loading: boolean }) {
    const { t } = useTranslation();
    return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {KPI_CARDS.map((card, i) => {
                const Icon = card.icon;
                const val = stats?.[card.key] ?? 0;
                return (
                    <motion.div
                        key={card.key}
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.06, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                        className={cn(
                            'relative overflow-hidden rounded-xl border bg-gradient-to-br p-4',
                            card.gradient, card.border
                        )}
                    >
                        <div className="flex items-start justify-between mb-2">
                            <p className="text-xs font-medium text-muted-foreground leading-snug">{t(card.labelKey)}</p>
                            <Icon className={cn('h-4 w-4 shrink-0', card.iconColor)} />
                        </div>
                        <p className="text-2xl font-bold text-text tracking-tight">
                            {loading ? (
                                <span className="inline-block h-7 w-12 animate-pulse rounded bg-muted" />
                            ) : (
                                <AnimatedCount value={val} />
                            )}
                        </p>
                    </motion.div>
                );
            })}
        </div>
    );
}

// ── Reservation Timeline ───────────────────────────────────────────────────────

const TIMELINE_STATUS_ORDER: ReservationStatus[] = ['pending', 'confirmed', 'seated', 'completed'];

function TimelineSection({ reservation }: { reservation: Reservation }) {
    const { t, i18n } = useTranslation();
    const locale = i18n.resolvedLanguage || i18n.language || 'en';
    const logs = reservation.status_logs ?? [];
    const createdEntry = { id: '__created__', from_status: null, to_status: 'pending' as ReservationStatus, changed_by: null, notes: null, created_at: reservation.created_at };
    const allEntries = [createdEntry, ...logs];

    if (allEntries.length === 0) return null;

    return (
        <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">{t('reservations.actions.timeline')}</p>
            <div className="relative">
                <div className="absolute left-[9px] top-2 bottom-2 w-px bg-primary-border rtl:left-auto rtl:right-[9px]" />
                <div className="space-y-4">
                    {allEntries.map((entry, idx) => {
                        const cfg = STATUS_CONFIG[entry.to_status] ?? STATUS_CONFIG.pending;
                        const isLast = idx === allEntries.length - 1;
                        return (
                            <div key={entry.id} className="relative flex gap-3 items-start ps-6 rtl:ps-0 rtl:pe-6">
                                <span className={cn(
                                    'absolute start-0 rtl:start-auto rtl:end-0 top-1 h-[18px] w-[18px] rounded-full border-2 flex items-center justify-center',
                                    isLast
                                        ? 'border-primary bg-primary'
                                        : 'border-primary-border bg-bg'
                                )}>
                                    <span className={cn('h-2 w-2 rounded-full', isLast ? 'bg-primary-foreground' : cfg.dot)} />
                                </span>
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className={cn(
                                            'text-xs font-semibold',
                                            isLast ? 'text-text' : 'text-muted-foreground'
                                        )}>
                                            {entry.from_status === null
                                                ? t('reservations.timeline.created')
                                                : t('reservations.ui.transitionTo', { status: t(`reservations.status.${entry.to_status}`) })}
                                        </span>
                                        {entry.changed_by && (
                                            <span className="text-xs text-muted-foreground">{t('reservations.timeline.changedBy', { name: entry.changed_by })}</span>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-0.5">{formatDateTime(entry.created_at, locale)}</p>
                                    {entry.notes && (
                                        <p className="text-xs text-muted-foreground mt-1 italic">"{entry.notes}"</p>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

// ── Reservation Detail Drawer ──────────────────────────────────────────────────

function ReservationDrawer({
    reservationId,
    onClose,
    onUpdated,
}: {
    reservationId: string;
    onClose: () => void;
    onUpdated: () => void;
}) {
    const { t, i18n } = useTranslation();
    const locale = i18n.resolvedLanguage || i18n.language || 'en';
    const qc = useQueryClient();
    const [notes, setNotes] = useState('');
    const [pendingAction, setPendingAction] = useState<ReservationStatus | null>(null);

    const { data, isLoading } = useQuery<{ data: Reservation }>({
        queryKey: ['reservation-detail', reservationId],
        queryFn: () => api.get(`/reservations/${reservationId}`).then((r) => r.data),
        staleTime: 0,
    });

    const reservation = data?.data;

    useEffect(() => {
        if (reservation) setNotes(reservation.notes ?? '');
    }, [reservation?.id]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    const statusMutation = useMutation({
        mutationFn: ({ status, notes: n }: { status: string; notes?: string }) =>
            api.patch(`/reservations/${reservationId}/status`, { status, notes: n }).then((r) => r.data),
        onSuccess: (updated) => {
            qc.setQueryData(['reservation-detail', reservationId], updated);
            void qc.invalidateQueries({ queryKey: ['reservations'] });
            void qc.invalidateQueries({ queryKey: ['reservation-stats'] });
            trackClientEventDeferred('reservation_status_changed', { new_status: updated.data.status });
            onUpdated();
            setPendingAction(null);
        },
        onSettled: () => setPendingAction(null),
    });

    const nextStatuses = reservation ? (ALLOWED_TRANSITIONS[reservation.status] ?? []) : [];

    return (
        <div className="fixed inset-0 z-[70] flex">
            {/* Backdrop */}
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-black/60 backdrop-blur-sm"
                onClick={onClose}
            />

            {/* Panel */}
            <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', stiffness: 340, damping: 40 }}
                className="relative ml-auto flex h-full w-full max-w-md flex-col border-l border-primary-border bg-bg shadow-2xl"
            >
                {/* Header */}
                <div className="shrink-0 border-b border-primary-border/40 px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            {reservation ? (
                                <>
                                    <p className="text-xs font-mono text-muted-foreground">{reservation.reference}</p>
                                    <h2 className="text-lg font-semibold text-text truncate mt-0.5">{reservation.customer_name}</h2>
                                    <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                                        <StatusBadge status={reservation.status} />
                                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                            <CalendarCheck className="h-3 w-3" />
                                            {formatDate(reservation.reservation_date, locale)}
                                        </span>
                                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                            <Clock className="h-3 w-3" />
                                            {formatTime(reservation.reservation_time, locale)}
                                        </span>
                                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                            <Users className="h-3 w-3" />
                                            {reservation.guests_count}
                                        </span>
                                    </div>
                                </>
                            ) : (
                                <div className="space-y-1.5">
                                    <div className="h-3 w-24 animate-pulse rounded bg-muted" />
                                    <div className="h-5 w-40 animate-pulse rounded bg-muted" />
                                </div>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-text transition-colors"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                {/* Scrollable Content */}
                <div className="flex-1 overflow-y-auto">
                    {isLoading || !reservation ? (
                        <div className="p-5 space-y-4">
                            {Array.from({ length: 4 }).map((_, i) => (
                                <div key={i} className="h-20 animate-pulse rounded-xl border border-primary-border bg-card" />
                            ))}
                        </div>
                    ) : (
                        <div className="p-5 space-y-6">
                            {/* A. Customer Information */}
                            <section>
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">{t('reservations.actions.customerInfo')}</p>
                                <div className="rounded-xl border border-primary-border bg-card p-4 space-y-3">
                                    <InfoRow icon={<Users className="h-4 w-4" />} label={t('reservations.fields.name')} value={reservation.customer_name} />
                                    <InfoRow
                                        icon={<Phone className="h-4 w-4" />}
                                        label={t('reservations.fields.phone')}
                                        value={
                                            <a href={`tel:${reservation.customer_phone}`} className="hover:underline">
                                                {reservation.customer_phone}
                                            </a>
                                        }
                                    />
                                    {reservation.customer_email && (
                                        <InfoRow
                                            icon={<Mail className="h-4 w-4" />}
                                            label={t('reservations.fields.email')}
                                            value={
                                                <a href={`mailto:${reservation.customer_email}`} className="hover:underline truncate">
                                                    {reservation.customer_email}
                                                </a>
                                            }
                                        />
                                    )}
                                    <InfoRow
                                        icon={<Globe className="h-4 w-4" />}
                                        label={t('reservations.fields.source')}
                                        value={
                                            <span className="capitalize">
                                                {(SOURCES as readonly string[]).includes(reservation.source)
                                                    ? t(`reservations.sources.${reservation.source}`)
                                                    : reservation.source}
                                            </span>
                                        }
                                    />
                                </div>
                            </section>

                            {/* B. Reservation Details */}
                            <section>
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">{t('reservations.actions.reservationDetails')}</p>
                                <div className="rounded-xl border border-primary-border bg-card p-4 space-y-3">
                                    <InfoRow icon={<CalendarCheck className="h-4 w-4" />} label={t('reservations.fields.date')} value={formatDateLong(reservation.reservation_date, locale)} />
                                    <InfoRow icon={<Clock className="h-4 w-4" />} label={t('reservations.fields.time')} value={formatTime(reservation.reservation_time, locale)} />
                                    <InfoRow icon={<Users className="h-4 w-4" />} label={t('reservations.fields.guests')} value={t('reservations.fields.guestsCount', { count: reservation.guests_count })} />
                                    <InfoRow icon={<CircleDot className="h-4 w-4" />} label={t('reservations.actions.bookedOn')} value={formatDateTime(reservation.created_at, locale)} />
                                </div>
                            </section>

                            {/* C. Special Request */}
                            {reservation.special_request && (
                                <section>
                                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">{t('reservations.actions.specialRequest')}</p>
                                    <div className="relative rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 overflow-hidden">
                                        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-amber-500/10 via-transparent to-transparent pointer-events-none" />
                                        <p className="relative text-sm text-text leading-relaxed">{reservation.special_request}</p>
                                    </div>
                                </section>
                            )}

                            {/* D. Timeline */}
                            <section>
                                <TimelineSection reservation={reservation} />
                            </section>

                            {/* Internal Notes */}
                            <section>
                                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5 block">
                                    {t('reservations.actions.internalNotes')}
                                </label>
                                <textarea
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    rows={3}
                                    placeholder={t('reservations.actions.notesPlaceholder')}
                                    className="w-full rounded-lg border border-primary-border bg-bg px-3 py-2 text-sm text-text placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                                />
                            </section>
                        </div>
                    )}
                </div>

                {/* E. Sticky Footer — Quick Actions */}
                {reservation && nextStatuses.length > 0 && (
                    <div className="shrink-0 border-t border-primary-border/40 bg-bg/95 backdrop-blur-sm px-5 py-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2.5">{t('reservations.actions.quickActions')}</p>
                        <div className="flex flex-wrap gap-2">
                            {nextStatuses.map((s) => {
                                const Icon = STATUS_CONFIG[s].icon;
                                const isLoading = pendingAction === s && statusMutation.isPending;
                                return (
                                    <button
                                        key={s}
                                        type="button"
                                        disabled={statusMutation.isPending}
                                        onClick={() => {
                                            setPendingAction(s);
                                            statusMutation.mutate({ status: s, notes: notes || undefined });
                                        }}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-medium transition-all duration-150 active:scale-95',
                                            ACTION_STYLES[s] ?? 'border-primary-border text-text hover:bg-muted',
                                            statusMutation.isPending && 'opacity-60 cursor-not-allowed'
                                        )}
                                    >
                                        {isLoading
                                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            : <Icon className="h-3.5 w-3.5" />
                                        }
                                        {t(`reservations.status.${s}`)}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </motion.div>
        </div>
    );
}

function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
    return (
        <div className="flex items-start gap-3 text-sm">
            <span className="mt-0.5 shrink-0 text-primary">{icon}</span>
            <div className="min-w-0 flex-1">
                <span className="text-muted-foreground">{label}: </span>
                <span className="text-text">{value}</span>
            </div>
        </div>
    );
}

// ── Reservation Row ────────────────────────────────────────────────────────────

function ReservationRow({ reservation, onClick }: { reservation: Reservation; onClick: () => void }) {
    const { i18n } = useTranslation();
    const locale = i18n.resolvedLanguage || i18n.language || 'en';
    return (
        <motion.button
            layout
            type="button"
            onClick={onClick}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full text-left rounded-xl border border-primary-border bg-card px-4 py-3.5 hover:bg-muted/30 hover:border-primary/40 transition-all duration-150 group"
        >
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm text-text">{reservation.customer_name}</span>
                        <span className="text-xs font-mono text-muted-foreground">{reservation.reference}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                            <CalendarCheck className="h-3 w-3" />
                            {formatDate(reservation.reservation_date, locale)}
                        </span>
                        <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatTime(reservation.reservation_time, locale)}
                        </span>
                        <span className="flex items-center gap-1">
                            <Users className="h-3 w-3" />
                            {reservation.guests_count}
                        </span>
                        <span className="flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {reservation.customer_phone}
                        </span>
                    </div>
                </div>
                <div className="shrink-0 flex items-center gap-2">
                    <StatusBadge status={reservation.status} />
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
            </div>
            {reservation.special_request && (
                <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                    <FileText className="h-3 w-3 mt-0.5 shrink-0" />
                    <span className="line-clamp-1">{reservation.special_request}</span>
                </p>
            )}
        </motion.button>
    );
}

// ── Calendar View ──────────────────────────────────────────────────────────────

function CalendarView({
    reservations,
    onSelectDate,
    selectedDate,
}: {
    reservations: Reservation[];
    onSelectDate: (date: string | null) => void;
    selectedDate: string | null;
}) {
    const { t, i18n } = useTranslation();
    const locale = i18n.resolvedLanguage || i18n.language || 'en';
    const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
    const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());

    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const today = todayString();

    const byDate: Record<string, Reservation[]> = {};
    for (const r of reservations) {
        if (!byDate[r.reservation_date]) byDate[r.reservation_date] = [];
        byDate[r.reservation_date].push(r);
    }

    const prevMonth = () => {
        if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); }
        else setViewMonth((m) => m - 1);
    };
    const nextMonth = () => {
        if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
        else setViewMonth((m) => m + 1);
    };

    const monthLabel = new Date(viewYear, viewMonth).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
    const dayNames = weekDayShortLabels(locale);

    const daySelected = selectedDate && selectedDate.startsWith(`${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`);

    return (
        <div className="rounded-xl border border-primary-border bg-card overflow-hidden">
            {/* Month nav */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-primary-border/40">
                <button type="button" onClick={prevMonth} className="rounded-lg p-1.5 hover:bg-muted text-muted-foreground hover:text-text transition-colors">
                    <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                </button>
                <p className="text-sm font-semibold text-text">{monthLabel}</p>
                <button type="button" onClick={nextMonth} className="rounded-lg p-1.5 hover:bg-muted text-muted-foreground hover:text-text transition-colors">
                    <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                </button>
            </div>

            {/* Day headers */}
            <div className="grid grid-cols-7 border-b border-primary-border/40">
                {dayNames.map((d) => (
                    <div key={d} className="py-2 text-center text-xs font-medium text-muted-foreground">
                        {d}
                    </div>
                ))}
            </div>

            {/* Grid */}
            <div className="grid grid-cols-7">
                {Array.from({ length: firstDay }).map((_, i) => (
                    <div key={`empty-${i}`} className="min-h-[60px] border-r border-b border-primary-border/40" />
                ))}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                    const day = i + 1;
                    const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                    const dayReservations = byDate[dateStr] ?? [];
                    const isToday = dateStr === today;
                    const isSelected = dateStr === selectedDate;
                    const hasRes = dayReservations.length > 0;

                    const statusCounts = dayReservations.reduce<Partial<Record<ReservationStatus, number>>>((acc, r) => {
                        acc[r.status] = (acc[r.status] ?? 0) + 1;
                        return acc;
                    }, {});

                    return (
                        <button
                            key={dateStr}
                            type="button"
                            onClick={() => onSelectDate(isSelected ? null : dateStr)}
                            className={cn(
                                'min-h-[60px] p-1.5 border-r border-b border-primary-border/40 text-left transition-colors flex flex-col',
                                isSelected ? 'bg-primary/10' : 'hover:bg-muted/50',
                                (i + firstDay + 1) % 7 === 0 && 'border-r-0'
                            )}
                        >
                            <span className={cn(
                                'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium mb-1',
                                isToday ? 'bg-primary text-primary-foreground' : 'text-text',
                                isSelected && !isToday && 'bg-primary/20 text-primary'
                            )}>
                                {day}
                            </span>
                            {hasRes && (
                                <div className="flex flex-col gap-0.5 flex-1">
                                    {Object.entries(statusCounts).map(([st, cnt]) => (
                                        <span key={st} className={cn(
                                            'flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium leading-none',
                                            STATUS_CONFIG[st as ReservationStatus]?.color ?? ''
                                        )}>
                                            <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', STATUS_CONFIG[st as ReservationStatus]?.dot)} />
                                            {cnt}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Selected day reservations */}
            {selectedDate && daySelected && (byDate[selectedDate] ?? []).length > 0 && (
                <div className="border-t border-primary-border/40 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
                        {t('reservations.calendar.selectedSummary', { count: byDate[selectedDate].length, date: formatDateLong(selectedDate, locale) })}
                    </p>
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                        {(byDate[selectedDate] ?? [])
                            .sort((a, b) => a.reservation_time.localeCompare(b.reservation_time))
                            .map((r) => (
                                <div key={r.id} className="flex items-center gap-3 rounded-lg border border-primary-border bg-bg px-3 py-2 text-sm">
                                    <span className="text-xs font-medium text-muted-foreground w-16 shrink-0">{formatTime(r.reservation_time, locale)}</span>
                                    <span className="flex-1 font-medium text-text truncate">{r.customer_name}</span>
                                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                        <Users className="h-3 w-3" />{r.guests_count}
                                    </span>
                                    <StatusBadge status={r.status} />
                                </div>
                            ))}
                    </div>
                </div>
            )}
        </div>
    );
}

// ── Filters Panel ──────────────────────────────────────────────────────────────

function FiltersPanel({
    params,
    setParam,
    onClose,
}: {
    params: URLSearchParams;
    setParam: (k: string, v: string | null) => void;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const dateFrom = params.get('date_from') ?? '';
    const dateTo   = params.get('date_to') ?? '';
    const source   = params.get('source') ?? '';
    const today    = params.get('today') === '1';
    const upcoming = params.get('upcoming') === '1';

    return (
        <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-xl border border-primary-border bg-card p-4 shadow-lg space-y-4"
        >
            <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-text">{t('reservations.filters.advanced')}</p>
                <button type="button" onClick={onClose} className="text-muted-foreground hover:text-text">
                    <X className="h-4 w-4" />
                </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Date From */}
                <div>
                    <label className="block text-xs text-muted-foreground mb-1">{t('reservations.filters.fromDate')}</label>
                    <input
                        type="date"
                        value={dateFrom}
                        onChange={(e) => setParam('date_from', e.target.value || null)}
                        className="h-9 w-full rounded-lg border border-primary-border bg-bg px-3 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                </div>
                {/* Date To */}
                <div>
                    <label className="block text-xs text-muted-foreground mb-1">{t('reservations.filters.toDate')}</label>
                    <input
                        type="date"
                        value={dateTo}
                        onChange={(e) => setParam('date_to', e.target.value || null)}
                        className="h-9 w-full rounded-lg border border-primary-border bg-bg px-3 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                </div>
                {/* Source */}
                <div>
                    <label className="block text-xs text-muted-foreground mb-1">{t('reservations.filters.source')}</label>
                    <select
                        value={source}
                        onChange={(e) => setParam('source', e.target.value || null)}
                        className="h-9 w-full rounded-lg border border-primary-border bg-bg px-3 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                        <option value="">{t('reservations.sources.all')}</option>
                        {SOURCES.map((s) => (
                            <option key={s} value={s} className="capitalize">{t(`reservations.sources.${s}`)}</option>
                        ))}
                    </select>
                </div>
            </div>

            {/* Quick filters */}
            <div className="flex gap-2 flex-wrap">
                <button
                    type="button"
                    onClick={() => { setParam('today', today ? null : '1'); setParam('upcoming', null); }}
                    className={cn(
                        'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                        today ? 'bg-primary text-primary-foreground border-primary' : 'border-primary-border text-muted-foreground hover:bg-muted'
                    )}
                >
                    {t('reservations.filters.todayOnly')}
                </button>
                <button
                    type="button"
                    onClick={() => { setParam('upcoming', upcoming ? null : '1'); setParam('today', null); }}
                    className={cn(
                        'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                        upcoming ? 'bg-primary text-primary-foreground border-primary' : 'border-primary-border text-muted-foreground hover:bg-muted'
                    )}
                >
                    {t('reservations.filters.upcoming')}
                </button>
                <button
                    type="button"
                    onClick={() => { setParam('date_from', null); setParam('date_to', null); setParam('source', null); setParam('today', null); setParam('upcoming', null); }}
                    className="rounded-lg border border-primary-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted transition-colors"
                >
                    {t('reservations.filters.clearAll')}
                </button>
            </div>
        </motion.div>
    );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function ReservationsPage() {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const [searchParams, setSearchParams] = useSearchParams();
    const [showFilters, setShowFilters] = useState(false);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [calendarDate, setCalendarDate] = useState<string | null>(null);

    // URL-persisted state
    const activeStatus = searchParams.get('status') ?? '';
    const searchQuery  = searchParams.get('search') ?? '';
    const viewMode     = (searchParams.get('view') ?? 'list') as ViewMode;
    const page         = parseInt(searchParams.get('page') ?? '1', 10);
    const dateFrom     = searchParams.get('date_from') ?? '';
    const dateTo       = searchParams.get('date_to') ?? '';
    const sourceFilter = searchParams.get('source') ?? '';
    const todayOnly    = searchParams.get('today') === '1';
    const upcomingOnly = searchParams.get('upcoming') === '1';

    const setParam = useCallback((key: string, value: string | null) => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            if (value === null || value === '') next.delete(key);
            else next.set(key, value);
            if (key !== 'page') next.delete('page');
            return next;
        });
    }, [setSearchParams]);

    const setView = (v: ViewMode) => setParam('view', v);

    const activeFilterCount = [dateFrom, dateTo, sourceFilter, todayOnly ? '1' : '', upcomingOnly ? '1' : ''].filter(Boolean).length;

    const statusTabs = [
        { value: '', label: t('reservations.tabs.all') },
        { value: 'pending', label: t('reservations.tabs.pending') },
        { value: 'confirmed', label: t('reservations.tabs.confirmed') },
        { value: 'seated', label: t('reservations.tabs.seated') },
        { value: 'completed', label: t('reservations.tabs.completed') },
        { value: 'cancelled', label: t('reservations.tabs.cancelled') },
        { value: 'no_show', label: t('reservations.tabs.no_show') },
    ] as const;

    // Stats query
    const { data: statsData, isLoading: statsLoading } = useQuery<{ data: Stats }>({
        queryKey: ['reservation-stats'],
        queryFn: () => api.get('/reservations/stats').then((r) => r.data),
        staleTime: 60_000,
        refetchInterval: 120_000,
    });

    // List query
    const { data, isLoading, isFetching } = useQuery<ReservationListResponse>({
        queryKey: ['reservations', activeStatus, searchQuery, page, dateFrom, dateTo, sourceFilter, todayOnly, upcomingOnly],
        queryFn: () =>
            api.get('/reservations', {
                params: {
                    status:    activeStatus || undefined,
                    search:    searchQuery || undefined,
                    page,
                    per_page:  20,
                    date_from: dateFrom || undefined,
                    date_to:   dateTo || undefined,
                    source:    sourceFilter || undefined,
                    today:     todayOnly ? '1' : undefined,
                    upcoming:  upcomingOnly ? '1' : undefined,
                },
            }).then((r) => r.data),
        staleTime: 30_000,
        placeholderData: (prev) => prev,
    });

    // For calendar, fetch all without pagination when in calendar view
    const { data: calData } = useQuery<ReservationListResponse>({
        queryKey: ['reservations-all-calendar', activeStatus],
        queryFn: () =>
            api.get('/reservations', { params: { per_page: 200, status: activeStatus || undefined } }).then((r) => r.data),
        enabled: viewMode === 'calendar',
        staleTime: 60_000,
    });

    const reservations = data?.data ?? [];
    const total        = data?.meta.total ?? 0;
    const lastPage     = data?.meta.last_page ?? 1;
    const stats        = statsData?.data;

    return (
        <div className="flex flex-col gap-6 p-6 bg-bg text-text min-h-screen">
            {/* Header */}
            <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-semibold flex items-center gap-2">
                        <CalendarCheck className="h-5 w-5 text-primary" />
                        {t('reservations.title')}
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        {t('reservations.ui.subtitle', { total })}
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    {/* View toggle */}
                    <div className="flex items-center rounded-lg border border-primary-border bg-card p-0.5">
                        <button
                            type="button"
                            onClick={() => setView('list')}
                            className={cn(
                                'rounded-md px-3 py-1.5 text-xs font-medium transition-all flex items-center gap-1.5',
                                viewMode === 'list'
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-text'
                            )}
                        >
                            <LayoutList className="h-3.5 w-3.5" />
                            {t('reservations.ui.list')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setView('calendar')}
                            className={cn(
                                'rounded-md px-3 py-1.5 text-xs font-medium transition-all flex items-center gap-1.5',
                                viewMode === 'calendar'
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-text'
                            )}
                        >
                            <CalendarDays className="h-3.5 w-3.5" />
                            {t('reservations.ui.calendar')}
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            void qc.invalidateQueries({ queryKey: ['reservations'] });
                            void qc.invalidateQueries({ queryKey: ['reservation-stats'] });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-primary-border bg-card px-3 py-2 text-xs text-muted-foreground hover:bg-muted transition-colors"
                    >
                        <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
                        {t('reservations.ui.refresh')}
                    </button>
                </div>
            </div>

            {/* KPI Stats */}
            <StatsRow stats={stats} loading={statsLoading} />

            {/* Filters */}
            <div className="flex flex-col gap-3">
                <div className="flex gap-2 flex-wrap">
                    {/* Search */}
                    <div className="relative flex-1 min-w-[200px]">
                        <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <input
                            value={searchQuery}
                            onChange={(e) => setParam('search', e.target.value || null)}
                            placeholder={t('reservations.ui.searchExtended')}
                            className="h-9 w-full rounded-lg border border-primary-border bg-bg ps-9 pe-3 text-sm text-text placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                    </div>

                    {/* Advanced filters toggle */}
                    <button
                        type="button"
                        onClick={() => setShowFilters((v) => !v)}
                        className={cn(
                            'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors',
                            showFilters || activeFilterCount > 0
                                ? 'border-primary bg-primary/10 text-primary'
                                : 'border-primary-border text-muted-foreground hover:bg-muted'
                        )}
                    >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        {t('reservations.ui.filters')}
                        {activeFilterCount > 0 && (
                            <span className="ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">
                                {activeFilterCount}
                            </span>
                        )}
                    </button>
                </div>

                <AnimatePresence>
                    {showFilters && (
                        <FiltersPanel
                            params={searchParams}
                            setParam={setParam}
                            onClose={() => setShowFilters(false)}
                        />
                    )}
                </AnimatePresence>

                {/* Status tabs */}
                <div className="flex gap-1.5 flex-wrap">
                    {statusTabs.map((tab) => (
                        <button
                            key={tab.value}
                            type="button"
                            onClick={() => setParam('status', tab.value || null)}
                            className={cn(
                                'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                                activeStatus === tab.value
                                    ? 'bg-primary text-primary-foreground border-primary'
                                    : 'border-primary-border bg-card text-muted-foreground hover:bg-muted'
                            )}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Calendar or List */}
            {viewMode === 'calendar' ? (
                <CalendarView
                    reservations={calData?.data ?? []}
                    selectedDate={calendarDate}
                    onSelectDate={setCalendarDate}
                />
            ) : (
                <>
                    {isLoading ? (
                        <div className="space-y-2">
                            {Array.from({ length: 5 }).map((_, i) => (
                                <div key={i} className="h-20 animate-pulse rounded-xl border border-primary-border bg-card" />
                            ))}
                        </div>
                    ) : reservations.length === 0 ? (
                        <div className="flex flex-col items-center justify-center rounded-xl border border-primary-border bg-card py-20 gap-3">
                            <CalendarCheck className="h-10 w-10 text-muted-foreground" />
                            <p className="text-sm text-muted-foreground">{t('reservations.ui.noResults')}</p>
                            {(activeStatus || searchQuery || activeFilterCount > 0) && (
                                <button
                                    type="button"
                                    onClick={() => setSearchParams(new URLSearchParams())}
                                    className="text-xs text-primary hover:underline"
                                >
                                    {t('reservations.ui.clearAllFilters')}
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {reservations.map((r) => (
                                <ReservationRow
                                    key={r.id}
                                    reservation={r}
                                    onClick={() => setSelectedId(r.id)}
                                />
                            ))}
                        </div>
                    )}

                    {/* Pagination */}
                    {lastPage > 1 && (
                        <div className="flex items-center justify-between">
                            <button
                                type="button"
                                disabled={page <= 1}
                                onClick={() => setParam('page', String(page - 1))}
                                className="inline-flex items-center gap-1 rounded-lg border border-primary-border px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted disabled:opacity-40"
                            >
                                <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                                {t('reservations.ui.previous')}
                            </button>
                            <span className="text-sm text-muted-foreground">{page} / {lastPage}</span>
                            <button
                                type="button"
                                disabled={page >= lastPage}
                                onClick={() => setParam('page', String(page + 1))}
                                className="inline-flex items-center gap-1 rounded-lg border border-primary-border px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted disabled:opacity-40"
                            >
                                {t('reservations.ui.next')}
                                <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                            </button>
                        </div>
                    )}
                </>
            )}

            {/* Detail Drawer */}
            <AnimatePresence>
                {selectedId && (
                    <ReservationDrawer
                        key={selectedId}
                        reservationId={selectedId}
                        onClose={() => setSelectedId(null)}
                        onUpdated={() => {
                            void qc.invalidateQueries({ queryKey: ['reservations'] });
                        }}
                    />
                )}
            </AnimatePresence>
        </div>
    );
}
