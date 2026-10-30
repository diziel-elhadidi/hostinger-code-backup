<?php

namespace App\Http\Requests\Api;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateReservationStatusRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'status' => ['required', 'string', Rule::in([
                'pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show',
            ])],
            'notes' => ['nullable', 'string', 'max:500'],
        ];
    }
}
