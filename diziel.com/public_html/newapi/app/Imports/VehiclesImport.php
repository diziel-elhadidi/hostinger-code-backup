<?php

namespace App\Imports;

use App\Enums\UserType;
use App\Models\Driver;
use App\Models\User;
use App\Models\Vehicle;
use App\Enums\Vehicle\PartType;
use App\Enums\Vehicle\Status;
use App\Enums\Vehicle\VerificationStatus;
use Maatwebsite\Excel\Concerns\ToModel;
use Maatwebsite\Excel\Concerns\WithHeadingRow;
use Maatwebsite\Excel\Concerns\WithValidation;
use Maatwebsite\Excel\Concerns\SkipsOnFailure;
use Maatwebsite\Excel\Concerns\SkipsFailures;
use Illuminate\Support\Facades\DB;

class VehiclesImport implements ToModel, WithHeadingRow, WithValidation, SkipsOnFailure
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
            try {
                // Normalize row keys to handle variations (spaces, case, etc.)
                $normalizedRow = $this->normalizeRowKeys($row);
                
                // Get driver by phone number - check both original and normalized keys
                $phone = $row["phone"] ?? $row["الهاتف"] ?? $row["driver_phone"] ?? $row["هاتف_السائق"] 
                      ?? $normalizedRow["phone"] ?? $normalizedRow["driver_phone"] ?? null;
                
                // Convert to string if numeric (Excel may read numbers as integers)
                if ($phone !== null && is_numeric($phone)) {
                    $phone = (string) $phone;
                }
                
                if (!$phone || trim($phone) === "") {
                    throw new \Exception("Phone number is required to find driver.");
                }

                // Find driver by phone
                $driver = $this->findDriverByPhone($phone);
                
                if (!$driver) {
                    throw new \Exception("Driver with phone number {$phone} not found.");
                }

                // Create head vehicle
                try {
                    $head = $this->createHeadVehicle($row, $driver->id);
                } catch (\Illuminate\Database\QueryException $e) {
                    if ($e->getCode() == 23000) { // Integrity constraint violation
                        throw new \Exception($this->parseDatabaseError($e));
                    }
                    throw $e;
                }
                
                // Create trailer vehicle
                try {
                    $trailer = $this->createTrailerVehicle($row, $driver->id, $head->id);
                } catch (\Illuminate\Database\QueryException $e) {
                    if ($e->getCode() == 23000) { // Integrity constraint violation
                        throw new \Exception($this->parseDatabaseError($e));
                    }
                    throw $e;
                }

                // Return head (main vehicle)
                // Increment count only on success
                $this->rowCount++;
                return $head;
            } catch (\Exception $e) {
                throw $e;
            }
            
        });
    }

    /**
     * Normalize phone number by removing non-numeric characters
     * Handles formats like: 20-1226874034, 01226874034, +201226874034, etc.
     */
    private function normalizePhone(string $phone): string
    {
        // Remove all non-numeric characters
        $normalized = preg_replace('/[^0-9]/', '', $phone);
        
        // Remove leading zeros if present
        $normalized = ltrim($normalized, '0');
        
        return $normalized;
    }

    /**
    /**
     * Find driver by phone number
     * Handles various phone formats: +20-1226874034, 1226874034, 01226874034, etc.
     */
    private function findDriverByPhone(string $phone): ?Driver
    {
        // Normalize the input phone: remove all non-numeric characters
        $inputNumeric = preg_replace("/[^0-9]/", "", $phone);
        
        // Generate all possible variations of the input phone
        $phoneVariations = [];
        
        // Add original numeric version
        $phoneVariations[] = $inputNumeric;
        
        // If starts with 20, try without 20 prefix (e.g., 201226874034 -> 1226874034)
        if (strpos($inputNumeric, "20") === 0 && strlen($inputNumeric) > 2) {
            $phoneVariations[] = substr($inputNumeric, 2); // e.g., 1226874034
            $phoneVariations[] = "0" . substr($inputNumeric, 2); // e.g., 01226874034
        }
        
        // If doesn't start with 20, try adding 20 prefix (e.g., 1226874034 -> 201226874034)
        if (strpos($inputNumeric, "20") !== 0) {
            $phoneVariations[] = "20" . $inputNumeric; // e.g., 201226874034
            $phoneVariations[] = "0" . $inputNumeric; // e.g., 01226874034
        }
        
        // Remove duplicates and empty values
        $phoneVariations = array_filter(array_unique($phoneVariations));
        
        // Search in users table by normalizing phone numbers in database
        // We need to compare normalized versions because DB might have +20-1226874034
        $users = User::whereNotNull("phone")->where('type', UserType::Driver)->get();
        
        foreach ($users as $dbUser) {
            // Normalize phone from database: remove all non-numeric characters
            $dbPhoneNumeric = preg_replace("/[^0-9]/", "", $dbUser->phone);
            
            // Check if normalized DB phone matches any of our variations
            foreach ($phoneVariations as $variation) {
                if ($dbPhoneNumeric === $variation) {
                    // Found matching user
                    return Driver::where("user_id", $dbUser->id)->first();
                }
            }
        }
        
        return null;
    }

    /**
     * Create head vehicle
     */
    /**
     * Parse database error and return user-friendly message
     */
    private function parseDatabaseError(\Exception $e): string
    {
        $message = $e->getMessage();
        
        // Check for duplicate entry errors
        if (strpos($message, "Duplicate entry") !== false) {
            // Extract the duplicate value and field name
            if (preg_match("/Duplicate entry '([^']+)' for key '([^']+)'/", $message, $matches)) {
                $duplicateValue = $matches[1];
                $keyName = $matches[2];
                
                // Map key names to Arabic field names
                $fieldNames = [
                    "vehicles_license_plate_unique" => "لوحة المركبة",
                    "vehicles_vin_unique" => "رقم الهيكل (VIN)",
                    "vehicles_chassis_number_unique" => "رقم الشاسيه",
                    "vehicles_engine_number_unique" => "رقم المحرك",
                ];
                
                $fieldName = $fieldNames[$keyName] ?? $keyName;
                
                return "القيمة '{$duplicateValue}' موجودة مسبقاً في حقل {$fieldName}. يرجى استخدام قيمة مختلفة.";
            }
            
            return "القيمة موجودة مسبقاً في قاعدة البيانات. يرجى التحقق من البيانات المدخلة.";
        }
        
        // Return original message if not a duplicate error
        return $message;
    }

    private function createHeadVehicle(array $row, int $driverId): Vehicle
    {
        return Vehicle::create([
            'driver_id' => $driverId,
            'part_type' => PartType::Head->value,
            'make' => $row['head_make'] ?? $row['ماركة_الرأس'] ?? $row['make'] ?? $row['العلامة_التجارية'] ?? null,
            'model' => $row['head_model'] ?? $row['موديل_الرأس'] ?? $row['model'] ?? $row['الموديل'] ?? null,
            'year' => $this->parseInteger($row['head_year'] ?? $row['سنة_الرأس'] ?? $row['year'] ?? $row['السنة'] ?? null),
            'color' => $row['color'] ?? $row['اللون'] ?? null,
            'license_plate' => $row['head_license_plate'] ?? $row['لوحة_الرأس'] ?? $row['license_plate'] ?? $row['لوحة_المركبة'] ?? null,
            'vin' => $row['head_vin'] ?? $row['vin_الرأس'] ?? $row['vin'] ?? null,
            'chassis_number' => $row['head_chassis_number'] ?? $row['رقم_الشاسيه_الرأس'] ?? $row['chassis_number'] ?? $row['رقم_الشاسيه'] ?? null,
            'engine_number' => $row['head_engine_number'] ?? $row['رقم_المحرك_الرأس'] ?? $row['engine_number'] ?? $row['رقم_المحرك'] ?? null,
            'vehicle_type_id' => $this->parseInteger($row['vehicle_type_id'] ?? $row['نوع_المركبة'] ?? null),
            'fuel_type' => $row['head_fuel_type'] ?? $row['نوع_الوقود_الرأس'] ?? $row['fuel_type'] ?? $row['نوع_الوقود'] ?? null,
            'transmission' => $row['head_transmission'] ?? $row['نوع_ناقل_الحركة_الرأس'] ?? $row['transmission'] ?? $row['نوع_ناقل_الحركة'] ?? 'automatic',
            'number_of_axles' => $this->parseInteger($row['head_axles'] ?? $row['عدد_المحاور_الرأس'] ?? $row['number_of_axles'] ?? $row['عدد_المحاور'] ?? null),
            'max_load' => $this->parseDecimal($row['head_max_load'] ?? $row['الحمولة_القصوى_الرأس'] ?? $row['max_load'] ?? $row['الحمولة_القصوى'] ?? null),
            'length' => $this->parseDecimal($row['head_length'] ?? $row['الطول_الرأس'] ?? $row['length'] ?? $row['الطول'] ?? null),
            'status' => $this->mapStatus($row['status'] ?? $row['الحالة'] ?? 'active'),
            'verification_status' => $this->mapVerificationStatus($row['verification_status'] ?? $row['حالة_التحقق'] ?? 'pending'),
            'registration_number' => $row['head_registration_number'] ?? $row['رقم_التسجيل_الرأس'] ?? $row['registration_number'] ?? $row['رقم_التسجيل'] ?? null,
            'registration_expiry' => $this->parseDate($row['head_registration_expiry'] ?? $row['انتهاء_التسجيل_الرأس'] ?? $row['registration_expiry'] ?? $row['انتهاء_التسجيل'] ?? null),
            'registration_state' => $row['head_registration_state'] ?? $row['ولاية_التسجيل_الرأس'] ?? $row['registration_state'] ?? $row['ولاية_التسجيل'] ?? null,
            'insurance_provider' => $row['head_insurance_provider'] ?? $row['شركة_التأمين_الرأس'] ?? $row['insurance_provider'] ?? $row['شركة_التأمين'] ?? null,
            'insurance_policy_number' => $row['head_insurance_policy'] ?? $row['رقم_بوليصة_التأمين_الرأس'] ?? $row['insurance_policy_number'] ?? $row['رقم_بوليصة_التأمين'] ?? null,
            'insurance_expiry' => $this->parseDate($row['head_insurance_expiry'] ?? $row['انتهاء_التأمين_الرأس'] ?? $row['insurance_expiry'] ?? $row['انتهاء_التأمين'] ?? null),
            'mileage' => $this->parseInteger($row['head_mileage'] ?? $row['المسافة_المقطوعة_الرأس'] ?? $row['mileage'] ?? $row['المسافة_المقطوعة'] ?? null),
            'condition_rating' => $this->parseDecimal($row['head_condition_rating'] ?? $row['تقييم_الحالة_الرأس'] ?? $row['condition_rating'] ?? $row['تقييم_الحالة'] ?? null),
            'is_primary' => $this->parseBoolean($row['is_primary'] ?? $row['المركبة_الرئيسية'] ?? false),
        ]);
    }

    /**
     * Create trailer vehicle
     */
    private function createTrailerVehicle(array $row, int $driverId, int $headId): Vehicle
    {
        return Vehicle::create([
            'driver_id' => $driverId,
            'head_id' => $headId,
            'part_type' => PartType::Trailer->value,
            'make' => $row['trailer_make'] ?? $row['ماركة_المقطورة'] ?? $row['make'] ?? $row['العلامة_التجارية'] ?? null,
            'model' => $row['trailer_model'] ?? $row['موديل_المقطورة'] ?? $row['model'] ?? $row['الموديل'] ?? null,
            'year' => $this->parseInteger($row['trailer_year'] ?? $row['سنة_المقطورة'] ?? $row['year'] ?? $row['السنة'] ?? null),
            'color' => $row['color'] ?? $row['اللون'] ?? null,
            'license_plate' => $row['trailer_license_plate'] ?? $row['لوحة_المقطورة'] ?? $row['license_plate'] ?? $row['لوحة_المركبة'] ?? null,
            'vin' => $row['trailer_vin'] ?? $row['vin_المقطورة'] ?? $row['vin'] ?? null,
            'chassis_number' => $row['trailer_chassis_number'] ?? $row['رقم_الشاسيه_المقطورة'] ?? $row['chassis_number'] ?? $row['رقم_الشاسيه'] ?? null,
            'vehicle_type_id' => $this->parseInteger($row['vehicle_type_id'] ?? $row['نوع_المركبة'] ?? null),
            'number_of_axles' => $this->parseInteger($row['trailer_axles'] ?? $row['عدد_المحاور_المقطورة'] ?? $row['number_of_axles'] ?? $row['عدد_المحاور'] ?? null),
            'max_load' => $this->parseDecimal($row['trailer_max_load'] ?? $row['الحمولة_القصوى_المقطورة'] ?? $row['max_load'] ?? $row['الحمولة_القصوى'] ?? null),
            'length' => $this->parseDecimal($row['trailer_length'] ?? $row['الطول_المقطورة'] ?? $row['length'] ?? $row['الطول'] ?? null),
            'status' => $this->mapStatus($row['status'] ?? $row['الحالة'] ?? 'active'),
            'verification_status' => $this->mapVerificationStatus($row['verification_status'] ?? $row['حالة_التحقق'] ?? 'pending'),
            'registration_number' => $row['trailer_registration_number'] ?? $row['رقم_التسجيل_المقطورة'] ?? $row['registration_number'] ?? $row['رقم_التسجيل'] ?? null,
            'registration_expiry' => $this->parseDate($row['trailer_registration_expiry'] ?? $row['انتهاء_التسجيل_المقطورة'] ?? $row['registration_expiry'] ?? $row['انتهاء_التسجيل'] ?? null),
            'registration_state' => $row['trailer_registration_state'] ?? $row['ولاية_التسجيل_المقطورة'] ?? $row['registration_state'] ?? $row['ولاية_التسجيل'] ?? null,
            'insurance_provider' => $row['trailer_insurance_provider'] ?? $row['شركة_التأمين_المقطورة'] ?? $row['insurance_provider'] ?? $row['شركة_التأمين'] ?? null,
            'insurance_policy_number' => $row['trailer_insurance_policy'] ?? $row['رقم_بوليصة_التأمين_المقطورة'] ?? $row['insurance_policy_number'] ?? $row['رقم_بوليصة_التأمين'] ?? null,
            'insurance_expiry' => $this->parseDate($row['trailer_insurance_expiry'] ?? $row['انتهاء_التأمين_المقطورة'] ?? $row['insurance_expiry'] ?? $row['انتهاء_التأمين'] ?? null),
            'condition_rating' => $this->parseDecimal($row['trailer_condition_rating'] ?? $row['تقييم_الحالة_المقطورة'] ?? $row['condition_rating'] ?? $row['تقييم_الحالة'] ?? null),
        ]);
    }

    /**
     * Map status values
     */
    private function mapStatus(?string $status): string
    {
        if (!$status) {
            return Status::Active->value;
        }

        $status = strtolower(trim($status));

        if (in_array($status, ['active', 'نشط', 'نشط'])) {
            return Status::Active->value;
        }

        if (in_array($status, ['inactive', 'غير_نشط', 'غير نشط'])) {
            return Status::Inactive->value;
        }

        if (in_array($status, ['maintenance', 'صيانة', 'صيانة'])) {
            return Status::Maintenance->value;
        }

        if (in_array($status, ['suspended', 'معلق', 'معلق'])) {
            return Status::Suspended->value;
        }

        return Status::Active->value;
    }

    /**
     * Map verification status values
     */
    private function mapVerificationStatus(?string $status): string
    {
        if (!$status) {
            return VerificationStatus::Pending->value;
        }

        $status = strtolower(trim($status));

        if (in_array($status, ['pending', 'قيد_الانتظار', 'قيد الانتظار'])) {
            return VerificationStatus::Pending->value;
        }

        if (in_array($status, ['verified', 'مؤكد', 'متحقق'])) {
            return VerificationStatus::Verified->value;
        }

        if (in_array($status, ['rejected', 'مرفوض', 'مرفوض'])) {
            return VerificationStatus::Rejected->value;
        }

        return VerificationStatus::Pending->value;
    }

    /**
     * Parse integer from string
     */
    private function parseInteger(?string $value): ?int
    {
        if (!$value || trim($value) === '') {
            return null;
        }

        return (int) $value;
    }

    /**
     * Parse decimal from string
     */
    private function parseDecimal(?string $value): ?float
    {
        if (!$value || trim($value) === '') {
            return null;
        }

        return (float) $value;
    }

    /**
     * Parse boolean from string
     */
    private function parseBoolean($value): bool
    {
        if (is_bool($value)) {
            return $value;
        }

        if (is_string($value)) {
            $value = strtolower(trim($value));
            return in_array($value, ['true', '1', 'yes', 'نعم', 'صحيح']);
        }

        return (bool) $value;
    }

    /**
     * Parse date from various formats
     */
    private function parseDate(?string $date): ?string
    {
        if (!$date || trim($date) === '') {
            return null;
        }

        try {
            $parsed = \Carbon\Carbon::parse($date);
            return $parsed->format('Y-m-d');
        } catch (\Exception $e) {
            return null;
        }
    }
    /**
     * Prepare the data for validation.
     * Convert numeric phone values to strings before validation.
     */
    public function prepareForValidation($data, $index)
    {
        // Convert numeric phone values to strings
        $phoneFields = ['phone', 'الهاتف', 'driver_phone', 'هاتف_السائق'];
        
        foreach ($phoneFields as $field) {
            if (isset($data[$field]) && is_numeric($data[$field])) {
                $data[$field] = (string) $data[$field];
            }
        }
        
        return $data;
    }

    /**
     * Validation rules
     */
    public function rules(): array
    {
        return [
            'phone' => 'nullable|string|max:20',
            'الهاتف' => 'nullable|string|max:20',
            'driver_phone' => 'nullable|string|max:20',
            'هاتف_السائق' => 'nullable|string|max:20',
        ];
    }

    /**
     * Normalize row keys to handle variations in column names
     */
    private function normalizeRowKeys(array $row): array
    {
        $normalized = [];
        foreach ($row as $key => $value) {
            // Normalize: lowercase, replace spaces/hyphens with underscores, trim
            $normalizedKey = strtolower(str_replace([' ', '-'], '_', trim($key)));
            $normalized[$normalizedKey] = $value;
        }
        return $normalized;
    }

    /**
     * Get the number of rows imported
     */
    public function getRowCount(): int
    {
        return $this->rowCount;
    }
}
