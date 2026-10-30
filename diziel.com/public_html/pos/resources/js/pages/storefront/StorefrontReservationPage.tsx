import { useState } from 'react';
import { useParams, useOutletContext, Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
    CalendarCheck, Clock, Users, Phone, Mail, MessageSquare,
    ArrowRight, CheckCircle2, Minus, Plus, ChevronLeft,
} from 'lucide-react';
import storefrontApi from '@/services/storefrontApi';
import { useTranslation } from 'react-i18next';
import { trackClientEventDeferred } from '@/lib/firebaseClient';
import { cn } from '@/lib/utils';

// ── Types ──────────────────────────────────────────────────────────────────────

interface VendorCtx {
    display_name?: string;
    name: string;
    logo_url: string | null;
    primary_color: string;
    reservations_enabled?: boolean;
    slug: string;
}

interface FormState {
    customer_name: string;
    customer_phone: string;
    customer_email: string;
    guests_count: number;
    reservation_date: string;
    reservation_time: string;
    special_request: string;
}

interface ConfirmedReservation {
    reference: string;
    reservation_date: string;
    reservation_time: string;
    guests_count: number;
}

type FormErrors = Partial<Record<keyof FormState, string>>;

// ── Time slots ─────────────────────────────────────────────────────────────────

const TIME_SLOTS = [
    '11:00', '11:30', '12:00', '12:30', '13:00', '13:30',
    '14:00', '14:30', '18:00', '18:30', '19:00', '19:30',
    '20:00', '20:30', '21:00', '21:30', '22:00',
];

function formatSlot(time: string): string {
    const [h, m] = time.split(':');
    const hour = parseInt(h, 10);
    return `${hour % 12 || 12}:${m} ${hour >= 12 ? 'PM' : 'AM'}`;
}

function todayString(): string {
    return new Date().toISOString().split('T')[0];
}

// ── Animation variants ─────────────────────────────────────────────────────────

const fadeUp = {
    initial: { opacity: 0, y: 24 },
    animate: { opacity: 1, y: 0 },
    exit:    { opacity: 0, y: -16 },
    transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] },
};

// ── Success Screen ─────────────────────────────────────────────────────────────

