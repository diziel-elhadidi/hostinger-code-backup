<?php

namespace App\Http\Requests\User;

use Illuminate\Foundation\Http\FormRequest;

class UploadUserNationalIdRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'front_image' => ['required', 'file', 'max:10240'],
            'back_image' => ['required', 'file', 'max:10240'],
        ];
    }
}
