<?php

namespace App\Traits;

trait HasCacheKeys
{
    /**
     * Generate cache key for driver vehicle types.
     */
    protected function driverVehicleTypesKey(int $driverId): string
    {
        return "driver:{$driverId}:vehicle_types";
    }

    /**
     * Generate cache key for trip with full relationships.
     */
    protected function tripFullKey(int $tripId): string
    {
        return "trip:{$tripId}:full";
    }

    /**
     * Generate cache key for user trips list.
     */
    protected function userTripsKey(int $userId): string
    {
        return "trips:user:{$userId}";
    }

    /**
     * Generate cache key for driver trips list.
     */
    protected function driverTripsKey(int $driverId): string
    {
        return "trips:driver:{$driverId}";
    }

    /**
     * Generate cache key for user trip statistics.
     */
    protected function userTripStatsKey(int $userId): string
    {
        return "trips:stats:user:{$userId}";
    }

    /**
     * Generate cache key for driver trip statistics.
     */
    protected function driverTripStatsKey(int $driverId): string
    {
        return "trips:stats:driver:{$driverId}";
    }

    /**
     * Clear all cache related to a trip.
     */
    protected function clearTripCache(int $tripId, ?int $userId = null, ?int $driverId = null): void
    {
        $cache = \Illuminate\Support\Facades\Cache::getStore();

        // Clear trip-specific cache
        \Illuminate\Support\Facades\Cache::forget($this->tripFullKey($tripId));

        // Clear user's trip list cache
        if ($userId) {
            \Illuminate\Support\Facades\Cache::forget($this->userTripsKey($userId));
            \Illuminate\Support\Facades\Cache::forget($this->userTripStatsKey($userId));
        }

        // Clear driver's trip list cache
        if ($driverId) {
            \Illuminate\Support\Facades\Cache::forget($this->driverTripsKey($driverId));
            \Illuminate\Support\Facades\Cache::forget($this->driverTripStatsKey($driverId));
        }

        // If using Redis with tags, use this instead:
        // if ($cache instanceof \Illuminate\Cache\TaggedCache) {
        //     $tags = [];
        //     if ($userId) {
        //         $tags[] = "trips:user:{$userId}";
        //     }
        //     if ($driverId) {
        //         $tags[] = "trips:driver:{$driverId}";
        //     }
        //     if (!empty($tags)) {
        //         \Illuminate\Support\Facades\Cache::tags($tags)->flush();
        //     }
        // }
    }

    /**
     * Clear driver vehicle types cache.
     */
    protected function clearDriverVehicleTypesCache(int $driverId): void
    {
        \Illuminate\Support\Facades\Cache::forget($this->driverVehicleTypesKey($driverId));
    }
}

