<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;

class ResetPasswordWithOtpRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'phone' => ['required', 'string', 'regex:/^[0-9+\-\s()]+$/', 'min:10', 'max:20'],
            'otp_code' => ['required', 'string', 'size:4', 'regex:/^[0-9]{4}$/'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ];
    }
}

