<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GoodsReceiptItem extends Model
{
    use HasFactory, HasUlids;

    protected $fillable = [
        'goods_receipt_id',
        'product_id',
        'qty',
        'unit_cost',
        'total',
    ];

    protected function casts(): array
    {
        return [
            'qty'       => 'decimal:2',
            'unit_cost' => 'decimal:2',
            'total'     => 'decimal:2',
        ];
    }

    public function goodsReceipt(): BelongsTo
    {
        return $this->belongsTo(GoodsReceipt::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
