<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;

class UploadNationalIdBeforeLoginRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'phone' => ['required', 'string', 'regex:/^[0-9+\-\s()]+$/', 'min:10', 'max:20'],
            'password' => ['required', 'string'],
            'front_image' => ['required', 'file', 'max:10240'],
            'back_image' => ['required', 'file', 'max:10240'],
        ];
    }
}
