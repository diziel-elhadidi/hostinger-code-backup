<?php

namespace App\Console\Commands;

use App\Enums\TripOffer\Status;
use App\Models\TripOffer;
use Illuminate\Console\Command;

class ExpireOldOffers extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'offers:expire';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Expire old pending trip offers that have passed their expiration time';

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        $expiredCount = TripOffer::expired()
            ->update([
                'status' => Status::Withdrawn->value,
                'updated_at' => now(),
            ]);

        $this->info("Expired {$expiredCount} old offers");

        return Command::SUCCESS;
    }
}
