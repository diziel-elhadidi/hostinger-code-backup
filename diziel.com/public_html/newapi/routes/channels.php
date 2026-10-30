<?php

use App\Models\Trip;
use App\Models\User;
use Illuminate\Support\Facades\Broadcast;

/*
|--------------------------------------------------------------------------
| Broadcast Channels
|--------------------------------------------------------------------------
|
| Here you may register all of the event broadcasting channels that your
| application supports. The given channel authorization callbacks are
| used to check if an authenticated user can listen to the channel.
|
*/

Broadcast::channel('trip.{tripId}', function (User $user, int $tripId) {
    try {
        \Log::info('Broadcasting channel authorization check', [
            'user_id' => $user->id,
            'trip_id' => $tripId,
            'channel_name' => "trip.{$tripId}",
        ]);

        $trip = Trip::find($tripId);

        if (! $trip) {
            \Log::warning('Broadcasting channel authorization failed - trip not found', [
                'user_id' => $user->id,
                'trip_id' => $tripId,
            ]);

            return false;
        }

        // SuperAdmins can access all trips
        if ($user->isSuperAdmin()) {
            \Log::info('Broadcasting channel authorized - super admin', [
                'user_id' => $user->id,
                'trip_id' => $tripId,
            ]);

            return true;
        }

        // Trip owner can access
        if ($trip->user_id === $user->id) {
            \Log::info('Broadcasting channel authorized - trip owner', [
                'user_id' => $user->id,
                'trip_id' => $tripId,
                'trip_owner_id' => $trip->user_id,
            ]);

            return true;
        }

        // Accepted driver can access
        if ($user->isDriver() && $trip->accepted_driver_id === $user->driver?->id) {
            \Log::info('Broadcasting channel authorized - accepted driver', [
                'user_id' => $user->id,
                'trip_id' => $tripId,
                'accepted_driver_id' => $trip->accepted_driver_id,
                'user_driver_id' => $user->driver?->id,
            ]);

            return true;
        }

        \Log::warning('Broadcasting channel authorization failed - no access', [
            'user_id' => $user->id,
            'trip_id' => $tripId,
            'trip_owner_id' => $trip->user_id,
            'accepted_driver_id' => $trip->accepted_driver_id,
            'user_is_driver' => $user->isDriver(),
            'user_driver_id' => $user->driver?->id,
        ]);

        return false;
    } catch (\Exception $e) {
        \Log::error('Broadcasting channel authorization exception', [
            'user_id' => $user->id,
            'trip_id' => $tripId,
            'error' => $e->getMessage(),
            'trace' => $e->getTraceAsString(),
        ]);

        return false;
    }
});
