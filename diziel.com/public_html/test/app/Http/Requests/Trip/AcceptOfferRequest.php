<?php

namespace App\Http\Requests\Trip;

use App\Models\Trip;
use App\Models\TripOffer;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AcceptOfferRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $trip = $this->route('trip');
        
        return $trip instanceof Trip 
            && $trip->user_id === $this->user()?->id 
            && $trip->isPending();
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $trip = $this->route('trip');

        return [
            'offer_id' => [
                'required',
                'integer',
                Rule::exists('trip_offers', 'id')->where(function ($query) use ($trip) {
                    return $query->where('trip_id', $trip->id)
                        ->where('status', 'pending');
                }),
            ],
        ];
    }
}

