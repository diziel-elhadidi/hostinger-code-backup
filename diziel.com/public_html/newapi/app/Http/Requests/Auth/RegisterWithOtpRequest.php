<?php

namespace App\Http\Requests\Auth;

use App\Models\Governorate;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class RegisterWithOtpRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'phone' => [
                'required',
                'string',
                'regex:/^[0-9+\-\s()]+$/',
                'min:10',
                'max:20',
                // Unique check removed - handled in controller
                // Controller checks if user exists and if already registered
            ],
            'email' => [
                'nullable',
                'string',
                'email',
                'max:255',
                // Unique check removed - handled in controller
                // Controller will check uniqueness when updating
            ],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'otp_code' => ['required', 'string', 'size:4', 'regex:/^[0-9]{4}$/'],
            'country' => ['nullable', 'string', 'max:50'],
            'city' => ['nullable', 'string', 'max:255'],
            'state' => ['nullable', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:255'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'date_of_birth' => ['nullable', 'date', 'before:today'],
            'gender' => ['nullable', 'string', 'in:male,female,other'],
            'national_id_front' => ['nullable', 'required_with:national_id_back', 'file', 'max:10240'],
            'national_id_back' => ['nullable', 'required_with:national_id_front', 'file', 'max:10240'],
            'country_id' => ['nullable', 'integer', 'exists:countries,id'],
            'governorate_id' => ['nullable', 'integer', 'exists:governorates,id'],
            'national_id' => ['nullable', 'string', 'max:32', 'regex:/^[0-9]+$/', Rule::unique(User::class, 'national_id')->withoutTrashed()],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $countryId = $this->input('country_id');
            $governorateId = $this->input('governorate_id');
            if ($countryId === null || $countryId === '' || $governorateId === null || $governorateId === '') {
                return;
            }
            $belongs = Governorate::query()
                ->whereKey($governorateId)
                ->where('country_id', (int) $countryId)
                ->exists();
            if (! $belongs) {
                $validator->errors()->add('governorate_id', trans('messages.governorate_country_mismatch'));
            }
        });
    }
}
