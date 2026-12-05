import { defineConfig, loadEnv } from 'vite';
import laravel from 'laravel-vite-plugin';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Vite `base` = public URL of `public/build/`.
 * Example: app at https://domain/pos/public → `/pos/public/build/`
 *
 * Prefer `VITE_APP_BASE=/pos/public` (no trailing slash).
 * Legacy: `VITE_APP_BASE_PATH=/pos/public/` → `/pos/public/build/`
 */
function computeViteBase(env) {
    const appBase = (env.VITE_APP_BASE || '').trim().replace(/\/+$/, '');
    if (appBase) {
        const normalized = appBase.startsWith('/') ? appBase : `/${appBase}`;
        return `${normalized}/build/`;
    }

    const legacy = (env.VITE_APP_BASE_PATH || '').trim();
    if (legacy && legacy !== '/') {
        const norm = legacy.replace(/\/+$/, '');
        if (/\/build$/i.test(norm)) {
            return `${norm}/`;
        }
        return `${norm}/build/`;
    }

    return '/';
}

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');
    let base = computeViteBase(env);
    if (!base.endsWith('/')) {
        base += '/';
    }

    return {
        base,
        resolve: {
            alias: {
                '@': path.resolve(__dirname, 'resources/js'),
            },
        },
        plugins: [
            laravel({
                input: ['resources/css/app.css', 'resources/js/app.tsx'],
                refresh: true,
            }),
            react(),
            tailwindcss(),
        ],
        server: {
            watch: {
                ignored: ['**/storage/framework/views/**'],
            },
        },
        // Shared hosting often hits thread / memory limits; esbuild then dies with EPIPE.
        build: {
            reportCompressedSize: false,
            chunkSizeWarningLimit: 1200,
            rollupOptions: {
                maxParallelFileOps: 1,
                output: {
                    /** Smaller entry chunk = less risk of truncated uploads / proxy limits on shared hosting. */
                    manualChunks(id) {
                        if (!id.includes('node_modules')) return;
                        if (id.includes('react-dom')) return 'react-dom';
                        if (id.includes('node_modules/react/')) return 'react';
                        if (id.includes('react-router')) return 'react-router';
                        if (id.includes('@tanstack/react-query')) return 'tanstack-query';
                        if (id.includes('framer-motion')) return 'framer-motion';
                        if (id.includes('recharts')) return 'recharts';
                        if (id.includes('axios')) return 'axios';
                        if (id.includes('i18next') || id.includes('react-i18next')) return 'i18n';
                        if (id.includes('firebase')) return 'firebase';
                        if (id.includes('lucide-react')) return 'lucide';
                        if (id.includes('zustand')) return 'zustand';
                        if (id.includes('@radix-ui')) return 'radix';
                        return 'vendor';
                    },
                },
            },
        },
    };
});
