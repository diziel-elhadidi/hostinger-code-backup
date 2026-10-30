import { useOutletContext } from 'react-router-dom';
import { Mail, MapPin, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function StorefrontContactPage() {
    const { t } = useTranslation();
    const { vendor } = useOutletContext<{
        vendor:
            | {
                name: string;
                display_name?: string;
                contact_phone: string | null;
                contact_email: string | null;
                contact_address: string | null;
            }
            | undefined;
    }>();

    return (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="rounded-3xl border border-primary-border bg-card p-8">
                    <h1 className="text-3xl font-bold text-text">
                        {t('storefront.contact.title', { brand: vendor?.display_name ?? vendor?.name ?? t('storefront.home.hero.defaultTitle') })}
                    </h1>
                    <p className="mt-3 text-sm text-muted-foreground">
                        {t('storefront.contact.subtitle')}
                    </p>

                    <div className="mt-6 space-y-4">
                        <div className="flex items-center gap-3 text-sm text-text">
                            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-primary-border bg-bg">
                                <Phone className="h-4 w-4 text-muted-foreground" />
                            </div>
                            {vendor?.contact_phone || t('storefront.contact.fallbackPhone')}
                        </div>
                        <div className="flex items-center gap-3 text-sm text-text">
                            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-primary-border bg-bg">
                                <Mail className="h-4 w-4 text-muted-foreground" />
                            </div>
                            {vendor?.contact_email || t('storefront.contact.fallbackEmail')}
                        </div>
                        <div className="flex items-center gap-3 text-sm text-text">
                            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-primary-border bg-bg">
                                <MapPin className="h-4 w-4 text-muted-foreground" />
                            </div>
                            {vendor?.contact_address || t('storefront.contact.fallbackAddress')}
                        </div>
                    </div>
                </section>

                <section className="rounded-3xl border border-primary-border bg-card p-8">
                    <h2 className="text-xl font-semibold text-text">{t('storefront.contact.sendMessage')}</h2>
                    <div className="mt-4 space-y-3">
                        <input className="w-full rounded-xl border border-primary-border bg-bg px-4 py-2.5 text-sm text-text" placeholder={t('storefront.contact.placeholders.name')} />
                        <input className="w-full rounded-xl border border-primary-border bg-bg px-4 py-2.5 text-sm text-text" placeholder={t('storefront.contact.placeholders.email')} />
                        <textarea rows={5} className="w-full rounded-xl border border-primary-border bg-bg px-4 py-2.5 text-sm text-text" placeholder={t('storefront.contact.placeholders.message')} />
                        <button className="inline-flex items-center rounded-xl border border-primary-border bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
                            {t('storefront.contact.sendButton')}
                        </button>
                    </div>
                </section>
            </div>
        </div>
    );
}
