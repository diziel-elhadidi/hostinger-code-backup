export default function PageLoader() {
    return (
        <div className="flex flex-col gap-4 p-6 animate-pulse">
            <div className="h-7 w-48 rounded-lg bg-muted" />
            <div className="flex gap-3">
                <div className="h-8 w-32 rounded-md bg-muted" />
                <div className="h-8 w-24 rounded-md bg-muted" />
            </div>
            <div className="rounded-xl border border-primary-border/40 bg-card overflow-hidden">
                <div className="h-11 border-b border-primary-border/40 bg-muted/30" />
                {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-4 px-4 py-3.5 border-b border-primary-border/20 last:border-0">
                        <div className="h-3.5 rounded bg-muted" style={{ width: `${[45, 28, 36, 22, 30, 40][i % 6]}%` }} />
                        <div className="h-3 w-20 rounded bg-muted ms-auto" />
                    </div>
                ))}
            </div>
        </div>
    );
}
