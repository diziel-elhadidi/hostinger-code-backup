<?php

namespace App\Http\Requests\Notification;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SendNotificationRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true; // Authorization handled by middleware
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:255'],
            'body' => ['required', 'string', 'max:1000'],
            'target_type' => ['required', 'string', Rule::in(['user', 'driver', 'all_users', 'all_drivers'])],
            'user_id' => ['required_if:target_type,user', 'nullable', 'exists:users,id'],
            'driver_id' => ['required_if:target_type,driver', 'nullable', 'exists:drivers,id'],
            'data' => ['nullable', 'array'],
        ];
    }

    /**
     * Get custom messages for validator errors.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'title.required' => 'The title field is required.',
            'body.required' => 'The body field is required.',
            'target_type.required' => 'The target type field is required.',
            'target_type.in' => 'The target type must be one of: user, driver, all_users, all_drivers.',
            'user_id.required_if' => 'The user ID is required when target type is user.',
            'user_id.exists' => 'The selected user does not exist.',
            'driver_id.required_if' => 'The driver ID is required when target type is driver.',
            'driver_id.exists' => 'The selected driver does not exist.',
        ];
    }
}
