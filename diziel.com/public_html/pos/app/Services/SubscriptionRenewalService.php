<?php

namespace App\Services;

use App\Models\BillingPayment;
use App\Models\Invoice;
use App\Models\Subscription;
use App\Models\Vendor;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class SubscriptionRenewalService
{
    private const GRACE_DAYS = 3;

    /** Stats accumulated during a run */
    private array $stats = [
        'renewed'      => 0,
        'invoiced'     => 0,
        'past_due'     => 0,
        'expired'      => 0,
        'skipped'      => 0,
    ];

    /**
     * Find and process all subscriptions that need renewal attention.
     * Returns a stats summary array.
     */
    public function processAll(): array
    {
        $this->stats = array_fill_keys(array_keys($this->stats), 0);

        $subscriptions = $this->fetchCandidates();

        foreach ($subscriptions as $sub) {
            try {
                $this->processSingle($sub);
            } catch (\Throwable $e) {
                Log::error('[Renewal] Exception processing subscription', [
                    'subscription_id' => $sub->id,
                    'vendor_id'       => $sub->vendor_id,
                    'error'           => $e->getMessage(),
                ]);
            }
        }

        Log::info('[Renewal] Run complete', $this->stats);

        return $this->stats;
    }

    /**
     * Process a single subscription — determines state and takes appropriate action.
     */
    public function processSingle(Subscription $sub): void
    {
        if (! $sub->expires_at) {
            // Unlimited subscription — nothing to do.
            $this->stats['skipped']++;
            return;
        }

        $daysUntilExpiry = now()->diffInDays($sub->expires_at, false); // negative = expired

        if ($daysUntilExpiry > self::GRACE_DAYS) {
            // Expires far in the future — not yet due for renewal processing.
            $this->stats['skipped']++;
            return;
        }

        if ($daysUntilExpiry >= 0) {
            // Expiring within the grace window (0–3 days from now, still active).
            $this->handleExpiringSoon($sub);
            return;
        }

        $daysPastExpiry = abs($daysUntilExpiry);

        if ($daysPastExpiry <= self::GRACE_DAYS) {
            // Within grace period after expiry.
            $this->handleWithinGrace($sub);
        } else {
            // Grace period exceeded — hard-expire.
            $this->handleGraceExceeded($sub);
        }
    }

    // ── Scenario handlers ─────────────────────────────────────────────────────

    /**
     * Subscription expires in 0–3 days. Ensure invoice + pending payment exist.
     */
    private function handleExpiringSoon(Subscription $sub): void
    {
        // Check if a paid payment was already received for this renewal period.
        if ($this->findPaidPaymentForRenewal($sub)) {
            $this->doRenew($sub, 'pre-paid renewal');
            return;
        }

        if ($this->ensureRenewalInvoice($sub)) {
            $this->stats['invoiced']++;

            Log::info('[Renewal] Invoice generated for expiring subscription', [
                'subscription_id' => $sub->id,
                'vendor_id'       => $sub->vendor_id,
                'expires_at'      => $sub->expires_at->toDateString(),
            ]);
        } else {
            $this->stats['skipped']++;
        }
    }

    /**
     * Subscription expired but we are still within the grace period.
     */
    private function handleWithinGrace(Subscription $sub): void
    {
        if ($paidPayment = $this->findPaidPaymentForRenewal($sub)) {
            $this->doRenew($sub, 'grace-period payment found', $paidPayment->id);
            return;
        }

        // No payment — move to past_due and ensure an open invoice exists.
        if ($sub->status !== 'past_due') {
            $sub->update(['status' => 'past_due']);
            Vendor::where('id', $sub->vendor_id)->update(['subscription_status' => 'past_due']);

            $this->stats['past_due']++;

            Log::warning('[Renewal] Subscription moved to past_due — no payment within grace', [
                'subscription_id' => $sub->id,
                'vendor_id'       => $sub->vendor_id,
                'expired_at'      => $sub->expires_at->toDateString(),
            ]);
        }

        $this->ensureRenewalInvoice($sub);
    }

    /**
     * Grace period exceeded — hard-expire the subscription.
     */
    private function handleGraceExceeded(Subscription $sub): void
    {
        if (in_array($sub->status, ['expired', 'cancelled', 'suspended'], true)) {
            $this->stats['skipped']++;
            return;
        }

        $sub->update(['status' => 'expired']);
        Vendor::where('id', $sub->vendor_id)->update(['subscription_status' => 'expired']);

        $this->stats['expired']++;

        Log::warning('[Renewal] Subscription expired — grace period exceeded', [
            'subscription_id' => $sub->id,
            'vendor_id'       => $sub->vendor_id,
            'expired_at'      => $sub->expires_at->toDateString(),
        ]);
    }

    // ── Core actions ──────────────────────────────────────────────────────────

    private function doRenew(Subscription $sub, string $reason, ?string $paymentId = null): void
    {
        DB::transaction(function () use ($sub, $reason, $paymentId) {
            $base      = ($sub->expires_at && $sub->expires_at->isFuture()) ? $sub->expires_at : now();
            $newExpiry = $base->copy()->addDays(30);

            $sub->update([
                'status'     => 'active',
                'expires_at' => $newExpiry,
            ]);

            Vendor::where('id', $sub->vendor_id)->update([
                'subscription_status' => 'active',
                'plan_expires_at'     => $newExpiry,
            ]);

            // Close the renewal invoice if one exists.
            Invoice::where('subscription_id', $sub->id)
                ->whereIn('status', ['open', 'overdue'])
                ->where('created_at', '>=', $sub->expires_at->copy()->subDays(self::GRACE_DAYS + 1))
                ->update(['status' => 'paid', 'paid_at' => now()]);
        });

        $this->stats['renewed']++;

        Log::info('[Renewal] Subscription auto-renewed', [
            'subscription_id' => $sub->id,
            'vendor_id'       => $sub->vendor_id,
            'reason'          => $reason,
            'payment_id'      => $paymentId,
            'new_expires_at'  => $sub->fresh()->expires_at?->toDateString(),
        ]);
    }

    /**
     * Create a renewal invoice + pending payment if none exist for this period.
     * Returns true if a new invoice was created.
     */
    private function ensureRenewalInvoice(Subscription $sub): bool
    {
        $windowStart = $sub->expires_at->copy()->subDays(self::GRACE_DAYS + 1);

        $exists = Invoice::where('subscription_id', $sub->id)
            ->where('status', '!=', 'void')
            ->where('created_at', '>=', $windowStart)
            ->exists();

        if ($exists) {
            return false;
        }

        $amount  = (float) ($sub->plan?->price ?? 0);
        $dueDate = $sub->expires_at->copy()->addDays(self::GRACE_DAYS);

        DB::transaction(function () use ($sub, $amount, $dueDate) {
            $invoice = Invoice::create([
                'vendor_id'       => $sub->vendor_id,
                'subscription_id' => $sub->id,
                'amount'          => $amount,
                'due_date'        => $dueDate,
                'status'          => 'open',
                'notes'           => "Renewal for subscription {$sub->id}",
            ]);

            BillingPayment::create([
                'vendor_id'       => $sub->vendor_id,
                'subscription_id' => $sub->id,
                'invoice_id'      => $invoice->id,
                'amount'          => $amount,
                'method'          => 'online',
                'status'          => 'pending',
                'notes'           => 'Auto-generated renewal payment',
            ]);
        });

        return true;
    }

    /**
     * Find a paid BillingPayment for this subscription created after
     * (expires_at - grace - 1) to catch payments made just before or during grace.
     */
    private function findPaidPaymentForRenewal(Subscription $sub): ?BillingPayment
    {
        $windowStart = $sub->expires_at->copy()->subDays(self::GRACE_DAYS + 1);

        return BillingPayment::where('subscription_id', $sub->id)
            ->where('status', 'paid')
            ->where('paid_at', '>=', $windowStart)
            ->latest('paid_at')
            ->first();
    }

    // ── Query ─────────────────────────────────────────────────────────────────

    private function fetchCandidates(): Collection
    {
        return Subscription::with(['vendor', 'plan'])
            ->whereIn('status', ['active', 'trial', 'past_due'])
            ->whereNotNull('expires_at')
            ->where('expires_at', '>=', now()->subDays(self::GRACE_DAYS + 1))
            ->where('expires_at', '<=', now()->addDays(self::GRACE_DAYS))
            ->get();
    }
}
