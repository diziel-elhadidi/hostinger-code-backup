<?php

namespace App\Console\Commands;

use App\Enums\Trip\Status;
use App\Events\Trip\TripExclusiveWindowExpired;
use App\Models\Trip;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;

class ReleaseTripsFromExclusiveWindow extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'trips:release-exclusive-window';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Release trips from exclusive window when duration expires - notify all drivers';

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        $trips = Trip::where('status', Status::Pending)
            ->whereNotNull('exclusive_until')
            ->where('exclusive_until', '<=', now())
            ->whereNotNull('exclusive_driver_ids')
            ->whereRaw('JSON_LENGTH(exclusive_driver_ids) > 0')
            ->get();

        $count = 0;
        foreach ($trips as $trip) {
            $exclusiveIds = $trip->exclusive_driver_ids;
            if (empty($exclusiveIds) || ! is_array($exclusiveIds)) {
                continue;
            }

            \Illuminate\Support\Facades\Event::dispatch(new TripExclusiveWindowExpired($trip));

            // Clear to avoid re-processing on next run
            $trip->update([
                'exclusive_driver_ids' => null,
                'exclusive_until' => null,
            ]);

            // Clear trip cache
            Cache::forget("trip:{$trip->id}:full");
            if ($trip->user_id) {
                Cache::forget("trips:user:{$trip->user_id}");
                Cache::forget("trips:stats:user:{$trip->user_id}");
            }

            $count++;
        }

        if ($count > 0) {
            $this->info("Released {$count} trips from exclusive window");
        }

        return Command::SUCCESS;
    }
}
