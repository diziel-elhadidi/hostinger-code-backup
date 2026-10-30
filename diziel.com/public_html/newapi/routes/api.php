<?php

use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API Routes
|--------------------------------------------------------------------------
|
| Main API routing file. Routes are organized by version.
| Current version: v1
|
| All routes are prefixed with /api and versioned.
| Example: /api/v1/users
|
*/

// Broadcasting Authentication Route (must be at root level for Pusher/Echo)
// Pusher/Echo expects /broadcasting/auth, not /api/v1/broadcasting/auth
Route::post('/broadcasting/auth', [\App\Http\Controllers\BroadcastingController::class, 'auth'])
    ->middleware(['auth', 'throttle:60,1'])
    ->name('broadcasting.auth');

// API Version 1
Route::prefix('v1')->group(function (): void {
    require __DIR__.'/api/v1/routes.php';
});
