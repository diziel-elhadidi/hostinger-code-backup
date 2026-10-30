<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductVariant extends Model
{
    use HasUlids;

    protected $fillable = [
        'vendor_id',
        'product_id',
        'sku',
        'option_signature',
        'price_override',
        'is_active',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'option_signature' => 'array',
            'price_override'   => 'decimal:2',
            'is_active'        => 'boolean',
            'sort_order'       => 'integer',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }
}
