<?php

namespace App\Http\Requests\Device;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateDeviceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;

        return [
            'name'      => ['sometimes', 'required', 'string', 'max:255'],
            'branch_id' => ['sometimes', 'required', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'status'    => ['sometimes', Rule::in(['active', 'inactive'])],
            'type'      => ['sometimes', Rule::in(['pos', 'kiosk', 'mobile'])],
        ];
    }
}
