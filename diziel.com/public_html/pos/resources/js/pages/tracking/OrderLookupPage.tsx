import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Hash, Loader2, Package2, Search, AlertCircle } from 'lucide-react';
import storefrontApi from '@/services/storefrontApi';

export default function OrderLookupPage() {
    const { vendorSlug } = useParams<{ vendorSlug: string }>();
    const navigate = useNavigate();

    const [value, setValue] = useState('');
    const [loading, setLoading] = useState(false);
    const [notFound, setNotFound] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        const raw = value.trim().replace(/^#/, '');
        // Accept: 35, 000035, ORD-000035, WEB-000007, ORD-260508-VSAE
        if (!raw || !/^([A-Za-z]{3}-)?[A-Za-z0-9-]+$/.test(raw)) return;

        setLoading(true);
        setNotFound(false);

        try {
            const res = await storefrontApi.get(`/store/${vendorSlug}/find/${encodeURIComponent(raw)}`);
            const token: string = res.data.data.tracking_token;
            navigate(`/track/${vendorSlug}/${token}`, { replace: true });
        } catch {
            setNotFound(true);
            setLoading(false);
        }
    }

    function handleInput(e: React.ChangeEvent<HTMLInputElement>) {
        // Accept digits, letters, dash and leading # — uppercase letters for clarity.
        const raw = e.target.value
            .replace(/[^\dA-Za-z#-]/g, '')
            .replace(/^(#+)/, '#')
            .toUpperCase();
        setValue(raw);
        if (notFound) setNotFound(false);
    }

    return (
        <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white dark:from-slate-950 dark:to-slate-900 flex flex-col items-center justify-center px-4">

            <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4 }}
                className="w-full max-w-sm"
            >
                {/* Icon */}
                <div className="mb-7 flex justify-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 shadow-sm">
                        <Package2 className="h-8 w-8 text-slate-500 dark:text-slate-400" />
                    </div>
                </div>

                {/* Heading */}
                <div className="mb-8 text-center">
                    <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                        Track your order
                    </h1>
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                        Enter your order number to see the latest status
                    </p>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="space-y-3">
                    <div className="relative">
                        <Hash className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                        <input
                            type="text"
                            autoFocus
                            placeholder="e.g. 42 or ORD-000035"
                            value={value}
                            onChange={handleInput}
                            disabled={loading}
                            spellCheck={false}
                            autoComplete="off"
                            className="w-full h-14 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-11 pr-4 text-lg font-semibold text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-slate-900/20 dark:focus:ring-white/20 focus:border-slate-400 dark:focus:border-slate-500 transition-all disabled:opacity-50"
                        />
                    </div>

                    {/* Error message */}
                    <AnimatePresence>
                        {notFound && (
                            <motion.div
                                key="err"
                                initial={{ opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0 }}
                                className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-400"
                            >
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                No order found with that number
                            </motion.div>
                        )}
                    </AnimatePresence>

                    <button
                        type="submit"
                        disabled={loading || !value.replace('#', '').trim()}
                        className="w-full h-14 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-[15px] flex items-center justify-center gap-2 transition-all hover:bg-slate-800 dark:hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98]"
                    >
                        {loading ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                            <>
                                <Search className="h-4 w-4" />
                                Track Order
                            </>
                        )}
                    </button>
                </form>

                {/* Footer */}
                <p className="mt-10 text-center text-[11px] text-slate-300 dark:text-slate-600 select-none">
                    Powered by Vendora
                </p>
            </motion.div>
        </div>
    );
}
