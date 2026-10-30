<?php

namespace App\Http\Requests\Order;

use App\Models\Branch;
use App\Models\Warehouse;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;
use Illuminate\Validation\Rule;

class StoreOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;

        return [
            'branch_id'   => ['required', 'string', Rule::exists(Branch::class, 'id')->where('vendor_id', $vendorId)->where('is_active', true)],
            'warehouse_id'=> ['required', 'string', Rule::exists(Warehouse::class, 'id')->where('vendor_id', $vendorId)->where('is_active', true)],
            'shift_id'    => ['nullable', 'string', Rule::exists('shifts', 'id')->where('vendor_id', $vendorId)->where('status', 'open')],
            'customer_id' => ['nullable', 'string', Rule::exists('customers', 'id')->where('vendor_id', $vendorId)],
            'discount'    => ['nullable', 'numeric', 'min:0'],
            'tax_rate'    => ['nullable', 'numeric', 'min:0', 'max:100'],
            'note'        => ['nullable', 'string', 'max:500'],

            'items'                  => ['required', 'array', 'min:1'],
            'items.*.product_id'     => ['required', 'string', Rule::exists('products', 'id')->where('vendor_id', $vendorId)->where('is_active', true)],
            'items.*.quantity'       => ['required', 'numeric', 'min:0.01'],
            'items.*.discount'       => ['nullable', 'numeric', 'min:0'],

            'payments'           => ['required', 'array', 'min:1'],
            'payments.*.method'  => ['required', Rule::in(['cash', 'card', 'wallet', 'voucher', 'other'])],
            'payments.*.amount'  => ['required', 'numeric', 'min:0.01'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }

            $branchId = (string) $this->input('branch_id');
            $warehouseId = (string) $this->input('warehouse_id');
            $vendorId = $this->user()->vendor_id;

            $belongs = Warehouse::query()
                ->where('id', $warehouseId)
                ->where('vendor_id', $vendorId)
                ->where('branch_id', $branchId)
                ->exists();

            if (! $belongs) {
                $validator->errors()->add('warehouse_id', 'The selected warehouse does not belong to the selected branch.');
            }
        });
    }
}
