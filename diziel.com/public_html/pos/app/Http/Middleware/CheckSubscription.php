<?php

namespace App\Http\Middleware;

use App\Models\Subscription;
use App\Services\NotificationService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\Response;

class CheckSubscription
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function handle(Request $request, Closure $next): Response
    {
        $vendor = $request->attributes->get('vendor');

        if (! $vendor) {
            return $next($request);
        }

        $subscription = Subscription::where('vendor_id', $vendor->id)
            ->latest()
            ->with('plan')
            ->first();

        if (! $subscription) {
            return $next($request);
        }

        // Auto-expire past end date.
        if (
            $subscription->expires_at
            && $subscription->expires_at->isPast()
            && ! in_array($subscription->status, ['expired', 'cancelled'])
        ) {
            $subscription->update(['status' => 'expired']);
            $subscription->status = 'expired';
        }

        $blocked = ['expired', 'past_due', 'suspended', 'cancelled'];

        if (in_array($subscription->status, $blocked)) {
            if (in_array($subscription->status, ['expired', 'past_due'])) {
                $this->maybeNotifyExpired($vendor->id, $subscription->plan?->name ?? 'your plan');
            }

            return response()->json([
                'message' => match ($subscription->status) {
                    'expired'   => 'Your subscription has expired. Please renew to continue.',
                    'past_due'  => 'Your subscription payment is overdue. Please renew to continue.',
                    'suspended' => 'Your account has been suspended. Please contact support.',
                    'cancelled' => 'Your subscription has been cancelled.',
                    default     => 'Subscription inactive.',
                },
                'code'   => 'subscription_' . $subscription->status,
                'status' => $subscription->status,
            ], 402);
        }

        // Warn when expiring within 7 days — once per day per vendor.
        if (
            $subscription->expires_at
            && $subscription->expires_at->isFuture()
            && now()->diffInDays($subscription->expires_at) <= 7
        ) {
            $this->maybeNotifyExpiring(
                $vendor->id,
                $subscription->plan?->name ?? 'your plan',
                $subscription->expires_at->toDateTimeString(),
                (int) now()->diffInDays($subscription->expires_at),
            );
        }

        $request->attributes->set('subscription', $subscription);

        return $next($request);
    }

    private function maybeNotifyExpired(string $vendorId, string $planName): void
    {
        $key = "sub_expired_notified:{$vendorId}";
        if (Cache::has($key)) {
            return;
        }

        $this->notifications->notifyVendor($vendorId, 'subscription_expired', [
            'title'   => 'Subscription expired',
            'message' => 'Your '.$planName.' plan has expired. Please renew.',
            'data'    => [
                'plan_name' => $planName,
            ],
        ]);

        Cache::put($key, true, now()->addDay());
    }

    private function maybeNotifyExpiring(string $vendorId, string $planName, string $expiresAt, int $daysLeft): void
    {
        $key = "sub_expiring_notified:{$vendorId}";
        if (Cache::has($key)) {
            return;
        }

        $this->notifications->notifyVendor($vendorId, 'subscription_expiring', [
            'title'   => 'Subscription expiring soon',
            'message' => $planName.' expires in '.$daysLeft.' day(s).',
            'data'    => [
                'plan_name'  => $planName,
                'expires_at' => $expiresAt,
                'days_left'  => $daysLeft,
            ],
        ]);

        Cache::put($key, true, now()->addDay());
    }
}
