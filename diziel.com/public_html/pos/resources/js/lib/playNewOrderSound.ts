import { getPublicAppUrl } from '@/lib/publicPath';

let lastPlayAt = 0;
const MIN_MS = 4000;

function playSoftBeep(): void {
    try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        const ctx = new Ctx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 880;
        gain.gain.value = 0.06;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.12);
        ctx.addEventListener('statechange', () => {
            if (ctx.state === 'closed') return;
            window.setTimeout(() => void ctx.close().catch(() => {}), 400);
        });
    } catch {
        /* ignore */
    }
}

/**
 * Plays `public/sounds/new-order.mp3` when present; otherwise a short in-browser beep.
 * Throttled to reduce spam. Respects autoplay policies (may stay silent until user gesture).
 */
export function playNewOrderSoundThrottled(src = '/sounds/new-order.mp3'): void {
    const now = Date.now();
    if (now - lastPlayAt < MIN_MS) return;
    lastPlayAt = now;

    try {
        const audio = new Audio(getPublicAppUrl(src));
        audio.volume = 0.45;
        audio.addEventListener('error', () => playSoftBeep(), { once: true });
        void audio.play().catch(() => playSoftBeep());
    } catch {
        playSoftBeep();
    }
}
