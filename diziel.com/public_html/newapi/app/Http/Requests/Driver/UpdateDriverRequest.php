<?php

namespace App\Http\Requests\Driver;

use App\Enums\Document\Type;
use App\Enums\UserType;
use App\Enums\Driver\AvailabilityStatus;
use App\Enums\Driver\BackgroundCheckStatus;
use App\Enums\Driver\DrugTestStatus;
use App\Enums\Driver\Status;
use App\Support\NationalIdNormalizer;
use App\Traits\AuthorizesDriverAccess;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;

/**
 * Form request for updating driver information.
 *
 * Allows drivers to update their own profile or super admins to update any driver.
 */
class UpdateDriverRequest extends FormRequest
{
    use AuthorizesDriverAccess;

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->canAccessDriver($this->route('driver'));
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('national_id')) {
            $this->merge([
                'national_id' => NationalIdNormalizer::normalize($this->input('national_id')),
            ]);
        }
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $driverUserId = $this->route('driver')?->user_id;

        $phoneUnique = Rule::unique('users', 'phone')->where('type', UserType::Driver->value);
        if ($driverUserId) {
            $phoneUnique->ignore($driverUserId);
        }

        return [
            // User fields that can be updated
            'name' => ['nullable', 'string', 'max:255'],
            'email' => ['nullable', 'string', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:20', $phoneUnique],
            'photo' => ['nullable', 'image', 'mimes:jpeg,jpg,png,gif,webp', 'max:5120'], // 5MB max
            'remove_photo' => ['sometimes', 'boolean'],
            'date_of_birth' => ['nullable', 'date', 'before:today'],
            'gender' => ['nullable', 'in:male,female,other'],
            'city' => ['nullable', 'string', 'max:255'],
            'state' => ['nullable', 'string', 'max:255'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'country' => ['nullable', 'string', 'max:50'],
            
            // Driver fields
            'address' => ['nullable', 'string'], // عنوان السائق (text)
            'governorate_id' => ['nullable', 'integer', 'exists:governorates,id'], // المحافظة (dropdown)
            'driver_type' => ['nullable', 'string', 'max:50'], // نوع السائق (text)
            'national_id' => ['nullable', 'string', 'max:20', 'unique:drivers,national_id,'.$this->route('driver')->id], // الرقم القومي (text)
            'emergency_contact_name' => ['nullable', 'string', 'max:255'],
            'emergency_contact_phone' => ['nullable', 'string', 'max:20'],
            'status' => ['nullable', 'string', 'in:'.implode(',', array_column(Status::cases(), 'value'))],
            'availability_status' => ['nullable', 'string', 'in:'.implode(',', array_column(AvailabilityStatus::cases(), 'value'))],
            'verified_at' => ['nullable', 'date'],
            'verified_by' => ['nullable', 'exists:users,id'],
            'verification_notes' => ['nullable', 'string'],
            'license_number' => ['nullable', 'string', 'max:50'],
            'license_class' => ['nullable', 'string', 'max:20'],
            'license_type' => ['nullable', 'string', 'max:20'],
            'license_degree' => ['nullable', 'string', 'max:50'], // درجة الرخصة (text)
            'license_issue_date' => ['nullable', 'date'],
            'license_expiry_date' => ['nullable', 'date', 'after:today'],
            'license_issuing_state' => ['nullable', 'string', 'max:50'],
            'license_issuing_country' => ['nullable', 'string', 'max:3'],
            'rating' => ['nullable', 'numeric', 'min:0', 'max:5'],
            'total_rides' => ['nullable', 'integer', 'min:0'],
            'completed_rides' => ['nullable', 'integer', 'min:0'],
            'cancelled_rides' => ['nullable', 'integer', 'min:0'],
            'total_earnings' => ['nullable', 'numeric', 'min:0'],
            'current_lat' => ['nullable', 'numeric', 'between:-90,90'],
            'current_lng' => ['nullable', 'numeric', 'between:-180,180'],
            'current_address' => ['nullable', 'string', 'max:255'],
            'location_updated_at' => ['nullable', 'date'],
            'joined_at' => ['nullable', 'date'],
            'last_active_at' => ['nullable', 'date'],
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
            'sees_consumer_trips' => [
                'sometimes',
                'boolean',
                Rule::prohibitedIf(fn () => $this->user()?->isDriver()
                    && (int) $this->user()->driver?->id === (int) $this->route('driver')?->id),
            ],

            // Documents - array of files with type
            'documents' => ['nullable', 'array', 'max:20'],
            'documents.*.file' => [
                'required',
                File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'])
                    ->max(10240), // 10MB
            ],
            'documents.*.type' => ['required', 'string', 'in:'.implode(',', array_column(Type::cases(), 'value'))],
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
            'national_id.unique' => trans('messages.driver_national_id_already_used'),
            'phone.unique' => trans('messages.driver_phone_already_used'),
        ];
    }
}
