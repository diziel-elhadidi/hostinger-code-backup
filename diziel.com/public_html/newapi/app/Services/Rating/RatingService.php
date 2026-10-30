<?php

namespace App\Services\Rating;

use App\Exceptions\Trip\TripNotFoundException;
use App\Exceptions\Trip\TripStateException;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripRating;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class RatingService
{
    /**
     * Submit a rating for a trip.
     * Single trips: one rating per participant (user rates driver, driver rates user).
     * Split trips: user can rate each driver separately; each driver can rate the user once.
     *
     * @param  array<string, mixed>  $data  Rating data
     * @return TripRating The created rating
     *
     * @throws TripNotFoundException If trip doesn't exist
     * @throws TripStateException If trip is not completed
     * @throws \InvalidArgumentException If validation fails
     */
    public function submitRating(array $data): TripRating
    {
        return DB::transaction(function () use ($data) {
            $trip = Trip::with('segments')->find($data['trip_id']);
            if (! $trip) {
                throw new TripNotFoundException();
            }

            if (! $trip->isCompleted()) {
                throw new TripStateException(trans('messages.trip_must_be_completed_to_rate'));
            }

            $user = User::find($data['rated_by_user_id']);
            if (! $user) {
                throw new \InvalidArgumentException(trans('messages.user_not_found'));
            }

            $isTripCreator = $trip->user_id === $user->id;
            $isDriverParticipant = $this->isDriverParticipant($trip, $user);

            if (! $isTripCreator && ! $isDriverParticipant) {
                throw new \InvalidArgumentException(trans('messages.only_trip_participants_can_rate'));
            }

            // Determine who is being rated
            if ($isTripCreator) {
                $ratedDriverId = $this->resolveRatedDriverId($trip, $data, $user);
                $data['rated_driver_id'] = $ratedDriverId;
                $data['rated_user_id'] = null;

                if (! $ratedDriverId) {
                    throw new \InvalidArgumentException(trans('messages.no_driver_to_rate'));
                }

                // Duplicate: one rating per (user, trip, driver)
                $existingRating = TripRating::where('trip_id', $trip->id)
                    ->where('rated_by_user_id', $user->id)
                    ->where('rated_driver_id', $ratedDriverId)
                    ->first();

                if ($existingRating) {
                    throw new \InvalidArgumentException(trans('messages.already_rated_this_driver'));
                }
            } else {
                $data['rated_user_id'] = $trip->user_id;
                $data['rated_driver_id'] = null;

                // Duplicate: one rating per (driver, trip) when rating user
                $existingRating = TripRating::where('trip_id', $trip->id)
                    ->where('rated_by_user_id', $user->id)
                    ->where('rated_user_id', $trip->user_id)
                    ->first();

                if ($existingRating) {
                    throw new \InvalidArgumentException(trans('messages.already_rated_this_trip'));
                }
            }

            $rating = TripRating::create($data);

            if ($rating->rated_driver_id) {
                $driver = Driver::find($rating->rated_driver_id);
                if ($driver) {
                    $this->updateDriverRating($driver);
                }
            } elseif ($rating->rated_user_id) {
                $ratedUser = User::find($rating->rated_user_id);
                if ($ratedUser) {
                    $this->updateUserRating($ratedUser);
                }
            }

            return $rating->load(['trip', 'ratedBy', 'ratedDriver', 'ratedUser']);
        });
    }

    /**
     * Check if user is a driver participant (accepted driver or segment driver).
     */
    private function isDriverParticipant(Trip $trip, User $user): bool
    {
        if (! $user->driver) {
            return false;
        }

        if ($trip->accepted_driver_id === $user->driver->id) {
            return true;
        }

        if ($trip->isSplit()) {
            return $trip->segments()->where('driver_id', $user->driver->id)->exists();
        }

        return false;
    }

    /**
     * Resolve rated_driver_id: from request (split) or accepted_driver_id (single).
     *
     * @param  array<string, mixed>  $data
     */
    private function resolveRatedDriverId(Trip $trip, array $data, User $user): ?int
    {
        $driverIds = $trip->getDriverIdsForRating();

        if (empty($driverIds)) {
            return null;
        }

        if ($trip->isSplit()) {
            $ratedDriverId = isset($data['rated_driver_id']) ? (int) $data['rated_driver_id'] : null;
            if (! $ratedDriverId) {
                throw new \InvalidArgumentException(trans('messages.rated_driver_id_required_for_split'));
            }
            if (! in_array($ratedDriverId, $driverIds, true)) {
                throw new \InvalidArgumentException(trans('messages.driver_not_in_trip_segments'));
            }

            return $ratedDriverId;
        }

        return $trip->accepted_driver_id;
    }

    /**
     * Recalculate and update driver rating.
     *
     * @return float The new rating
     */
    public function updateDriverRating(Driver $driver): float
    {
        $averageRating = TripRating::where('rated_driver_id', $driver->id)
            ->avg('overall_rating');

        $newRating = $averageRating ? round((float) $averageRating, 2) : null;

        $driver->update(['rating' => $newRating]);

        return $newRating ?? 0.0;
    }

    /**
     * Recalculate and update user rating.
     *
     * @return float The new rating
     */
    public function updateUserRating(User $user): float
    {
        $averageRating = TripRating::where('rated_user_id', $user->id)
            ->avg('overall_rating');

        $newRating = $averageRating ? round((float) $averageRating, 2) : null;

        $user->update(['rating' => $newRating]);

        return $newRating ?? 0.0;
    }

    /**
     * Get all ratings for a trip.
     *
     * @return \Illuminate\Database\Eloquent\Collection<int, TripRating>
     */
    public function getRatingsForTrip(Trip $trip)
    {
        return TripRating::where('trip_id', $trip->id)
            ->with(['ratedBy', 'ratedDriver', 'ratedUser'])
            ->latest()
            ->get();
    }

    /**
     * Get all ratings for a driver.
     *
     * @return \Illuminate\Database\Eloquent\Collection<int, TripRating>
     */
    public function getRatingsForDriver(Driver $driver)
    {
        return TripRating::where('rated_driver_id', $driver->id)
            ->with(['trip', 'ratedBy'])
            ->latest()
            ->get();
    }

    /**
     * Get all ratings for a user.
     *
     * @return \Illuminate\Database\Eloquent\Collection<int, TripRating>
     */
    public function getRatingsForUser(User $user)
    {
        return TripRating::where('rated_user_id', $user->id)
            ->with(['trip', 'ratedBy'])
            ->latest()
            ->get();
    }

    /**
     * Check if a user can submit at least one rating for a trip.
     * Single: can rate once if not rated. Split: creator can rate if any driver not rated;
     * driver can rate user once if not rated.
     *
     * @return bool True if user can rate at least one entity, false otherwise
     */
    public function canUserRateTrip(User $user, Trip $trip): bool
    {
        if (! $trip->isCompleted()) {
            return false;
        }

        $isTripCreator = $trip->user_id === $user->id;
        $isDriverParticipant = $this->isDriverParticipant($trip, $user);

        if (! $isTripCreator && ! $isDriverParticipant) {
            return false;
        }

        if ($isTripCreator) {
            $driverIds = $trip->getDriverIdsForRating();
            if (empty($driverIds)) {
                return false;
            }

            $ratedDriverIds = TripRating::where('trip_id', $trip->id)
                ->where('rated_by_user_id', $user->id)
                ->whereNotNull('rated_driver_id')
                ->pluck('rated_driver_id')
                ->all();

            return count(array_diff($driverIds, $ratedDriverIds)) > 0;
        }

        $alreadyRatedUser = TripRating::where('trip_id', $trip->id)
            ->where('rated_by_user_id', $user->id)
            ->where('rated_user_id', $trip->user_id)
            ->exists();

        return ! $alreadyRatedUser;
    }
}
