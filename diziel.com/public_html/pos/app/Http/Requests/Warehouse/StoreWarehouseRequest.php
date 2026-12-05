<?php

namespace App\Http\Requests\Warehouse;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreWarehouseRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;

        return [
            'branch_id'  => ['required', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'code'       => ['required', 'string', 'max:50', Rule::unique('warehouses')->where('vendor_id', $vendorId)->whereNull('deleted_at')],
            'name'       => ['required', 'string', 'max:150'],
            'type'       => ['required', Rule::in(['main', 'retail', 'kitchen', 'freezer', 'damaged', 'transit', 'returns'])],
            'is_default' => ['sometimes', 'boolean'],
            'is_active'  => ['sometimes', 'boolean'],
            'notes'      => ['nullable', 'string', 'max:500'],
        ];
    }
}
