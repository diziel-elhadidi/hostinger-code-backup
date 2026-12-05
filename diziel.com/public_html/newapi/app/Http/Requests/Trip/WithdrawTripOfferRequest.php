<?php

namespace App\Http\Requests\Trip;

use App\Models\Trip;
use App\Models\TripOffer;
use Illuminate\Foundation\Http\FormRequest;

class WithdrawTripOfferRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $offer = $this->route('offer');
        $user = $this->user();

        if (!($offer instanceof TripOffer)) {
            return false;
        }

        // Only offer owner (driver) can withdraw
        if (!$user || !$user->isDriver()) {
            return false;
        }

        // Must be the driver who created the offer
        // And offer must be pending
        return $offer->driver_id === $user->driver?->id
            && $offer->isPending();
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [];
    }
}
