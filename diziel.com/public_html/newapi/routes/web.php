<?php

use Illuminate\Support\Facades\Route;
use Inertia\Inertia;
use Laravel\Fortify\Features;


Route::get('/storage/{path}', function (string $path) {
    return Storage::disk('public')->response($path);
})->where('path', '.*');
Route::get('/', function () {
    return Inertia::render('welcome', [
        'canRegister' => Features::enabled(Features::registration()),
    ]);
})->name('home');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::get('dashboard', function () {
        return Inertia::render('dashboard');
    })->name('dashboard');
});

// Broadcasting Authentication Route (for Pusher/Echo)
// Must be at root level without /api prefix
Route::post('/broadcasting/auth', [\App\Http\Controllers\BroadcastingController::class, 'auth'])
    ->middleware(['auth', 'throttle:60,1'])
    ->name('broadcasting.auth.root');

require __DIR__.'/settings.php';
