<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StockAdjustmentItem extends Model
{
    use HasFactory, HasUlids;

    protected $fillable = [
        'stock_adjustment_id',
        'product_id',
        'qty',
        'quantity_before',
        'quantity_after',
        'note',
    ];

    protected function casts(): array
    {
        return [
            'qty'             => 'decimal:2',
            'quantity_before' => 'decimal:2',
            'quantity_after'  => 'decimal:2',
        ];
    }

    public function stockAdjustment(): BelongsTo
    {
        return $this->belongsTo(StockAdjustment::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
