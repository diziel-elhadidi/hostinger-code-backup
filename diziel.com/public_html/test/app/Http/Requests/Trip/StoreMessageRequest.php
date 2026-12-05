<?php

namespace App\Http\Requests\Trip;

use App\Models\Trip;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rules\File;

class StoreMessageRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $trip = $this->route('trip');

        if (! ($trip instanceof Trip)) {
            return false;
        }

        $user = $this->user();
        if (! $user) {
            return false;
        }

        // SuperAdmins can send messages for any trip
        if ($user->isSuperAdmin()) {
            return true;
        }

        // Trip owner can send messages
        if ($trip->user_id === $user->id) {
            return true;
        }

        // Accepted driver can send messages
        if ($user->isDriver() && $trip->accepted_driver_id === $user->driver?->id) {
            return true;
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
            'message' => ['required', 'string', 'max:5000'],
            'attachment' => [
                'nullable',
                File::types(['jpg', 'jpeg', 'png', 'gif', 'pdf', 'doc', 'docx'])
                    ->max(10240), // 10MB
            ],
        ];
    }

    /**
     * Get custom validation messages.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'message.required' => __('validation.required', ['attribute' => __('messages.message')]),
            'message.string' => __('validation.string', ['attribute' => __('messages.message')]),
            'message.max' => __('validation.max.string', ['attribute' => __('messages.message'), 'max' => 5000]),
            'attachment.file' => __('validation.file', ['attribute' => __('messages.attachment')]),
            'attachment.max' => __('validation.max.file', ['attribute' => __('messages.attachment'), 'max' => 10240]),
        ];
    }
}
