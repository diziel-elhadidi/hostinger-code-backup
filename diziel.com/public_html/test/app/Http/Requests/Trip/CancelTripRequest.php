<?php

namespace App\Http\Requests\Trip;

use App\Models\Trip;
use Illuminate\Foundation\Http\FormRequest;

class CancelTripRequest extends FormRequest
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
        
        // User can cancel their own trips
        if ($trip->user_id === $user?->id) {
            return true;
        }

        // Driver can cancel if they are the accepted driver
        if ($user?->isDriver() && $trip->accepted_driver_id === $user->driver?->id) {
            return true;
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
            'cancellation_reason' => ['nullable', 'string', 'max:1000'],
        ];
    }
}

