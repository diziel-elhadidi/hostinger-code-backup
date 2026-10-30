<?php

namespace App\Http\Requests\Trip;

use App\Models\Trip;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Form request for completing a trip.
 *
 * Allows only the accepted driver to complete a trip.
 */
class CompleteTripRequest extends FormRequest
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

        if (!$user || !$user->isDriver()) {
            return false;
        }

        // Only accepted driver can complete the trip
        return $trip->accepted_driver_id === $user->driver?->id;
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

    /**
     * Configure the validator instance.
     */
    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            $trip = $this->route('trip');

            if (!($trip instanceof \App\Models\Trip)) {
                return;
            }

            // Check if trip has all mandatory policy photos
            if (!$trip->hasMandatoryPolicyPhotos()) {
                $validator->errors()->add(
                    'policy_photos',
                    __('messages.trip_must_have_mandatory_policy_photos')
                );
            }
        });
    }
}

