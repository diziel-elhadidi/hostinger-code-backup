<?php

use App\Console\Commands\ExpireOldOffers;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Schedule offer expiration check every 5 minutes
Schedule::command(ExpireOldOffers::class)->everyFiveMinutes();
