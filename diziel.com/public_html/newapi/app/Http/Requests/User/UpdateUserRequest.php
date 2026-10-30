<?php

namespace App\Http\Requests\User;

use App\Enums\User\IdVerificationStatus;
use App\Enums\UserType;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateUserRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     * 
     * Allows:
     * - SuperAdmins to update any user
     * - Users to update their own profile
     */
    public function authorize(): bool
    {
        $user = $this->user();
        $targetUser = $this->route('user');

        // If user is not authenticated, deny access
        if (! $user) {
            return false;
        }

        // SuperAdmins can update any user
        if ($user->isSuperAdmin()) {
            return true;
        }

        // Users can only update their own profile
        return $targetUser && $user->id === $targetUser->id;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $user = $this->user();
        $userId = $this->route('user')?->id ?? $this->route('user');
        $isSuperAdmin = $user?->isSuperAdmin() ?? false;
        $targetUser = $this->route('user');

        $phoneUnique = Rule::unique(User::class, 'phone')
            ->ignore($userId)
            ->withoutTrashed();
        if ($targetUser instanceof User) {
            $phoneUnique->where('type', $targetUser->type->value);
        }

        $rules = [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'email' => ['sometimes', 'required', 'string', 'email', 'max:255', Rule::unique(User::class)->ignore($userId)],
            'password' => ['sometimes', 'string', 'min:8', 'confirmed'],
            'phone' => [
                'nullable',
                'string',
                'max:20',
                $phoneUnique,
            ],
            'photo' => ['nullable', 'image', 'mimes:jpeg,jpg,png,gif,webp', 'max:5120'], // 5MB max
            'date_of_birth' => ['nullable', 'date', 'before:today'],
            'gender' => ['nullable', 'in:male,female,other'],
            'address' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:255'],
            'state' => ['nullable', 'string', 'max:255'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'country' => ['nullable', 'string', 'max:50'],
            'remove_photo' => ['sometimes', 'boolean'],
        ];

        // Only SuperAdmins can change user type and verification status
        if ($isSuperAdmin) {
            $rules['type'] = ['sometimes', 'required', Rule::enum(UserType::class)];
            $rules['id_verification_status'] = ['sometimes', 'required', Rule::enum(IdVerificationStatus::class)];
            $rules['id_rejection_reason'] = ['nullable', 'string', 'max:1000'];
        }

        return $rules;
    }
}
