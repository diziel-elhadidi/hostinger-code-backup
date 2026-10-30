<?php

namespace App\Http\Requests\Complaint;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreComplaintRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $user = $this->user();
        // Users and drivers can create complaints
        return ($user?->isUser() || $user?->isDriver()) ?? false;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'subject' => ['required', 'string', 'max:255'],
            'description' => ['required', 'string', 'max:2000'],
            'complaintable_type' => ['nullable', 'string', Rule::in(['Trip', 'Driver', 'User'])],
            'complaintable_id' => [
                'required_if:complaintable_type,Trip',
                'required_if:complaintable_type,Driver',
                'required_if:complaintable_type,User',
                'nullable',
                'integer',
                function ($attribute, $value, $fail) {
                    $type = $this->input('complaintable_type');
                    if ($type && $value) {
                        // Validate that the complaintable entity exists
                        $modelClass = match ($type) {
                            'Trip' => \App\Models\Trip::class,
                            'Driver' => \App\Models\Driver::class,
                            'User' => \App\Models\User::class,
                            default => null,
                        };

                        if ($modelClass && ! $modelClass::find($value)) {
                            $fail("The selected {$type} does not exist.");
                        }
                    }
                },
            ],
        ];
    }
}

