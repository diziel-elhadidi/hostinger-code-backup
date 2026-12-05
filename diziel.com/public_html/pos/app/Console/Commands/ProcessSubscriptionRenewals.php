<?php

namespace App\Console\Commands;

use App\Services\SubscriptionRenewalService;
use Illuminate\Console\Command;

class ProcessSubscriptionRenewals extends Command
{
    protected $signature   = 'subscriptions:process-renewals';
    protected $description = 'Process subscription renewals: generate invoices, auto-renew on payment, expire after grace period.';

    public function handle(SubscriptionRenewalService $service): int
    {
        $this->info('Processing subscription renewals…');

        $stats = $service->processAll();

        $this->table(
            ['Renewed', 'Invoiced', 'Past Due', 'Expired', 'Skipped'],
            [[$stats['renewed'], $stats['invoiced'], $stats['past_due'], $stats['expired'], $stats['skipped']]]
        );

        $this->info('Done.');

        return self::SUCCESS;
    }
}
