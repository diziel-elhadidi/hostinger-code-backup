<?php

namespace App\Http\Requests\Trip;

use App\Models\Trip;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Form request for starting a trip.
 *
 * Allows trip owner or accepted driver to start a trip.
 */
class StartTripRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $trip = $this->route('trip');

        if (!($trip instanceof Trip)) {
            return false;
        }

        $user = $this->user();

        if (!$user) {
            return false;
        }

        // Trip owner can start the trip
        if ($trip->user_id === $user->id) {
            return true;
        }

        // Accepted driver can start the trip (single trip)
        if ($user->isDriver() && $trip->accepted_driver_id === $user->driver?->id) {
            return true;
        }

        // Split trip: driver with an assigned segment can "pass" (TripService will return 422 with "use segment start" message)
        if ($user->isDriver() && $trip->isSplit() && $user->driver?->id) {
            if ($trip->segments()->where('driver_id', $user->driver->id)->exists()) {
                return true;
            }
        }

        return false;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            //
        ];
    }
}

