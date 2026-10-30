<?php

namespace App\Http\Requests\Driver;

use App\Models\Driver;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Form request for verifying or rejecting a driver document.
 *
 * Platform SuperAdmins may verify any driver. Organization staff (TenantAdmin / dashboard Admin)
 * may verify when they have the drivers.verify permission and the driver belongs to their organization.
 */
class VerifyDriverDocumentRequest extends FormRequest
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

        if ($user->isSuperAdmin()) {
            return true;
        }

        $driver = $this->route('driver');
        if (! $driver instanceof Driver) {
            return false;
        }

        if (! $user->isOrganizationStaff() || ! $user->hasPermission('drivers.verify')) {
            return false;
        }

        if (! $driver->organization_id) {
            return false;
        }

        return (int) $driver->organization_id === (int) $user->organization_id;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'rejection_reason' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * Configure the validator instance.
     */
    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            // If rejection_reason is provided, it means we're rejecting
            // This is handled in the controller/service logic
        });
    }
}
