import { useTranslation } from 'react-i18next';

interface Props {
    title: string;
    description?: string;
}

export default function AdminPlaceholderPage({ title, description }: Props) {
    const { t } = useTranslation();
    return (
        <div className="max-w-lg">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
                {description ?? t('admin.common.notImplemented')}
            </p>
        </div>
    );
}
