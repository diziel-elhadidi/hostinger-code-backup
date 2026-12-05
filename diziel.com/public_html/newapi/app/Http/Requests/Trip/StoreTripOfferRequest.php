<?php

namespace App\Http\Requests\Trip;

use App\Enums\Trip\FareType;
use App\Models\Driver;
use App\Models\Trip;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Enum;

class StoreTripOfferRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $trip = $this->route('trip');

        if (! ($trip instanceof Trip) || ! $trip->isPending()) {
            return false;
        }

        $user = $this->user();
        if (! $user?->isDriver()) {
            return false;
        }

        $driver = $user->driver;
        // Driver must be verified (status === 'verified') to accept trips
        if (! $driver || ! $driver->isVerified()) {
            return false;
        }

        // Check if driver can accept trips based on debt limit
        $walletService = app(\App\Services\Payment\WalletService::class);
        $wallet = $driver->wallet ?? $walletService->getOrCreateWallet($driver);
        if (! $wallet->canAcceptTrips()) {
            // Driver has exceeded debt limit - store in request for custom error message
            $this->merge(['debt_limit_exceeded' => true]);

            return false;
        }

        return true;
    }

    /**
     * Get the error messages for the defined validation rules.
     */
    protected function failedAuthorization(): void
    {
        if ($this->input('debt_limit_exceeded')) {
            throw new \Illuminate\Http\Exceptions\HttpResponseException(
                response()->json([
                    'success' => false,
                    'message' => trans('messages.driver_debt_limit_exceeded'),
                ], 403)
            );
        }

        parent::failedAuthorization();
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $user = $this->user();
        $driver = $user?->driver;

        return [
            'offered_price' => ['required', 'numeric', 'min:0'],
            'fare_type' => ['nullable', new Enum(FareType::class)],
            'vehicle_id' => [
                'required',
                'integer',
                Rule::exists('vehicles', 'id')->where(function ($query) use ($driver) {
                    return $query->where('driver_id', $driver?->id)
                        ->where('status', 'active')
                        ->where('verification_status', 'verified');
                }),
            ],
            'notes' => ['nullable', 'string', 'max:1000'],
            // المبيت - الإكراميات - مصروفات طريق (السائق يحدد من يدفع + القيمة)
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
