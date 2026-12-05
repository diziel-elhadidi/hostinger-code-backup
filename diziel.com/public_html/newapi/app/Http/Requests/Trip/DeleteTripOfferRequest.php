<?php

namespace App\Http\Requests\Trip;

use App\Models\Trip;
use App\Models\TripOffer;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Form request for deleting/withdrawing a trip offer.
 *
 * Allows drivers to withdraw their own pending offers.
 */
class DeleteTripOfferRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $trip = $this->route('trip');
        $offer = $this->route('offer');

        if (!($trip instanceof Trip) || !($offer instanceof TripOffer)) {
            return false;
        }

        // Verify offer belongs to trip
        if ($offer->trip_id !== $trip->id) {
            return false;
        }

        $user = $this->user();

        if (!$user || !$user->isDriver()) {
            return false;
        }

        $driver = $user->driver;

        if (!$driver) {
            return false;
        }

        // Only offer owner can withdraw
        if ($offer->driver_id !== $driver->id) {
            return false;
        }

        // Only pending offers can be withdrawn
        return $offer->isPending();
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

