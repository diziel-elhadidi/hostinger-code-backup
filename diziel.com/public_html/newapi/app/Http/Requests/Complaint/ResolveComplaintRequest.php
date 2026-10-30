<?php

namespace App\Http\Requests\Complaint;

use App\Models\Complaint;
use Illuminate\Foundation\Http\FormRequest;

class ResolveComplaintRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $user = $this->user();
        $complaint = $this->route('complaint');

        if (! $user || ! $complaint instanceof Complaint) {
            return false;
        }

        if ($user->isSuperAdmin()) {
            return true;
        }

        // Fleet: same organization as complained-about entity + resolve permission (service still validates)
        if ($user->isOrganizationStaff() && $user->hasPermission('complaints.resolve')) {
            $tied = $complaint->tiedOrganizationId();

            return $tied !== null && (int) $tied === (int) $user->organization_id;
        }

        return false;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'resolution_notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}

