<?php

namespace App\Imports;

use App\Models\Swimmer;
use Maatwebsite\Excel\Concerns\ToModel;
use Maatwebsite\Excel\Concerns\WithHeadingRow;
use Maatwebsite\Excel\Concerns\WithValidation;
use Maatwebsite\Excel\Concerns\SkipsOnFailure;
use Maatwebsite\Excel\Concerns\SkipsFailures;

class SwimmersImport implements ToModel, WithHeadingRow, WithValidation, SkipsOnFailure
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
        $this->rowCount++;
        
        return new Swimmer([
            'name' => $row['name'] ?? $row['الاسم'] ?? null,
            'email' => $row['email'] ?? $row['البريد_الإلكتروني'] ?? null,
            'phone' => $row['phone'] ?? $row['الهاتف'] ?? null,
            'age' => isset($row['age']) ? (int)$row['age'] : (isset($row['العمر']) ? (int)$row['العمر'] : null),
            'gender' => $this->mapGender($row['gender'] ?? $row['الجنس'] ?? null),
            'level' => $row['level'] ?? $row['المستوى'] ?? null,
            'notes' => $row['notes'] ?? $row['ملاحظات'] ?? null,
        ]);
    }

    /**
     * Map gender values
     */
    private function mapGender(?string $gender): ?string
    {
        if (!$gender) {
            return null;
        }

        $gender = strtolower(trim($gender));
        
        // English mappings
        if (in_array($gender, ['male', 'm', 'ذكر'])) {
            return 'male';
        }
        
        if (in_array($gender, ['female', 'f', 'أنثى'])) {
            return 'female';
        }

        return null;
    }

    /**
     * Validation rules
     */
    public function rules(): array
    {
        return [
            'name' => 'required|string|max:255',
            'email' => 'nullable|email|max:255',
            'phone' => 'nullable|string|max:255',
            'age' => 'nullable|integer|min:1|max:150',
            'gender' => 'nullable|in:male,female',
            'level' => 'nullable|string|max:255',
            'notes' => 'nullable|string',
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
