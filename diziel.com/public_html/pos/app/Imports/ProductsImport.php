<?php

namespace App\Imports;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Maatwebsite\Excel\Concerns\OnEachRow;
use Maatwebsite\Excel\Concerns\WithChunkReading;
use Maatwebsite\Excel\Concerns\WithHeadingRow;
use Maatwebsite\Excel\Row;

class ProductsImport implements OnEachRow, WithHeadingRow, WithChunkReading
{
    public int $created = 0;
    public int $updated = 0;
    public int $skipped = 0;
    public int $failed = 0;

    /** @var array<int, string> */
    public array $errors = [];

    /** @var array<string, string> */
    private array $categoryMap = [];

    public function __construct(
        private readonly string $vendorId,
        private readonly string $duplicateMode = 'skip',
    ) {
        $this->categoryMap = Category::query()
            ->where('vendor_id', $this->vendorId)
            ->pluck('id', 'name')
            ->mapWithKeys(fn ($id, $name) => [mb_strtolower(trim((string) $name)) => (string) $id])
            ->all();
    }

    public function onRow(Row $row): void
    {
        $rowIndex = $row->getIndex();
        $data = $this->normalizeRow((array) $row->toArray());

        $validator = Validator::make($data, [
            'name' => ['required', 'string', 'max:255'],
            'sku' => ['nullable', 'string', 'max:100'],
            'category_name' => ['nullable', 'string', 'max:255'],
            'price' => ['required', 'numeric', 'gt:0'],
            'cost' => ['nullable', 'numeric', 'min:0'],
            'unit' => ['nullable', 'string', 'max:50'],
            'barcode' => ['nullable', 'string', 'max:100'],
            'track_stock' => ['nullable', Rule::in(['0', '1', 0, 1, true, false, 'true', 'false'])],
            'is_active' => ['nullable', Rule::in(['0', '1', 0, 1, true, false, 'true', 'false'])],
            'low_stock_threshold' => ['nullable', 'integer', 'min:0'],
        ]);

        if ($validator->fails()) {
            $this->failed++;
            $this->errors[] = "Row {$rowIndex}: " . $validator->errors()->first();
            return;
        }

        $payload = $validator->validated();
        $sku = trim((string) ($payload['sku'] ?? ''));
        $categoryName = trim((string) ($payload['category_name'] ?? ''));
        $categoryId = null;

        if ($categoryName !== '') {
            $key = mb_strtolower($categoryName);
            $categoryId = $this->categoryMap[$key] ?? null;
            if ($categoryId === null) {
                $this->failed++;
                $this->errors[] = "Row {$rowIndex}: Category '{$categoryName}' not found.";
                return;
            }
        }

        $productData = [
            'vendor_id' => $this->vendorId,
            'category_id' => $categoryId,
            'name' => $payload['name'],
            'sku' => $sku !== '' ? $sku : null,
            'price' => (float) $payload['price'],
            'cost' => ($payload['cost'] ?? '') !== '' ? (float) $payload['cost'] : null,
            'unit' => trim((string) ($payload['unit'] ?? '')) !== '' ? trim((string) $payload['unit']) : 'piece',
            'barcode' => trim((string) ($payload['barcode'] ?? '')) !== '' ? trim((string) $payload['barcode']) : null,
            'track_stock' => $this->toBool($payload['track_stock'] ?? true),
            'is_active' => $this->toBool($payload['is_active'] ?? true),
            'low_stock_threshold' => ($payload['low_stock_threshold'] ?? '') !== '' ? (int) $payload['low_stock_threshold'] : null,
        ];

        if ($sku === '') {
            Product::create($productData);
            $this->created++;
            return;
        }

        $existing = Product::query()
            ->where('vendor_id', $this->vendorId)
            ->where('sku', $sku)
            ->first();

        if ($existing) {
            if ($this->duplicateMode === 'update') {
                $existing->update($productData);
                $this->updated++;
            } else {
                $this->skipped++;
            }
            return;
        }

        Product::create($productData);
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
            'sku' => trim((string) ($row['sku'] ?? '')),
            'category_name' => trim((string) ($row['category_name'] ?? '')),
            'price' => $row['price'] ?? null,
            'cost' => $row['cost'] ?? null,
            'unit' => trim((string) ($row['unit'] ?? '')),
            'barcode' => trim((string) ($row['barcode'] ?? '')),
            'track_stock' => $row['track_stock'] ?? null,
            'is_active' => $row['is_active'] ?? null,
            'low_stock_threshold' => $row['low_stock_threshold'] ?? null,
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

