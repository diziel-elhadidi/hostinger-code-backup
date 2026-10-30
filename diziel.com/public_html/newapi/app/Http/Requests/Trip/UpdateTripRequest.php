<?php

namespace App\Http\Requests\Trip;

use App\Enums\Trip\RouteMode;
use App\Models\Trip;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Enum;

class UpdateTripRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $user = $this->user();
        $trip = $this->route('trip');

        // If user is not authenticated, deny access
        if (! $user || ! ($trip instanceof Trip)) {
            return false;
        }

        // SuperAdmins can update any trip for management purposes
        if ($user->isSuperAdmin()) {
            return true;
        }

        // Trip owners can only update if trip is pending
        return $trip->user_id === $user->id && $trip->isPending();
    }

    /**
     * Prepare the data for validation.
     * Flatten nested accommodation, tips, road_expenses, deposit objects to flat fields.
     */
    protected function prepareForValidation(): void
    {
        $merge = [];

        if (is_array($this->accommodation ?? null)) {
            $merge['accommodation_paid_by'] = $this->accommodation['paid_by'] ?? null;
            $merge['accommodation_amount'] = $this->accommodation['amount'] ?? null;
        }
        if (is_array($this->tips ?? null)) {
            $merge['tips_paid_by'] = $this->tips['paid_by'] ?? null;
            $merge['tips_amount'] = $this->tips['amount'] ?? null;
        }
        if (is_array($this->road_expenses ?? null)) {
            $merge['road_expenses_paid_by'] = $this->road_expenses['paid_by'] ?? null;
            $merge['road_expenses_amount'] = $this->road_expenses['amount'] ?? null;
        }
        if (is_array($this->deposit ?? null)) {
            $merge['deposit_paid_by'] = $this->deposit['paid_by'] ?? null;
            $merge['deposit_amount'] = $this->deposit['amount'] ?? null;
        }

        if ($merge !== []) {
            $this->merge($merge);
        }
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'trip_title' => ['nullable', 'string', 'max:255'],
            'pickup_address' => ['sometimes', 'required', 'string', 'max:255'],
            'pickup_lat' => ['nullable', 'numeric', 'between:-90,90'],
            'pickup_lng' => ['nullable', 'numeric', 'between:-180,180'],
            'pickup_date' => ['nullable', 'date'],
            'destination_address' => ['sometimes', 'required', 'string', 'max:255'],
            'destination_lat' => ['nullable', 'numeric', 'between:-90,90'],
            'destination_lng' => ['nullable', 'numeric', 'between:-180,180'],
            'destination_date' => ['nullable', 'date'],
            'vehicle_type_id' => ['sometimes', 'required', 'integer', Rule::exists('vehicle_types', 'id')->where('status', 'active')],
            'base_price' => ['sometimes', 'required', 'numeric', 'min:0'],
            'route_mode' => ['sometimes', new Enum(RouteMode::class)],
            'round_trip_price' => ['nullable', 'numeric', 'min:0'],
            'scheduled_at' => ['sometimes', 'required', 'date', 'after:now'],
            'description' => ['nullable', 'string', 'max:1000'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'weight' => ['nullable', 'string', 'max:255'],
            'material' => ['nullable', 'string', 'max:255'],
            'weight_unit_id' => ['nullable', 'integer', Rule::exists('weight_units', 'id')->where('is_active', true)],
            'total_weight' => ['nullable', 'numeric', 'min:0.1'],
            'required_slots' => ['nullable', 'integer', 'min:1'],
            'pricing_type' => ['nullable', Rule::in(['fixed', 'per_unit'])],
            'price_per_unit' => ['nullable', 'numeric', 'min:0'],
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

    public function withValidator($validator): void
    {
        $validator->after(function ($validator): void {
            $trip = $this->route('trip');
            if (! ($trip instanceof Trip)) {
                return;
            }

            $routeMode = $this->input(
                'route_mode',
                $trip->route_mode instanceof RouteMode ? $trip->route_mode->value : RouteMode::OneWay->value
            );
            if ($routeMode === RouteMode::RoundTrip->value) {
                $round = $this->has('round_trip_price')
                    ? $this->input('round_trip_price')
                    : $trip->round_trip_price;
                if ($round === null || $round === '') {
                    $validator->errors()->add(
                        'round_trip_price',
                        __('validation.required', ['attribute' => 'round_trip_price'])
                    );
                }
                $pricing = $this->input('pricing_type', $trip->pricing_type ?? 'fixed');
                if ($pricing === 'per_unit') {
                    $validator->errors()->add('route_mode', __('messages.trip_round_trip_fixed_pricing_only'));
                }
                $slots = (int) ($this->input('required_slots', $trip->required_slots ?? 1));
                if ($slots > 1) {
                    $validator->errors()->add('route_mode', __('messages.trip_round_trip_single_slot_only'));
                }
            }

            $one = (float) ($this->input('base_price', $trip->base_price));
            $roundVal = (float) ($this->input('round_trip_price', $trip->round_trip_price ?? 0));
            if ($routeMode === RouteMode::RoundTrip->value && $roundVal > 0 && $one > 0 && $roundVal < $one) {
                $validator->errors()->add(
                    'round_trip_price',
                    __('messages.trip_round_trip_price_not_below_one_way')
                );
            }
        });
    }
}
