<?php

namespace App\Http\Requests\Trip;

use App\Enums\Trip\FareType;
use App\Models\Driver;
use App\Models\Trip;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Enum;

class AcceptDirectRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $trip = $this->route('trip');

        if (! ($trip instanceof Trip)) {
            return false;
        }

        if (! $trip->isPending()) {
            $this->merge(['accept_direct_auth' => 'not_pending']);

            return false;
        }

        // Personal trips: offers mode blocks accept-direct. Company trips always use accept-direct.
        if ($trip->allows_offers && $trip->organization_id === null) {
            $this->merge(['accept_direct_auth' => 'allows_offers']);

            return false;
        }

        $user = $this->user();
        if (! $user?->isDriver()) {
            $this->merge(['accept_direct_auth' => 'not_driver']);

            return false;
        }

        $driver = $user->driver;
        if (! $driver || ! $driver->isVerified()) {
            $this->merge(['accept_direct_auth' => 'driver_not_verified']);

            return false;
        }

        // Check debt limit
        $walletService = app(\App\Services\Payment\WalletService::class);
        $wallet = $driver->wallet ?? $walletService->getOrCreateWallet($driver);
        if (! $wallet->canAcceptTrips()) {
            $this->merge(['debt_limit_exceeded' => true]);

            return false;
        }

        if (! $trip->driverMatchesExclusiveWindow($driver)) {
            $this->merge(['accept_direct_auth' => 'exclusive_window']);

            return false;
        }

        return true;
    }

    /**
     * Get the error messages for the defined validation rules.
     */
    protected function failedAuthorization(): void
    {
        $trip = $this->route('trip');
        Log::warning('Trip accept-direct authorization failed', [
            'trip_id' => $trip instanceof Trip ? $trip->id : null,
            'trip_status' => $trip instanceof Trip ? $trip->status?->value : null,
            'allows_offers' => $trip instanceof Trip ? $trip->allows_offers : null,
            'user_id' => $this->user()?->id,
            'accept_direct_auth' => $this->input('accept_direct_auth'),
            'debt_limit_exceeded' => (bool) $this->input('debt_limit_exceeded'),
        ]);

        if ($this->input('debt_limit_exceeded')) {
            throw new \Illuminate\Http\Exceptions\HttpResponseException(
                response()->json([
                    'success' => false,
                    'message' => trans('messages.driver_debt_limit_exceeded'),
                ], 403)
            );
        }

        $auth = $this->input('accept_direct_auth');
        if (is_string($auth) && $auth !== '') {
            $key = match ($auth) {
                'allows_offers' => 'messages.trip_accept_direct_requires_fixed_price',
                'not_pending' => 'messages.trip_accept_direct_not_pending',
                'not_driver' => 'messages.trip_accept_direct_drivers_only',
                'driver_not_verified' => 'messages.trip_accept_direct_driver_not_verified',
                'exclusive_window' => 'messages.trip_exclusive_window_denied',
                default => null,
            };
            if ($key !== null) {
                throw new \Illuminate\Http\Exceptions\HttpResponseException(
                    response()->json([
                        'success' => false,
                        'message' => trans($key),
                        'error_code' => $auth,
                    ], 403)
                );
            }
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
        $driver = $this->user()?->driver;

        return [
            'vehicle_id' => [
                'required',
                'integer',
                Rule::exists('vehicles', 'id')->where(function ($query) use ($driver) {
                    return $query->where('driver_id', $driver?->id)
                        ->where('status', 'active')
                        ->where('verification_status', 'verified');
                }),
            ],
            'fare_type' => ['nullable', new Enum(FareType::class)],
        ];
    }
}
