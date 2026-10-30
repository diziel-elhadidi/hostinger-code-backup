<?php

namespace App\Http\Requests\Trip;

use App\Enums\Trip\FareType;
use App\Models\Trip;
use App\Models\TripOffer;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Enum;

class UpdateTripOfferRequest extends FormRequest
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

        if ($offer->trip_id !== $trip->id) {
            return false;
        }

        $user = $this->user();
        if (!$user?->isDriver()) {
            return false;
        }

        $driver = $user->driver;
        if (!$driver || $offer->driver_id !== $driver->id) {
            return false;
        }

        if (!$offer->isPending()) {
            return false;
        }

        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'offered_price' => ['sometimes', 'required', 'numeric', 'min:0'],
            'fare_type' => ['sometimes', new Enum(FareType::class)],
            'notes' => ['nullable', 'string', 'max:1000'],
            'accommodation_paid_by' => ['required_with:accommodation_amount', 'nullable', Rule::in(['user', 'driver'])],
            'accommodation_amount' => ['required_with:accommodation_paid_by', 'nullable', 'numeric', 'min:0'],
            'tips_paid_by' => ['required_with:tips_amount', 'nullable', Rule::in(['user', 'driver'])],
            'tips_amount' => ['required_with:tips_paid_by', 'nullable', 'numeric', 'min:0'],
            'road_expenses_paid_by' => ['required_with:road_expenses_amount', 'nullable', Rule::in(['user', 'driver'])],
            'road_expenses_amount' => ['required_with:road_expenses_paid_by', 'nullable', 'numeric', 'min:0'],
            'deposit_paid_by' => ['required_with:deposit_amount', 'nullable', Rule::in(['user', 'driver'])],
            'deposit_amount' => ['required_with:deposit_paid_by', 'nullable', 'numeric', 'min:0'],
        ];
    }
}

