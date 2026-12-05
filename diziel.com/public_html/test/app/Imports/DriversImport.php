<?php

namespace App\Imports;

use App\Models\Driver;
use App\Models\User;
use App\Enums\Driver\Status;
use App\Enums\Driver\AvailabilityStatus;
use Maatwebsite\Excel\Concerns\ToModel;
use Maatwebsite\Excel\Concerns\WithHeadingRow;
use Maatwebsite\Excel\Concerns\WithValidation;
use Maatwebsite\Excel\Concerns\SkipsOnFailure;
use Maatwebsite\Excel\Concerns\SkipsFailures;
use Maatwebsite\Excel\Concerns\WithBatchInserts;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\DB;

class DriversImport implements ToModel, WithHeadingRow, WithValidation, SkipsOnFailure
{
    use SkipsFailures;

    private $rowCount = 0;


    /**
     * @param array $row
     *
     * @return \Illuminate\Database\Eloquent\Model|null
     */
    public function model(array $row)
    {

        return DB::transaction(function () use ($row) {
            // Create or get user
            $user = $this->createOrGetUser($row);

            // Create driver
            $driver = new Driver([
                'user_id' => $user->id,
                'address' => $this->normalizeValue($row['address'] ?? $row['العنوان'] ?? null),
                'driver_type' => $this->normalizeValue($row['driver_type'] ?? $row['نوع_السائق'] ?? null),
                'national_id' => $this->normalizeValue($row['national_id'] ?? $row['الرقم_القومي'] ?? null),
                'emergency_contact_name' => $this->normalizeValue($row['emergency_contact_name'] ?? $row['اسم_جهة_الاتصال_الطوارئ'] ?? null),
                'emergency_contact_phone' => $this->normalizeValue($row['emergency_contact_phone'] ?? $row['هاتف_جهة_الاتصال_الطوارئ'] ?? null),
                'status' => $this->mapStatus($this->normalizeValue($row['status'] ?? $row['الحالة'] ?? null) ?? 'pending'),
                'availability_status' => $this->mapAvailabilityStatus($this->normalizeValue($row['availability_status'] ?? $row['حالة_التوفر'] ?? null) ?? 'offline'),
                'license_number' => $this->normalizeValue($row['license_number'] ?? $row['رقم_الرخصة'] ?? null),
                'license_class' => $this->normalizeValue($row['license_class'] ?? $row['فئة_الرخصة'] ?? null),
                'license_type' => $this->normalizeValue($row['license_type'] ?? $row['نوع_الرخصة'] ?? null),
                'license_degree' => $this->normalizeValue($row['license_degree'] ?? $row['درجة_الرخصة'] ?? null),
                'license_issue_date' => $this->parseDate($this->normalizeValue($row['license_issue_date'] ?? $row['تاريخ_إصدار_الرخصة'] ?? null)),
                'license_expiry_date' => $this->parseDate($this->normalizeValue($row['license_expiry_date'] ?? $row['تاريخ_انتهاء_الرخصة'] ?? null)),
                'license_issuing_state' => $this->normalizeValue($row['license_issuing_state'] ?? $row['ولاية_إصدار_الرخصة'] ?? null),
                'license_issuing_country' => $this->normalizeValue($row['license_issuing_country'] ?? $row['دولة_إصدار_الرخصة'] ?? null) ?? 'US',
            ]);

            $driver->save();
            // Increment count only on success
            $this->rowCount++;

            return $driver;
        });
    }

    /**
     * Normalize value to string (handles numeric values from Excel)
     */
    private function normalizeValue($value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        
        // Convert to string and trim
        return trim((string) $value);
    }

    /**
     * Create or get user from row data
     */
    private function createOrGetUser(array $row): User
    {
        $email = $this->normalizeValue($row['email'] ?? $row['البريد_الإلكتروني'] ?? null);
        $phone = $this->normalizeValue($row['phone'] ?? $row['الهاتف'] ?? null);

        // Try to find existing user by email or phone
        if ($email) {
            $user = User::where('email', $email)->first();
            if ($user) {
                // Check if user already has a driver
                $existingDriver = Driver::where('user_id', $user->id)->first();
                if ($existingDriver) {
                    throw new \Exception("User with email {$email} already has a driver profile.");
                }
                return $user;
            }
        }

        if ($phone) {
            $user = User::where('phone', $phone)->first();
            if ($user) {
                // Check if user already has a driver
                $existingDriver = Driver::where('user_id', $user->id)->first();
                if ($existingDriver) {
                    throw new \Exception("User with phone {$phone} already has a driver profile.");
                }
                return $user;
            }
        }

        // Create new user
        $password = $this->normalizeValue($row['password'] ?? $row['كلمة_المرور'] ?? null) ?? 'password123'; // Default password
        $name = $this->normalizeValue($row['name'] ?? $row['الاسم'] ?? null) ?? 'Driver ' . $this->rowCount;

        if (!$name || $name === '') {
            throw new \Exception("Name is required for driver creation.");
        }

        return User::create([
            'name' => $name,
            'email' => $email,
            'phone' => $phone,
            'password' => Hash::make($password),
            'type' => \App\Enums\UserType::Driver->value,
        ]);
    }

