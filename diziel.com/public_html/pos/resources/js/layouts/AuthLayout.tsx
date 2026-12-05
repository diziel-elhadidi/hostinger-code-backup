import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';

export default function AuthLayout() {
    return (
        <div className="relative min-h-screen overflow-hidden bg-muted">
            <div
                className="pointer-events-none absolute inset-0 opacity-[0.35] dark:opacity-25"
                aria-hidden
            >
                <div className="absolute -top-32 left-1/2 h-[420px] w-[min(100%,720px)] -translate-x-1/2 rounded-[100%] bg-primary blur-3xl" />
                <div className="absolute bottom-0 right-0 h-64 w-64 translate-x-1/4 translate-y-1/4 rounded-full bg-primary blur-3xl" />
            </div>
            <div className="relative flex min-h-screen items-center justify-center p-4 sm:p-6">
                <div className="w-full max-w-sm">
                    <Suspense fallback={null}>
                        <Outlet />
                    </Suspense>
                </div>
            </div>
        </div>
    );
}
