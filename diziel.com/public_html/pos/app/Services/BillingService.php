<?php

namespace App\Services;

use App\Models\BillingPayment;
use App\Models\Invoice;
use App\Models\Subscription;
use App\Models\Vendor;
use Illuminate\Support\Facades\DB;

class BillingService
{
    public function __construct(private readonly PlatformFinanceService $platformFinance) {}

    /**
     * Mark a billing payment as paid.
     * Activates/renews linked subscription and closes linked invoice.
     */
    public function markPaid(BillingPayment $payment): BillingPayment
    {
        DB::transaction(function () use ($payment) {
            $payment->update([
                'status'  => 'paid',
                'paid_at' => now(),
            ]);

            if ($payment->subscription_id) {
                $this->renewSubscription($payment->subscription_id);
            }

            if ($payment->invoice_id) {
                Invoice::where('id', $payment->invoice_id)->update([
                    'status'  => 'paid',
                    'paid_at' => now(),
                ]);
            }

            $this->platformFinance->recordFromBillingPayment($payment->fresh());
        });

        return $payment->fresh();
    }

    /**
     * Mark a billing payment as failed.
     * Moves linked subscription to past_due if currently active/trial.
     */
    public function markFailed(BillingPayment $payment): BillingPayment
    {
        DB::transaction(function () use ($payment) {
            $payment->update(['status' => 'failed']);

            if ($payment->subscription_id) {
                $sub = Subscription::find($payment->subscription_id);
                if ($sub && in_array($sub->status, ['active', 'trial'])) {
                    $sub->update(['status' => 'past_due']);
                    Vendor::where('id', $sub->vendor_id)->update(['subscription_status' => 'past_due']);
                }
            }
        });

        return $payment->fresh();
    }

    private function renewSubscription(string $subscriptionId): void
    {
        $sub = Subscription::with('plan')->find($subscriptionId);
        if (! $sub) {
            return;
        }

        // Extend from current expiry (if in future) or from now.
        $base = ($sub->expires_at && $sub->expires_at->isFuture())
            ? $sub->expires_at
            : now();

        $newExpiry = $base->addDays(30);

        $sub->update([
            'status'     => 'active',
            'expires_at' => $newExpiry,
        ]);

        Vendor::where('id', $sub->vendor_id)->update([
            'subscription_status' => 'active',
            'plan_expires_at'     => $newExpiry,
        ]);
    }
}
