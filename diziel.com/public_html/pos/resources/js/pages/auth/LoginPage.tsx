import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useNavigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle, Loader2 } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from 'react-i18next';
import api from '@/services/api';
import { setDeviceToken } from '@/services/api';
import { getApiBaseUrl } from '@/lib/publicPath';
import { applyVendorPalette, clearVendorInlineTheme } from '@/lib/vendorThemeCss';
import { setFavicon, resetFavicon } from '@/lib/favicon';
import BrandLogoMark from '@/components/shared/BrandLogoMark';

interface PublicBrandingPayload {
    vendor_name?: string;
    logo_url?: string | null;
    primary_color: string;
    secondary_color: string;
}

function parseError(err: unknown, fallback: string): string {
    const resp = (err as any)?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors as Record<string, string[]>)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? fallback;
}

const IS_DEV = import.meta.env.DEV;

export default function LoginPage() {
    const navigate  = useNavigate();
    const location  = useLocation();
    const { setAuth, token } = useAuthStore();
    const { t } = useTranslation();

    const [email,    setEmail]    = useState('');
    const [password, setPassword] = useState('');
    const [showPw,   setShowPw]   = useState(false);
    const [loading,  setLoading]  = useState(false);
    const [error,    setError]    = useState<string | null>(null);
    const [publicBranding, setPublicBranding] = useState<PublicBrandingPayload | null>(null);

    const emailRef = useRef<HTMLInputElement>(null);
    const from = (location.state as any)?.from?.pathname ?? '/dashboard';

    useEffect(() => {
        const authError = sessionStorage.getItem('auth_error_message');
        if (authError) {
            setError(authError);
            sessionStorage.removeItem('auth_error_message');
        }

        if (token) {
            navigate(from, { replace: true });
            return;
        }
        emailRef.current?.focus();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (typeof window === 'undefined') return;
        clearVendorInlineTheme(document.documentElement);
        resetFavicon();
        const host = window.location.hostname;
        if (!host) return;
        let cancelled = false;
        axios
            .get<{ data: PublicBrandingPayload }>(
                `${getApiBaseUrl()}/public/vendor-branding`,
                { params: { host } }
            )
            .then((res) => {
                if (cancelled || !res.data?.data) return;
                const d = res.data.data;
                setPublicBranding(d);
                applyVendorPalette(document.documentElement, d.primary_color, d.secondary_color);
                setFavicon(d.logo_url ?? null);
            })
            .catch(() => {
                /* 404 or network — keep default theme */
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim() || !password) return;

        setLoading(true);
        setError(null);

        try {
            const { data } = await api.post('/auth/login', {
                email:    email.trim().toLowerCase(),
                password,
            });

            if (typeof data?.device_token === 'string' && data.device_token.trim() !== '') {
                setDeviceToken(data.device_token);
            }
            setAuth(data.user, data.token);
            navigate(from, { replace: true });
        } catch (err) {
            setError(parseError(err, t('auth.loginFailed')));
        } finally {
            setLoading(false);
        }
    };

    const fillDev = () => {
        setEmail('admin@demo.com');
        setPassword('password');
    };

    return (
        <div className="space-y-6">
            {/* Logo / brand */}
            <div className="text-center space-y-3">
                <div className="flex justify-center">
                    <div className="flex h-24 w-24 items-center justify-center rounded-2xl border border-primary-border bg-bg p-2 shadow-sm backdrop-blur-sm ring-1 ring-primary-border">
                        <BrandLogoMark
                            logoUrl={publicBranding?.logo_url}
                            useStaticFallback
                            vendorName={publicBranding?.vendor_name}
                            size="lg"
                            letter="P"
                            className="mx-auto"
                            imgClassName="h-full w-full max-w-none"
                        />
                    </div>
                </div>
                <div className="space-y-1">
                    {publicBranding?.vendor_name?.trim() ? (
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            {publicBranding.vendor_name.trim()}
                        </p>
                    ) : null}
                    <h1 className="text-xl font-semibold tracking-tight text-text">{t('auth.signInTo')}</h1>
                    <p className="text-sm text-muted-foreground">{t('auth.subtitle')}</p>
                </div>
            </div>

            {/* Card */}
            <div className="bg-bg border border-primary-border rounded-xl shadow-sm p-6 space-y-4">
                {/* Error */}
                {error && (
                    <div className="alert alert-danger">
                        <AlertCircle size={14} className="shrink-0 mt-px" />
                        <span>{error}</span>
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                    {/* Email */}
                    <div className="form-field">
                        <label htmlFor="email" className="form-label">{t('auth.email')}</label>
                        <input
                            id="email"
                            ref={emailRef}
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            placeholder={t('auth.emailPlaceholder')}
                            disabled={loading}
                            className="w-full"
                        />
                    </div>

                    {/* Password */}
                    <div className="form-field">
                        <label htmlFor="password" className="form-label">{t('auth.password')}</label>
                        <div className="relative">
                            <input
                                id="password"
                                type={showPw ? 'text' : 'password'}
                                autoComplete="current-password"
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                placeholder="••••••••"
                                disabled={loading}
                                className="w-full pe-10"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPw(v => !v)}
                                tabIndex={-1}
                                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-text transition-colors"
                                aria-label={showPw ? t('common.hidePassword') : t('common.showPassword')}
                            >
                                {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                        </div>
                    </div>

                    {/* Submit */}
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

            {/* Dev credentials hint */}
            {IS_DEV && (
                <div className="rounded-lg border border-dashed border-primary-border bg-muted px-4 py-3 space-y-2">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('auth.development')}</p>
                    <div className="text-xs text-muted-foreground font-mono space-y-0.5">
                        <p>Email: <span className="text-text">admin@demo.com</span></p>
                        <p>Password: <span className="text-text">password</span></p>
                    </div>
                    <button
                        type="button"
                        onClick={fillDev}
                        className="text-xs text-primary hover:underline"
                    >
                        {t('auth.fillCredentials')}
                    </button>
                </div>
            )}
        </div>
    );
}
