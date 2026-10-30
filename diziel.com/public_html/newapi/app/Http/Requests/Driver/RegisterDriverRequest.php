<?php

namespace App\Http\Requests\Driver;

use App\Enums\Document\Type;
use App\Enums\UserType;
use App\Models\User;
use App\Support\DriverInternationalDocuments;
use App\Support\NationalIdNormalizer;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\Rule;

/**
 * Form request for public driver registration with optional documents.
 */
class RegisterDriverRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        // Public registration - no authentication required
        return true;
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
        $documentTypes = implode(',', array_column(Type::cases(), 'value'));

        // Build national_id validation rules conditionally
        $nationalIdRules = ['nullable', 'string', 'max:20'];
        if (Schema::hasColumn('drivers', 'national_id')) {
            $nationalIdRules[] = Rule::unique('drivers', 'national_id');
        }

        return [
            // User fields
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
            'photo' => ['nullable', 'image', 'mimes:jpeg,jpg,png,gif,webp', 'max:5120'], // 5MB max
            'photo_url' => ['nullable', 'string', 'url', 'max:255'],
            'date_of_birth' => ['nullable', 'date', 'before:today'],
            'gender' => ['nullable', 'in:male,female,other'],
            'address' => ['nullable', 'string'], // عنوان السائق (text)
            'city' => ['nullable', 'string', 'max:255'],
            'state' => ['nullable', 'string', 'max:255'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'country' => ['nullable', 'string', 'max:50'],

            // Driver fields
            'governorate_id' => ['nullable', 'integer', 'exists:governorates,id'], // المحافظة
            'driver_type' => ['nullable', 'string', 'max:50'], // نوع السائق (محلي/دولي)
            'national_id' => $nationalIdRules, // الرقم القومي
            'emergency_contact_name' => ['nullable', 'string', 'max:255'],
            'emergency_contact_phone' => ['nullable', 'string', 'max:20'],
            'license_number' => ['nullable', 'string', 'max:50'],
            'license_class' => ['nullable', 'string', 'max:20'],
            'license_type' => ['nullable', 'string', 'max:20'],
            'license_degree' => ['nullable', 'string', 'max:50'], // درجة الرخصة
            'license_issue_date' => ['nullable', 'date'],
            'license_expiry_date' => ['nullable', 'date', 'after:today'],
            'license_issuing_state' => ['nullable', 'string', 'max:50'],
            'license_issuing_country' => ['nullable', 'string', 'max:100'],
            'criminal_record_file' => ['nullable', File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'])->max(10240)], // ملف الصحيفة الجنائية
            'drug_test_file' => ['nullable', File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'])->max(10240)], // ملف فحص المخدرات
            'passport_file' => ['nullable', File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'webp', 'heic', 'heif'])->max(10240)],
            'residence_permit_file' => ['nullable', File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'webp', 'heic', 'heif'])->max(10240)],

            // Documents - array of files with type
            'documents' => ['nullable', 'array', 'max:20'],
            'documents.*.file' => [
                'required',
                File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'webp', 'heic', 'heif'])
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

    public function withValidator(\Illuminate\Contracts\Validation\Validator $validator): void
    {
        $validator->after(function (\Illuminate\Validation\Validator $v): void {
            $phone = $this->input('phone');
            $email = $this->input('email');
            if (filled($email) && filled($phone)) {
                $user = User::query()->forPhoneAndType($phone, UserType::Driver)->first();
                if ($user && User::query()->where('email', $email)->where('id', '!=', $user->id)->exists()) {
                    $v->errors()->add('email', trans('messages.driver_email_already_used'));
                }
            }

            DriverInternationalDocuments::assertInternationalDocumentsPresent($v, $this);
        });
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
        ];
    }
}
