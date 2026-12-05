<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;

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
        ];
    }
}