    /**
     * Map status values
     */
    private function mapStatus(?string $status): string
    {
        if (!$status) {
            return Status::Pending->value;
        }

        $status = strtolower(trim($status));

        // English mappings
        if (in_array($status, ['pending', 'قيد_الانتظار', 'قيد الانتظار'])) {
            return Status::Pending->value;
        }

        if (in_array($status, ['verified', 'مؤكد', 'متحقق'])) {
            return Status::Verified->value;
        }

        if (in_array($status, ['rejected', 'مرفوض', 'مرفوض'])) {
            return Status::Rejected->value;
        }

        if (in_array($status, ['suspended', 'معلق', 'معلق'])) {
            return Status::Suspended->value;
        }

        return Status::Pending->value;
    }

    /**
     * Map availability status values
     */
    private function mapAvailabilityStatus(?string $status): string
    {
        if (!$status) {
            return AvailabilityStatus::Offline->value;
        }

        $status = strtolower(trim($status));

        // English mappings
        if (in_array($status, ['available', 'متاح', 'متاح'])) {
            return AvailabilityStatus::Available->value;
        }

        if (in_array($status, ['busy', 'مشغول', 'مشغول'])) {
            return AvailabilityStatus::Busy->value;
        }

        if (in_array($status, ['offline', 'غير_متصل', 'غير متصل'])) {
            return AvailabilityStatus::Offline->value;
        }

        return AvailabilityStatus::Offline->value;
    }

    /**
     * Parse date from various formats
     */
    private function parseDate(?string $date): ?string
    {
        if (!$date) {
            return null;
        }

        try {
            // Try to parse as date
            $parsed = \Carbon\Carbon::parse($date);
            return $parsed->format('Y-m-d');
        } catch (\Exception $e) {
            return null;
        }
    }

    /**
     * Validation rules
     * Note: unique rules are handled manually in createOrGetUser to avoid issues with batch imports
     * Note: We accept numeric values and convert them to strings in normalizeValue()
     */
    public function rules(): array
    {
        return [
            'name' => 'required_without:الاسم|string|max:255',
            'الاسم' => 'required_without:name|string|max:255',
            'email' => 'nullable|email|max:255',
            'البريد_الإلكتروني' => 'nullable|email|max:255',
            'phone' => 'nullable|max:20',
            'الهاتف' => 'nullable|max:20',
            'password' => 'nullable|min:8',
            'كلمة_المرور' => 'nullable|min:8',
            'address' => 'nullable|string',
            'العنوان' => 'nullable|string',
            'driver_type' => 'nullable|string|max:50',
            'نوع_السائق' => 'nullable|string|max:50',
            'national_id' => 'nullable|max:20',
            'الرقم_القومي' => 'nullable|max:20',
            'emergency_contact_name' => 'nullable|string|max:255',
            'اسم_جهة_الاتصال_الطوارئ' => 'nullable|string|max:255',
            'emergency_contact_phone' => 'nullable|max:20',
            'هاتف_جهة_الاتصال_الطوارئ' => 'nullable|max:20',
            'status' => 'nullable|string',
            'الحالة' => 'nullable|string',
            'availability_status' => 'nullable|string',
            'حالة_التوفر' => 'nullable|string',
            'license_number' => 'nullable|string|max:50',
            'رقم_الرخصة' => 'nullable|string|max:50',
            'license_class' => 'nullable|string|max:20',
            'فئة_الرخصة' => 'nullable|string|max:20',
            'license_type' => 'nullable|string|max:20',
            'نوع_الرخصة' => 'nullable|string|max:20',
            'license_degree' => 'nullable|string|max:50',
            'درجة_الرخصة' => 'nullable|string|max:50',
            'license_issue_date' => 'nullable|date',
            'تاريخ_إصدار_الرخصة' => 'nullable|date',
            'license_expiry_date' => 'nullable|date',
            'تاريخ_انتهاء_الرخصة' => 'nullable|date',
            'license_issuing_state' => 'nullable|string|max:50',
            'ولاية_إصدار_الرخصة' => 'nullable|string|max:50',
            'license_issuing_country' => 'nullable|string|max:3',
            'دولة_إصدار_الرخصة' => 'nullable|string|max:3',
        ];
    }

    /**
     * Get the number of rows imported
     */
    public function getRowCount(): int
    {
        return $this->rowCount;
    }
}
