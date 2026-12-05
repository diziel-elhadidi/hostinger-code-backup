<?php

namespace App\Http\Requests\Trip;

use App\Models\Trip;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Form request for deleting a trip.
 *
 * Allows trip owners to delete their own trips, but only if the trip is in pending status.
 */
class DeleteTripRequest extends FormRequest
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

        // Only trip owner can delete, and only if trip is pending
        return $trip->user_id === $this->user()?->id
            && $trip->isPending();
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

