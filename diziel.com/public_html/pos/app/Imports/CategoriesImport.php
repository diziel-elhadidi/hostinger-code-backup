<?php

namespace App\Imports;

use App\Models\Category;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Maatwebsite\Excel\Concerns\OnEachRow;
use Maatwebsite\Excel\Concerns\WithChunkReading;
use Maatwebsite\Excel\Concerns\WithHeadingRow;
use Maatwebsite\Excel\Row;

class CategoriesImport implements OnEachRow, WithHeadingRow, WithChunkReading
{
    public int $created = 0;
    public int $updated = 0;
    public int $skipped = 0;
    public int $failed = 0;

    /** @var array<int, string> */
    public array $errors = [];

    public function __construct(
        private readonly string $vendorId,
        private readonly string $duplicateMode = 'skip',
    ) {
    }

    public function onRow(Row $row): void
    {
        $rowIndex = $row->getIndex();
        $data = $this->normalizeRow((array) $row->toArray());

        $validator = Validator::make($data, [
            'name' => ['required', 'string', 'max:255'],
            'parent_name' => ['nullable', 'string', 'max:255'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
            'is_active' => ['nullable', Rule::in(['0', '1', 0, 1, true, false, 'true', 'false'])],
        ]);

        if ($validator->fails()) {
            $this->failed++;
            $this->errors[] = "Row {$rowIndex}: " . $validator->errors()->first();
            return;
        }

        $payload = $validator->validated();
        $name = trim((string) $payload['name']);
        $parentName = trim((string) ($payload['parent_name'] ?? ''));

        if ($parentName !== '' && mb_strtolower($parentName) === mb_strtolower($name)) {
            $this->failed++;
            $this->errors[] = "Row {$rowIndex}: parent_name cannot equal name.";
            return;
        }

        $parentId = null;
        if ($parentName !== '') {
            $parent = Category::query()
                ->where('vendor_id', $this->vendorId)
                ->whereRaw('LOWER(name) = ?', [mb_strtolower($parentName)])
                ->first();

            if (! $parent) {
                $this->failed++;
                $this->errors[] = "Row {$rowIndex}: Parent category '{$parentName}' not found.";
                return;
            }

            $parentId = $parent->id;
        }

        $categoryData = [
            'vendor_id' => $this->vendorId,
            'name' => $name,
            'parent_id' => $parentId,
            'sort_order' => ($payload['sort_order'] ?? '') !== '' ? (int) $payload['sort_order'] : 0,
            'is_active' => $this->toBool($payload['is_active'] ?? true),
        ];

        $existing = Category::query()
            ->where('vendor_id', $this->vendorId)
            ->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])
            ->first();

        if ($existing) {
            if ($this->duplicateMode === 'update') {
                $existing->update($categoryData);
                $this->updated++;
            } else {
                $this->skipped++;
            }
            return;
        }

        Category::create($categoryData);
        $this->created++;
    }

    public function chunkSize(): int
    {
        return 500;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function normalizeRow(array $row): array
    {
        return [
            'name' => trim((string) ($row['name'] ?? '')),
            'parent_name' => trim((string) ($row['parent_name'] ?? '')),
            'sort_order' => $row['sort_order'] ?? null,
            'is_active' => $row['is_active'] ?? null,
        ];
    }

    private function toBool(mixed $value): bool
    {
        if (is_bool($value)) {
            return $value;
        }

        $string = mb_strtolower(trim((string) $value));
        return ! in_array($string, ['0', 'false', 'no', 'off', ''], true);
    }
}

