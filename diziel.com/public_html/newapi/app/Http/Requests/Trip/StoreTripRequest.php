<?php

namespace App\Http\Requests\Trip;

use App\Enums\Trip\RouteMode;
use App\Models\Driver;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Enum;

class StoreTripRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $user = $this->user();

        return $user && ($user->isUser() || $user->isOrganizationStaff());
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

        // Auto-fill exclusive_driver_ids: when org user sets duration only, use all org drivers
        $user = $this->user();
        $duration = $this->input('exclusive_duration_minutes');
        $exclusiveIds = $this->input('exclusive_driver_ids');

        if ($user?->organization_id
            && $duration !== null
            && (int) $duration > 0
            && (empty($exclusiveIds) || ! is_array($exclusiveIds))) {
            $orgDriverIds = Driver::where('organization_id', $user->organization_id)
                ->pluck('id')
                ->values()
                ->toArray();
            $merge['exclusive_driver_ids'] = $orgDriverIds;
        }

        // Company dashboard may still send allows_offers:true; product rule is always accept-direct
        if ($user?->organization_id) {
            $merge['allows_offers'] = false;
        }

        $merge['route_mode'] = $this->input('route_mode', RouteMode::OneWay->value);
        if ($merge['route_mode'] === RouteMode::OneWay->value) {
            $merge['round_trip_price'] = null;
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
            'pickup_address' => ['required', 'string', 'max:255'],
            'pickup_lat' => ['nullable', 'numeric', 'between:-90,90'],
            'pickup_lng' => ['nullable', 'numeric', 'between:-180,180'],
            'pickup_date' => ['nullable', 'date'],
            'destination_address' => ['required', 'string', 'max:255'],
            'destination_lat' => ['nullable', 'numeric', 'between:-90,90'],
            'destination_lng' => ['nullable', 'numeric', 'between:-180,180'],
            'destination_date' => ['nullable', 'date'],
            'vehicle_type_id' => ['required', 'integer', Rule::exists('vehicle_types', 'id')->where('status', 'active')],
            'base_price' => ['required_unless:pricing_type,per_unit', 'nullable', 'numeric', 'min:0'],
            'pricing_type' => ['nullable', Rule::in(['fixed', 'per_unit'])],
            'price_per_unit' => ['required_if:pricing_type,per_unit', 'nullable', 'numeric', 'min:0'],
            'scheduled_at' => ['required', 'date', 'after:now'],
            'description' => ['nullable', 'string', 'max:1000'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'weight' => ['nullable', 'string', 'max:255'],
            'material' => ['nullable', 'string', 'max:255'],
            'total_weight' => ['required_if:pricing_type,per_unit', 'nullable', 'numeric', 'min:0.1'],
            'required_slots' => ['required_with:total_weight', 'required_if:pricing_type,per_unit', 'nullable', 'integer', 'min:1'], // When allows_offers=false: number of drivers for split
            'weight_unit_id' => ['nullable', 'integer', Rule::exists('weight_units', 'id')->where('is_active', true)],
            // المبيت - الإكراميات - مصروفات طريق (paid_by: user|driver, amount)
            'accommodation_paid_by' => ['required_with:accommodation_amount', 'nullable', Rule::in(['user', 'driver'])],
            'accommodation_amount' => ['required_with:accommodation_paid_by', 'nullable', 'numeric', 'min:0'],
            'tips_paid_by' => ['required_with:tips_amount', 'nullable', Rule::in(['user', 'driver'])],
            'tips_amount' => ['required_with:tips_paid_by', 'nullable', 'numeric', 'min:0'],
            'road_expenses_paid_by' => ['required_with:road_expenses_amount', 'nullable', Rule::in(['user', 'driver'])],
            'road_expenses_amount' => ['required_with:road_expenses_paid_by', 'nullable', 'numeric', 'min:0'],
            'deposit_paid_by' => ['required_with:deposit_amount', 'nullable', Rule::in(['user', 'driver'])],
            'deposit_amount' => ['required_with:deposit_paid_by', 'nullable', 'numeric', 'min:0'],
            // Organization fixed-price: no driver offers, driver accepts at base_price
            'allows_offers' => ['nullable', 'boolean'],
            // Organization snapshot (exclusive window)
            'exclusive_driver_ids' => ['nullable', 'array'],
            'exclusive_driver_ids.*' => ['integer', Rule::exists('drivers', 'id')],
            'exclusive_duration_minutes' => ['nullable', 'integer', 'min:1', 'max:1440'],
            'route_mode' => ['nullable', new Enum(RouteMode::class)],
            'round_trip_price' => [
                'nullable',
                'numeric',
                'min:0',
                'required_if:route_mode,'.RouteMode::RoundTrip->value,
            ],
        ];
    }

    /**
     * Configure the validator instance.
     */
    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            $user = $this->user();
            $exclusiveDriverIds = $this->input('exclusive_driver_ids');
            $duration = $this->input('exclusive_duration_minutes');

            // exclusive_duration_minutes requires organization
            if ($this->filled('exclusive_duration_minutes') && (int) $duration > 0 && ! $user?->organization_id) {
                $validator->errors()->add(
                    'exclusive_duration_minutes',
                    __('Organization snapshot (exclusive window) requires the user to belong to an organization.')
                );

                return;
            }

            if (empty($exclusiveDriverIds) || ! is_array($exclusiveDriverIds)) {
                return;
            }

            if (! $user?->organization_id) {
                $validator->errors()->add(
                    'exclusive_driver_ids',
                    __('Organization snapshot requires the user to belong to an organization.')
                );

                return;
            }

            if (! $this->filled('exclusive_duration_minutes')) {
                $validator->errors()->add(
                    'exclusive_duration_minutes',
                    __('The exclusive duration is required when selecting exclusive drivers.')
                );

                return;
            }

            $invalidCount = Driver::whereIn('id', $exclusiveDriverIds)
                ->where(function ($q) use ($user) {
                    $q->whereNull('organization_id')
                        ->orWhere('organization_id', '!=', $user->organization_id);
                })
                ->count();

            if ($invalidCount > 0) {
                $validator->errors()->add(
                    'exclusive_driver_ids',
                    __('All selected drivers must belong to your organization.')
                );
            }

            // allows_offers=false requires organization (personal trips negotiate via offers)
            if ($this->has('allows_offers') && $this->boolean('allows_offers') === false && ! $user?->organization_id) {
                $validator->errors()->add(
                    'allows_offers',
                    __('Fixed-price trips (no offers) require the user to belong to an organization.')
                );
            }

            $routeMode = $this->input('route_mode', RouteMode::OneWay->value);
            if ($routeMode === RouteMode::RoundTrip->value) {
                if (($this->input('pricing_type') ?? 'fixed') === 'per_unit') {
                    $validator->errors()->add(
                        'route_mode',
                        __('messages.trip_round_trip_fixed_pricing_only')
                    );
                }
                $slots = (int) ($this->input('required_slots') ?? 1);
                if ($slots > 1) {
                    $validator->errors()->add(
                        'route_mode',
                        __('messages.trip_round_trip_single_slot_only')
                    );
                }
                $one = (float) ($this->input('base_price') ?? 0);
                $round = (float) ($this->input('round_trip_price') ?? 0);
                if ($round > 0 && $one > 0 && $round < $one) {
                    $validator->errors()->add(
                        'round_trip_price',
                        __('messages.trip_round_trip_price_not_below_one_way')
                    );
                }
            }
        });
    }
}
