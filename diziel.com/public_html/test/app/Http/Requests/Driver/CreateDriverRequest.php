<?php

namespace App\Http\Requests\Driver;

use App\Enums\Document\Type;
use App\Enums\Driver\AvailabilityStatus;
use App\Enums\Driver\BackgroundCheckStatus;
use App\Enums\Driver\DrugTestStatus;
use App\Enums\Driver\Status;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rules\File;

/**
 * Form request for admin creating a driver with optional documents.
 */
class CreateDriverRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        // Only superAdmin can create drivers via this endpoint
        return $this->user()?->isSuperAdmin() ?? false;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $documentTypes = implode(',', array_column(Type::cases(), 'value'));

        // Build national_id validation rules conditionally
        $nationalIdRules = ['nullable', 'string', 'max:20'];
        if (Schema::hasColumn('drivers', 'national_id')) {
            $nationalIdRules[] = 'unique:drivers,national_id';
        }

        return [
            // User fields
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'name' => ['required_without:user_id', 'string', 'max:255'],
            'email' => ['nullable', 'string', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required_without:user_id', 'string', 'min:8', 'confirmed'],
            'phone' => ['nullable', 'string', 'max:20'],
            'photo' => ['nullable', 'image', 'mimes:jpeg,jpg,png,gif,webp', 'max:5120'], // 5MB max
            'photo_url' => ['nullable', 'string', 'url', 'max:255'],
            'date_of_birth' => ['nullable', 'date', 'before:today'],
            'gender' => ['nullable', 'in:male,female,other'],
            'city' => ['nullable', 'string', 'max:255'],
            'state' => ['nullable', 'string', 'max:255'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'country' => ['nullable', 'string', 'max:50'],

            // Driver fields
            'address' => ['nullable', 'string'], // عنوان السائق (text)
            'governorate_id' => ['nullable', 'integer', 'exists:governorates,id'], // المحافظة
            'driver_type' => ['nullable', 'string', 'max:50'], // نوع السائق
            'national_id' => $nationalIdRules, // الرقم القومي
            'emergency_contact_name' => ['nullable', 'string', 'max:255'],
            'emergency_contact_phone' => ['nullable', 'string', 'max:20'],
            'status' => ['nullable', 'string', 'in:'.implode(',', array_column(Status::cases(), 'value'))],
            'availability_status' => ['nullable', 'string', 'in:'.implode(',', array_column(AvailabilityStatus::cases(), 'value'))],
            'license_number' => ['nullable', 'string', 'max:50'],
            'license_class' => ['nullable', 'string', 'max:20'],
            'license_type' => ['nullable', 'string', 'max:20'],
            'license_degree' => ['nullable', 'string', 'max:50'], // درجة الرخصة
            'license_issue_date' => ['nullable', 'date'],
            'license_expiry_date' => ['nullable', 'date', 'after:today'],
            'license_issuing_state' => ['nullable', 'string', 'max:50'],
            'license_issuing_country' => ['nullable', 'string', 'max:3'],
            'background_check_status' => ['nullable', 'string', 'in:'.implode(',', array_column(BackgroundCheckStatus::cases(), 'value'))],
            'background_check_date' => ['nullable', 'date'],
            'criminal_record_file' => ['nullable', File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'])->max(10240)], // ملف الصحيفة الجنائية
            'drug_test_status' => ['nullable', 'string', 'in:'.implode(',', array_column(DrugTestStatus::cases(), 'value'))],
            'drug_test_date' => ['nullable', 'date'],
            'drug_test_file' => ['nullable', File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'])->max(10240)], // ملف فحص المخدرات
            'insurance_provider' => ['nullable', 'string', 'max:100'],
            'insurance_policy_number' => ['nullable', 'string', 'max:50'],
            'insurance_expiry_date' => ['nullable', 'date', 'after:today'],
            'bank_name' => ['nullable', 'string', 'max:100'],
            'bank_account_holder' => ['nullable', 'string', 'max:255'],
            'bank_account_number_encrypted' => ['nullable', 'string', 'max:255'],
            'bank_routing_number' => ['nullable', 'string', 'max:20'],

            // Documents - array of files with type
            'documents' => ['nullable', 'array', 'max:20'],
            'documents.*.file' => [
                'required',
                File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'])
                    ->max(10240), // 10MB
            ],
            'documents.*.type' => ['required', 'string', 'in:'.$documentTypes],
            'documents.*.category' => ['nullable', 'string'],
            'documents.*.document_number' => ['nullable', 'string', 'max:100'],
            'documents.*.issue_date' => ['nullable', 'date'],
            'documents.*.expiry_date' => ['nullable', 'date', 'after:documents.*.issue_date'],
            'documents.*.issuing_authority' => ['nullable', 'string', 'max:100'],
            'documents.*.is_required' => ['nullable', 'boolean'],
            'documents.*.is_sensitive' => ['nullable', 'boolean'],
            'documents.*.metadata' => ['nullable', 'array'],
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
            'documents.*.file.required' => trans('validation.document_file_required'),
            'documents.*.file.max' => trans('validation.document_file_size_exceeded', ['max' => '10MB']),
            'documents.*.type.required' => trans('validation.document_type_required'),
            'documents.*.type.in' => trans('validation.document_type_invalid'),
        ];
    }
}
