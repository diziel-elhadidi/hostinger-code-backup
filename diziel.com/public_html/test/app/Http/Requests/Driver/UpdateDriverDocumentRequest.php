<?php

namespace App\Http\Requests\Driver;

use App\Enums\Document\Category;
use App\Enums\Document\Type;
use App\Enums\Document\VerificationStatus;
use App\Traits\AuthorizesDriverAccess;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rules\File;

/**
 * Form request for updating a driver document.
 *
 * Allows drivers to update their own documents or super admins to update for any driver.
 */
class UpdateDriverDocumentRequest extends FormRequest
{
    use AuthorizesDriverAccess;

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->canAccessDriver($this->route('driver'));
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'file' => [
                'sometimes',
                File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'])
                    ->max(10240), // 10MB
            ],
            'type' => ['sometimes', 'string', 'in:'.implode(',', array_column(Type::cases(), 'value'))],
            'category' => ['nullable', 'string', 'in:'.implode(',', array_column(Category::cases(), 'value'))],
            'document_number' => ['nullable', 'string', 'max:100'],
            'issue_date' => ['nullable', 'date'],
            'expiry_date' => ['nullable', 'date', 'after:issue_date'],
            'issuing_authority' => ['nullable', 'string', 'max:100'],
            'is_required' => ['nullable', 'boolean'],
            'is_sensitive' => ['nullable', 'boolean'],
            'metadata' => ['nullable', 'array'],
            'verification_status' => ['sometimes', 'string', 'in:'.implode(',', array_column(VerificationStatus::cases(), 'value'))],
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
            'file.max' => trans('validation.document_file_size_exceeded', ['max' => '10MB']),
            'type.in' => trans('validation.document_type_invalid'),
            'expiry_date.after' => trans('validation.expiry_date_after_issue_date'),
        ];
    }
}
