import { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle, Loader2, Shield } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import adminApi from '@/services/adminApi';
import { ADMIN_NAV_ROUTES } from '@/config/adminNavigation';
import { useTranslation } from 'react-i18next';
import BrandLogoMark from '@/components/shared/BrandLogoMark';

function parseError(err: unknown): string {
    const resp = (err as any)?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors as Record<string, string[]>)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? 'Login failed. Please try again.';
}

const IS_DEV = import.meta.env.DEV;

export default function AdminLoginPage() {
    const { t } = useTranslation();
    const navigate  = useNavigate();
    const location  = useLocation();
    const { setAdminAuth, adminToken } = useAuthStore();

    const [email,    setEmail]    = useState('');
    const [password, setPassword] = useState('');
    const [showPw,   setShowPw]   = useState(false);
    const [loading,  setLoading]  = useState(false);
    const [error,    setError]    = useState<string | null>(null);
    const emailRef = useRef<HTMLInputElement>(null);

    const from =
        (location.state as { from?: { pathname?: string } })?.from?.pathname ??
        ADMIN_NAV_ROUTES.dashboard;

    useEffect(() => {
        if (adminToken) { navigate(from, { replace: true }); return; }
        emailRef.current?.focus();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim() || !password) return;

        setLoading(true);
        setError(null);

        try {
            const { data } = await adminApi.post('/auth/login', {
                email:    email.trim().toLowerCase(),
                password,
            });
            setAdminAuth(data.user, data.token);
            navigate(from, { replace: true });
        } catch (err) {
            setError(parseError(err));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="dark min-h-screen flex items-center justify-center bg-bg p-4">
            <div className="w-full max-w-sm space-y-6">
                {/* Brand */}
                <div className="text-center space-y-3">
                    <div className="flex justify-center">
                        <div className="rounded-2xl border border-primary-border bg-bg px-5 py-4 shadow-sm ring-1 ring-primary-border">
                            <BrandLogoMark
                                useStaticFallback
                                size="lg"
                                fallback="shield"
                                letter="A"
                                className="mx-auto"
                            />
                        </div>
                    </div>
                    <div className="space-y-1">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {t('admin.login.badge')}
                        </p>
                        <h1 className="text-xl font-semibold text-text">{t('admin.login.title')}</h1>
                        <p className="text-sm text-muted-foreground">{t('admin.login.subtitle')}</p>
                    </div>
                </div>

                {/* Card */}
                <div className="bg-bg border border-primary-border rounded-xl p-6 space-y-4">
                    {error && (
                        <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2.5">
                            <AlertCircle size={15} className="shrink-0 mt-0.5" />
                            <span>{error}</span>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                        <div className="space-y-1.5">
                            <label htmlFor="email" className="text-sm font-medium text-text">{t('common.email')}</label>
                            <input
                                id="email"
                                ref={emailRef}
                                type="email"
                                autoComplete="email"
                                value={email}
                                onChange={e => setEmail(e.target.value)}
                                placeholder="admin@saas.com"
                                disabled={loading}
                                className="w-full h-9 px-3 rounded-lg border border-primary-border bg-muted text-text text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary-border disabled:opacity-50"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="password" className="text-sm font-medium text-text">{t('auth.password')}</label>
                            <div className="relative">
                                <input
                                    id="password"
                                    type={showPw ? 'text' : 'password'}
                                    autoComplete="current-password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    placeholder="••••••••"
                                    disabled={loading}
                                    className="w-full h-9 ps-3 pe-10 rounded-lg border border-primary-border bg-muted text-text text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary-border disabled:opacity-50"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPw(v => !v)}
                                    tabIndex={-1}
                                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-text transition-colors"
                                >
                                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                                </button>
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading || !email.trim() || !password}
                            className="w-full h-9 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                        >
                            {loading && <Loader2 size={14} className="animate-spin" />}
                            {loading ? t('auth.signingIn') : t('auth.signIn')}
                        </button>
                    </form>
                </div>

                {IS_DEV && (
                    <div className="rounded-lg border border-dashed border-primary-border bg-primary-bg px-4 py-3 space-y-1.5">
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('auth.development')}</p>
                        <div className="text-xs font-mono space-y-0.5 text-muted-foreground">
                            <p>Email: <span className="text-text">superadmin@saas.com</span></p>
                            <p>Password: <span className="text-text">superadmin123</span></p>
                        </div>
                        <button
                            type="button"
                            onClick={() => { setEmail('superadmin@saas.com'); setPassword('superadmin123'); }}
                            className="text-xs text-primary hover:underline"
                        >
                            {t('auth.fillCredentials')}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
