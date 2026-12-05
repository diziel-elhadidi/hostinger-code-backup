<?php

namespace App\Http\Requests\Rating;

use App\Models\Trip;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreRatingRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $user = $this->user();
        $trip = $this->route('trip');

        if (! $user || ! ($trip instanceof Trip)) {
            return false;
        }

        if (! $trip->isCompleted()) {
            return false;
        }

        $isTripCreator = $trip->user_id === $user->id;
        $isDriverParticipant = $trip->accepted_driver_id && $user->driver && $trip->accepted_driver_id === $user->driver->id
            || ($trip->isSplit() && $user->driver && $trip->segments()->where('driver_id', $user->driver->id)->exists());

        return $isTripCreator || $isDriverParticipant;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $trip = $this->route('trip');
        $user = $this->user();

        $baseRules = [
            'overall_rating' => ['required', 'numeric', 'min:1', 'max:5'],
            'punctuality_rating' => ['nullable', 'numeric', 'min:1', 'max:5'],
            'service_rating' => ['nullable', 'numeric', 'min:1', 'max:5'],
            'cleanliness_rating' => ['nullable', 'numeric', 'min:1', 'max:5'],
            'communication_rating' => ['nullable', 'numeric', 'min:1', 'max:5'],
            'safety_rating' => ['nullable', 'numeric', 'min:1', 'max:5'],
            'courtesy_rating' => ['nullable', 'numeric', 'min:1', 'max:5'],
            'review_text' => ['nullable', 'string', 'max:2000'],
        ];

        $ratedDriverIdRequired = $trip instanceof Trip
            && $trip->isSplit()
            && $user
            && $trip->user_id === $user->id;

        if ($ratedDriverIdRequired) {
            $driverIds = $trip->getDriverIdsForRating();

            $baseRules['rated_driver_id'] = [
                'required',
                'integer',
                'exists:drivers,id',
                Rule::in($driverIds),
            ];
        } else {
            $baseRules['rated_driver_id'] = ['nullable', 'integer', 'exists:drivers,id'];
        }

        return $baseRules;
    }

}
