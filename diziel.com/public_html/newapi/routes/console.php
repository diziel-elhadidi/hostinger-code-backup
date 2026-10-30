<?php

use App\Console\Commands\ExpireOldOffers;
use App\Console\Commands\ReleaseTripsFromExclusiveWindow;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Schedule offer expiration check every 5 minutes
Schedule::command(ExpireOldOffers::class)->everyFiveMinutes();

// Schedule release trips from exclusive window every 5 minutes
Schedule::command(ReleaseTripsFromExclusiveWindow::class)->everyFiveMinutes();
