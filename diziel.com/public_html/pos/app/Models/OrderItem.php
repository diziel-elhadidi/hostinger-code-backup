<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class OrderItem extends Model
{
    use HasFactory, HasUlids;

    protected $fillable = [
        'order_id',
        'product_id',
        'product_name',
        'unit_price',
        'unit_cost',
        'quantity',
        'discount',
        'total',
        'cost_of_goods_sold',
        'selected_options',
        'variant_id',
    ];

    protected function casts(): array
    {
        return [
            'unit_price'         => 'decimal:2',
            'unit_cost'          => 'decimal:4',
            'quantity'           => 'decimal:2',
            'discount'           => 'decimal:2',
            'total'              => 'decimal:2',
            'cost_of_goods_sold' => 'decimal:4',
            'selected_options'   => 'array',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function refundItems(): HasMany
    {
        return $this->hasMany(RefundItem::class);
    }
}
