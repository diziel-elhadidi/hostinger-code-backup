<?php

namespace App\Http\Requests\Warehouse;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateWarehouseRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    public function rules(): array
    {
        $vendorId    = $this->user()->vendor_id;
        $warehouseId = $this->route('warehouse')?->id;

        return [
            'code'       => ['sometimes', 'string', 'max:50', Rule::unique('warehouses')->where('vendor_id', $vendorId)->whereNull('deleted_at')->ignore($warehouseId)],
            'name'       => ['sometimes', 'string', 'max:150'],
            'type'       => ['sometimes', Rule::in(['main', 'retail', 'kitchen', 'freezer', 'damaged', 'transit', 'returns'])],
            'is_default' => ['sometimes', 'boolean'],
            'is_active'  => ['sometimes', 'boolean'],
            'notes'      => ['nullable', 'string', 'max:500'],
        ];
    }
}
