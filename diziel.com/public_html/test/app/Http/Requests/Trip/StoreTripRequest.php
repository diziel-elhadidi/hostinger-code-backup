<?php

namespace App\Http\Requests\Trip;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreTripRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user()?->isUser() ?? false;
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
            'required_slots' => ['required_with:total_weight', 'required_if:pricing_type,per_unit', 'nullable', 'integer', 'min:1'],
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
        ];
    }
}
