import { useOutletContext } from 'react-router-dom';
import { ShieldCheck, Truck, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function StorefrontAboutPage() {
    const { t } = useTranslation();
    const { vendor } = useOutletContext<{
        vendor:
            | {
                name: string;
                display_name?: string;
                about_title: string | null;
                about_content: string | null;
            }
            | undefined;
    }>();

    const highlights = [
        { icon: ShieldCheck, title: t('storefront.about.highlights.quality.title'), text: t('storefront.about.highlights.quality.text') },
        { icon: Truck, title: t('storefront.about.highlights.delivery.title'), text: t('storefront.about.highlights.delivery.text') },
        { icon: Wallet, title: t('storefront.about.highlights.pricing.title'), text: t('storefront.about.highlights.pricing.text') },
    ];

    return (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
            <section className="rounded-3xl border border-primary-border bg-card p-8">
                <h1 className="text-3xl font-bold text-text">
                    {vendor?.about_title || t('storefront.about.title', { brand: vendor?.display_name ?? vendor?.name ?? t('storefront.home.hero.defaultTitle') })}
                </h1>
                <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
                    {vendor?.about_content ||
                        t('storefront.about.defaultDescription')}
                </p>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {highlights.map(({ icon: Icon, title, text }) => (
                    <article key={title} className="rounded-2xl border border-primary-border bg-card p-6">
                        <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                            <Icon className="h-5 w-5" />
                        </div>
                        <h2 className="text-lg font-semibold text-text">{title}</h2>
                        <p className="mt-2 text-sm text-muted-foreground">{text}</p>
                    </article>
                ))}
            </section>
        </div>
    );
}