function SuccessScreen({
    reference,
    vendorSlug,
    reservationDate,
    reservationTime,
    guestsCount,
    onBookAnother,
}: {
    reference: string;
    vendorSlug: string;
    reservationDate: string;
    reservationTime: string;
    guestsCount: number;
    onBookAnother: () => void;
}) {
    const { t } = useTranslation();

    const formattedDate = new Date(reservationDate + 'T00:00:00').toLocaleDateString(undefined, {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    });

    const [h, m] = reservationTime.split(':');
    const hour = parseInt(h, 10);
    const formattedTime = `${hour % 12 || 12}:${m} ${hour >= 12 ? 'PM' : 'AM'}`;

    return (
        <motion.div {...fadeUp} className="flex flex-col items-center justify-center text-center gap-6 py-16 px-4">
            {/* Animated check */}
            <motion.div
                initial={{ scale: 0, rotate: -90 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 220, damping: 20, delay: 0.1 }}
                className="relative flex h-24 w-24 items-center justify-center"
            >
                <div className="absolute inset-0 rounded-full bg-green-500/15 border border-green-500/30 animate-pulse" />
                <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-green-500/20 border border-green-500/40">
                    <CheckCircle2 className="h-10 w-10 text-green-500" />
                </div>
            </motion.div>

            <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
            >
                <h2 className="text-2xl font-bold text-text mb-2">{t('reservation.successTitle')}</h2>
                <p className="text-muted-foreground">{t('reservation.successSubtitle')}</p>
            </motion.div>

            {/* Summary card */}
            <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="w-full max-w-sm rounded-2xl border border-primary-border bg-card shadow-lg overflow-hidden"
            >
                <div className="bg-primary/5 px-5 py-3 border-b border-primary-border">
                    <p className="text-xs text-muted-foreground">{t('reservation.reference')}</p>
                    <p className="text-xl font-mono font-bold text-text tracking-widest mt-0.5">{reference}</p>
                </div>
                <div className="px-5 py-4 space-y-3">
                    <div className="flex items-center gap-3 text-sm">
                        <CalendarCheck className="h-4 w-4 shrink-0 text-primary" />
                        <span className="text-text">{formattedDate}</span>
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                        <Clock className="h-4 w-4 shrink-0 text-primary" />
                        <span className="text-text">{formattedTime}</span>
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                        <Users className="h-4 w-4 shrink-0 text-primary" />
                        <span className="text-text">{guestsCount} guest{guestsCount !== 1 ? 's' : ''}</span>
                    </div>
                </div>
            </motion.div>

            <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.4 }}
                className="text-sm text-muted-foreground max-w-xs"
            >
                {t('reservation.successHint')}
            </motion.p>

            <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.45 }}
                className="flex flex-col sm:flex-row gap-3 w-full max-w-sm"
            >
                <Link
                    to={`/store/${vendorSlug}`}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-primary-border px-5 py-2.5 text-sm font-medium text-text hover:bg-muted transition-colors"
                >
                    <ChevronLeft className="h-4 w-4" />
                    {t('reservation.backToStore')}
                </Link>
                <button
                    type="button"
                    onClick={onBookAnother}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary-hover transition-colors shadow-lg shadow-primary/20"
                >
                    {t('reservation.bookAnother')}
                    <ArrowRight className="h-4 w-4" />
                </button>
            </motion.div>
        </motion.div>
    );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function StorefrontReservationPage() {
    const { t } = useTranslation();
    const { vendorSlug } = useParams<{ vendorSlug: string }>();
    const { vendor } = useOutletContext<{ vendor: VendorCtx | undefined }>();

    const [form, setForm] = useState<FormState>({
        customer_name: '',
        customer_phone: '',
        customer_email: '',
        guests_count: 2,
        reservation_date: '',
        reservation_time: '',
        special_request: '',
    });
    const [errors, setErrors] = useState<FormErrors>({});
    const [confirmed, setConfirmed] = useState<ConfirmedReservation | null>(null);

    const resetForm = () => {
        setForm({
            customer_name: '', customer_phone: '', customer_email: '',
            guests_count: 2, reservation_date: '', reservation_time: '', special_request: '',
        });
        setErrors({});
        setConfirmed(null);
    };

    const displayName = vendor?.display_name ?? vendor?.name ?? '';

    // If reservations disabled on vendor context, show unavailable
    if (vendor && vendor.reservations_enabled === false) {
        return (
            <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
                <CalendarCheck className="h-12 w-12 text-muted-foreground" />
                <h2 className="text-xl font-semibold text-text">{t('reservation.unavailableTitle')}</h2>
                <p className="text-muted-foreground">{t('reservation.unavailableSubtitle')}</p>
                <Link
                    to={`/store/${vendorSlug}`}
                    className="mt-2 inline-flex items-center gap-2 rounded-xl border border-primary-border px-5 py-2.5 text-sm font-medium text-text hover:bg-muted"
                >
                    <ChevronLeft className="h-4 w-4" />
                    {t('reservation.backToStore')}
                </Link>
            </div>
        );
    }

    const mutation = useMutation({
        mutationFn: (payload: object) =>
            storefrontApi
                .post(`/store/${vendorSlug}/reservations`, payload)
                .then((r) => r.data),
        onSuccess: (data) => {
            setConfirmed({
                reference: data.data.reference,
                reservation_date: data.data.reservation_date,
                reservation_time: data.data.reservation_time,
                guests_count: form.guests_count,
            });
            trackClientEventDeferred('reservation_created', { vendor_slug: vendorSlug });
        },
        onError: (err: any) => {
            const serverErrors = err?.response?.data?.errors ?? {};
            const mapped: FormErrors = {};
            for (const [k, v] of Object.entries(serverErrors)) {
                mapped[k as keyof FormState] = Array.isArray(v) ? v[0] : String(v);
            }
            setErrors(mapped);
        },
    });

    const setField = <K extends keyof FormState>(k: K, v: FormState[K]) => {
        setForm((p) => ({ ...p, [k]: v }));
        setErrors((p) => ({ ...p, [k]: undefined }));
    };

    const validate = (): boolean => {
        const errs: FormErrors = {};
        if (!form.customer_name.trim()) errs.customer_name = t('reservation.errors.nameRequired');
        if (!form.customer_phone.trim()) errs.customer_phone = t('reservation.errors.phoneRequired');
        if (!form.reservation_date) errs.reservation_date = t('reservation.errors.dateRequired');
        if (!form.reservation_time) errs.reservation_time = t('reservation.errors.timeRequired');
        setErrors(errs);
        return Object.keys(errs).length === 0;
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!validate()) return;
        mutation.mutate({
            customer_name:    form.customer_name.trim(),
            customer_phone:   form.customer_phone.trim(),
            customer_email:   form.customer_email.trim() || undefined,
            guests_count:     form.guests_count,
            reservation_date: form.reservation_date,
            reservation_time: form.reservation_time,
            special_request:  form.special_request.trim() || undefined,
        });
    };

    if (confirmed) {
        return (
            <div className="mx-auto max-w-lg px-4 py-12">
                <SuccessScreen
                    reference={confirmed.reference}
                    vendorSlug={vendorSlug ?? ''}
                    reservationDate={confirmed.reservation_date}
                    reservationTime={confirmed.reservation_time}
                    guestsCount={confirmed.guests_count}
                    onBookAnother={resetForm}
                />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-bg">
            {/* ── Hero ── */}
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.7 }}
                className="relative overflow-hidden"
            >
                {/* Cinematic background gradient */}
                <div className="absolute inset-0 bg-gradient-to-br from-primary/20 via-transparent to-transparent pointer-events-none" />
                <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/10 via-transparent to-transparent pointer-events-none" />

                <div className="relative mx-auto max-w-2xl px-4 pt-14 pb-10 text-center">
                    <motion.div
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                        className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-primary/15 border border-primary-border mb-5 shadow-lg"
                    >
                        <CalendarCheck className="h-7 w-7 text-primary" />
                    </motion.div>

                    <motion.h1
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.1, duration: 0.5 }}
                        className="text-3xl font-bold tracking-tight text-text sm:text-4xl"
                    >
                        {t('reservation.heroTitle')}
                    </motion.h1>
                    <motion.p
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.2, duration: 0.5 }}
                        className="mt-3 text-base text-muted-foreground"
                    >
                        {displayName
                            ? t('reservation.heroSubtitle', { name: displayName })
                            : t('reservation.heroSubtitleGeneric')}
                    </motion.p>
                </div>
            </motion.div>

            {/* ── Form Card ── */}
            <div className="mx-auto max-w-xl px-4 pb-16">
                <motion.form
                    initial={{ opacity: 0, y: 32 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.25, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    onSubmit={handleSubmit}
                    className="rounded-2xl border border-primary-border bg-card shadow-2xl shadow-black/5 overflow-hidden"
                >
                    {/* ── Section: Contact ── */}
                    <FormSection icon={<Phone className="h-4 w-4" />} title={t('reservation.sectionContact')}>
                        <FormField label={t('reservation.name')} error={errors.customer_name}>
                            <Input
                                value={form.customer_name}
                                onChange={(v) => setField('customer_name', v)}
                                placeholder={t('reservation.namePlaceholder')}
                                error={!!errors.customer_name}
                            />
                        </FormField>
                        <FormField label={t('reservation.phone')} error={errors.customer_phone}>
                            <Input
                                value={form.customer_phone}
                                onChange={(v) => setField('customer_phone', v)}
                                placeholder={t('reservation.phonePlaceholder')}
                                type="tel"
                                error={!!errors.customer_phone}
                            />
                        </FormField>
                        <FormField label={`${t('reservation.email')} (optional)`} error={errors.customer_email}>
                            <Input
                                value={form.customer_email}
                                onChange={(v) => setField('customer_email', v)}
                                placeholder={t('reservation.emailPlaceholder')}
                                type="email"
                                error={!!errors.customer_email}
                            />
                        </FormField>
                    </FormSection>

                    <Divider />

                    {/* ── Section: Guests ── */}
                    <FormSection icon={<Users className="h-4 w-4" />} title={t('reservation.sectionGuests')}>
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-sm font-medium text-text">{t('reservation.guestsLabel')}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{t('reservation.guestsHint')}</p>
                            </div>
                            <div className="flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setField('guests_count', Math.max(1, form.guests_count - 1))}
                                    className="h-9 w-9 rounded-full border border-primary-border bg-bg flex items-center justify-center text-text hover:bg-muted transition-colors"
                                >
                                    <Minus className="h-4 w-4" />
                                </button>
                                <span className="w-8 text-center text-xl font-semibold text-text">
                                    {form.guests_count}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setField('guests_count', Math.min(50, form.guests_count + 1))}
                                    className="h-9 w-9 rounded-full border border-primary-border bg-primary flex items-center justify-center text-primary-foreground hover:bg-primary-hover transition-colors"
                                >
                                    <Plus className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                    </FormSection>

                    <Divider />

                    {/* ── Section: Date ── */}
                    <FormSection icon={<CalendarCheck className="h-4 w-4" />} title={t('reservation.sectionDate')}>
                        <FormField label={t('reservation.dateLabel')} error={errors.reservation_date}>
                            <input
                                type="date"
                                value={form.reservation_date}
                                min={todayString()}
                                onChange={(e) => setField('reservation_date', e.target.value)}
                                className={cn(
                                    'h-10 w-full rounded-lg border bg-bg px-3 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary transition-colors',
                                    errors.reservation_date ? 'border-red-500' : 'border-primary-border'
                                )}
                            />
                        </FormField>
                    </FormSection>

                    <Divider />

                    {/* ── Section: Time ── */}
                    <FormSection icon={<Clock className="h-4 w-4" />} title={t('reservation.sectionTime')}>
                        {errors.reservation_time && (
                            <p className="text-xs text-red-500 mb-2">{errors.reservation_time}</p>
                        )}
                        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                            {TIME_SLOTS.map((slot) => (
                                <button
                                    key={slot}
                                    type="button"
                                    onClick={() => setField('reservation_time', slot)}
                                    className={cn(
                                        'rounded-lg border py-2 text-xs font-medium transition-all duration-150',
                                        form.reservation_time === slot
                                            ? 'border-primary bg-primary text-primary-foreground shadow-sm scale-105'
                                            : 'border-primary-border bg-bg text-muted-foreground hover:border-primary hover:text-text'
                                    )}
                                >
                                    {formatSlot(slot)}
                                </button>
                            ))}
                        </div>
                    </FormSection>

                    <Divider />

                    {/* ── Section: Special Request ── */}
                    <FormSection icon={<MessageSquare className="h-4 w-4" />} title={t('reservation.sectionRequest')}>
                        <textarea
                            value={form.special_request}
                            onChange={(e) => setField('special_request', e.target.value)}
                            rows={3}
                            placeholder={t('reservation.requestPlaceholder')}
                            maxLength={500}
                            className="w-full rounded-lg border border-primary-border bg-bg px-3 py-2.5 text-sm text-text placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                        />
                        <p className="text-right text-xs text-muted-foreground mt-1">
                            {form.special_request.length}/500
                        </p>
                    </FormSection>

                    {/* ── Submit ── */}
                    <div className="px-6 py-5 bg-muted/30 border-t border-primary-border">
                        {mutation.isError && (
                            <AnimatePresence>
                                <motion.p
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    className="text-sm text-red-500 mb-3"
                                >
                                    {(mutation.error as any)?.response?.data?.message ?? t('common.somethingWrong')}
                                </motion.p>
                            </AnimatePresence>
                        )}
                        <button
                            type="submit"
                            disabled={mutation.isPending}
                            className={cn(
                                'w-full rounded-xl py-3.5 text-sm font-semibold text-primary-foreground transition-all duration-200 flex items-center justify-center gap-2',
                                'bg-primary hover:bg-primary-hover active:scale-[0.98] shadow-lg shadow-primary/20',
                                mutation.isPending && 'opacity-70 cursor-not-allowed'
                            )}
                        >
                            {mutation.isPending ? (
                                <span className="flex items-center gap-2">
                                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                                    {t('reservation.submitting')}
                                </span>
                            ) : (
                                <>
                                    {t('reservation.submit')}
                                    <ArrowRight className="h-4 w-4" />
                                </>
                            )}
                        </button>
                        <p className="mt-3 text-center text-xs text-muted-foreground">
                            {t('reservation.submitHint')}
                        </p>
                    </div>
                </motion.form>
            </div>
        </div>
    );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function FormSection({
    icon,
    title,
    children,
}: {
    icon: React.ReactNode;
    title: string;
    children: React.ReactNode;
}) {
    return (
        <div className="px-6 py-5 space-y-4">
            <div className="flex items-center gap-2">
                <span className="text-primary">{icon}</span>
                <h3 className="text-sm font-semibold text-text">{title}</h3>
            </div>
            {children}
        </div>
    );
}

function FormField({
    label,
    error,
    children,
}: {
    label: string;
    error?: string;
    children: React.ReactNode;
}) {
    return (
        <div>
            <label className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</label>
            {children}
            {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
        </div>
    );
}

function Input({
    value,
    onChange,
    placeholder,
    type = 'text',
    error,
}: {
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
    type?: string;
    error?: boolean;
}) {
    return (
        <input
            type={type}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={cn(
                'h-10 w-full rounded-lg border bg-bg px-3 text-sm text-text placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary transition-colors',
                error ? 'border-red-500' : 'border-primary-border'
            )}
        />
    );
}

function Divider() {
    return <div className="border-t border-primary-border mx-0" />;
}
