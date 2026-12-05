<?php

namespace App\Http\Requests\Payment;

use App\Enums\Payment\Method;
use App\Models\Trip;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class InitiatePaymentRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $user = $this->user();

        if (! $user) {
            return false;
        }

        // Verify trip ownership
        $tripId = $this->input('trip_id');
        if ($tripId) {
            $trip = Trip::find($tripId);

            return $trip && $trip->user_id === $user->id;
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
            'trip_id' => ['required', 'integer', 'exists:trips,id'],
            'payment_method' => ['nullable', Rule::enum(Method::class)],
            'payment_gateway' => ['nullable', 'string', 'max:50'],
        ];
    }
}
