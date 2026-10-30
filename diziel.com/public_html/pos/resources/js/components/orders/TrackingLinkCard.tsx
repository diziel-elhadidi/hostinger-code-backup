import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import {
    Copy, Check, Download, Share2, ExternalLink, QrCode, Link as LinkIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';

interface Props {
    url: string;
    title?: string;
    hint?: string;
    qrFilename?: string;
    shareTitle?: string;
    shareText?: string;
    defaultOpenQr?: boolean;
}

export default function TrackingLinkCard({
    url,
    title,
    hint,
    qrFilename = 'tracking',
    shareTitle,
    shareText,
    defaultOpenQr = false,
}: Props) {
    const { t } = useTranslation();
    const [copied, setCopied] = useState(false);
    const [showQr, setShowQr] = useState(defaultOpenQr);
    const qrRef = useRef<HTMLDivElement | null>(null);

    async function copy() {
        try {
            await navigator.clipboard.writeText(url);
        } catch {
            const el = document.createElement('textarea');
            el.value = url;
            document.body.appendChild(el);
            el.select();
            try { document.execCommand('copy'); } catch { /* ignore */ }
            document.body.removeChild(el);
        }
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
    }

    async function share() {
        if (typeof navigator.share === 'function') {
            try {
                await navigator.share({ title: shareTitle ?? title ?? '', text: shareText ?? '', url });
                return;
            } catch { /* fall through */ }
        }
        await copy();
    }

    function downloadQr() {
        const svg = qrRef.current?.querySelector('svg');
        if (!svg) return;
        const clone = svg.cloneNode(true) as SVGSVGElement;
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        const xml = new XMLSerializer().serializeToString(clone);
        const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
            const pad = 32, size = 512;
            const canvas = document.createElement('canvas');
            canvas.width = size + pad * 2; canvas.height = size + pad * 2;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, pad, pad, size, size);
            URL.revokeObjectURL(blobUrl);
            canvas.toBlob((png) => {
                if (!png) return;
                const dl = URL.createObjectURL(png);
                const a = document.createElement('a');
                a.href = dl; a.download = `${qrFilename}.png`;
                document.body.appendChild(a); a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(dl);
            }, 'image/png');
        };
        img.onerror = () => URL.revokeObjectURL(blobUrl);
        img.src = blobUrl;
    }

    return (
        <div className="relative overflow-hidden rounded-2xl border border-primary-border/50 bg-gradient-to-br from-primary-bg/40 via-card to-card dark:from-primary/5 dark:via-card dark:to-card shadow-sm dark:shadow-black/20">
            {/* Subtle top highlight */}
            <div className="absolute top-0 start-0 end-0 h-px bg-gradient-to-r from-transparent via-primary/20 to-transparent pointer-events-none" />

            {/* Main row */}
            <div className="flex items-center gap-3 px-4 py-3.5">
                {/* Brand icon */}
                <div className="w-9 h-9 rounded-xl bg-primary/10 dark:bg-primary/15 flex items-center justify-center shrink-0">
                    <LinkIcon className="w-4 h-4 text-primary" />
                </div>

                {/* URL info */}
                <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-primary/70 dark:text-primary/60 leading-none mb-1">
                        {title ?? t('orders.trackingTitle')}
                    </p>
                    <p className="text-[11px] font-mono text-text/60 dark:text-text/50 truncate" dir="ltr" title={url}>
                        {url}
                    </p>
                </div>

                {/* Icon action buttons */}
                <div className="flex items-center gap-1 shrink-0">
                    <IconBtn
                        icon={copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        label={copied ? t('orders.trackingCopied') : t('orders.trackingCopy')}
                        active={copied}
                        onClick={copy}
                    />
                    <IconBtn
                        icon={<ExternalLink className="w-3.5 h-3.5" />}
                        label={t('orders.trackingOpen')}
                        onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
                    />
                    <IconBtn
                        icon={<Share2 className="w-3.5 h-3.5" />}
                        label={t('orders.trackingShare')}
                        onClick={share}
                    />
                    <IconBtn
                        icon={<QrCode className="w-3.5 h-3.5" />}
                        label={t('orders.trackingQr')}
                        active={showQr}
                        onClick={() => setShowQr((v) => !v)}
                    />
                </div>
            </div>

            {/* QR panel — animated */}
            <AnimatePresence initial={false}>
                {showQr && (
                    <motion.div
                        key="qr-panel"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22, ease: 'easeOut' }}
                        className="overflow-hidden"
                    >
                        <div className="border-t border-primary-border/40 px-4 pb-5 pt-4 flex flex-col items-center gap-3 bg-bg/50 dark:bg-black/10">
                            <div
                                ref={qrRef}
                                className="rounded-2xl bg-white p-4 shadow-md shadow-black/8 dark:shadow-black/30"
                            >
                                <QRCodeSVG value={url} size={148} level="M" marginSize={1} />
                            </div>
                            {hint && (
                                <p className="text-[11px] text-muted-foreground text-center max-w-[260px] leading-relaxed">
                                    {hint}
                                </p>
                            )}
                            <button
                                type="button"
                                onClick={downloadQr}
                                className="flex items-center gap-1.5 h-8 px-3.5 rounded-xl bg-primary/10 dark:bg-primary/15 text-primary text-[11px] font-semibold hover:bg-primary/20 transition-colors"
                            >
                                <Download className="w-3.5 h-3.5" />
                                {t('orders.trackingDownload')}
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

function IconBtn({
    icon, label, onClick, active,
}: {
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
    active?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            title={label}
            className={cn(
                'w-8 h-8 rounded-xl flex items-center justify-center transition-all duration-150',
                active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-text hover:bg-muted border border-transparent hover:border-primary-border/50',
            )}
        >
            {icon}
        </button>
    );
}
