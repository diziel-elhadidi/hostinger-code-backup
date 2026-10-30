<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InventoryBalance extends Model
{
    use HasFactory, HasUlids;

    protected $fillable = [
        'vendor_id',
        'branch_id',
        'warehouse_id',
        'product_id',
        'on_hand_qty',
        'reserved_qty',
        'average_cost',
        'last_movement_at',
    ];

    protected function casts(): array
    {
        return [
            'on_hand_qty'      => 'decimal:4',
            'reserved_qty'     => 'decimal:4',
            'average_cost'     => 'decimal:4',
            'last_movement_at' => 'datetime',
        ];
    }

    /** Computed: quantity available for sale/transfer */
    public function getAvailableQtyAttribute(): float
    {
        return (float) $this->on_hand_qty - (float) $this->reserved_qty;
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
