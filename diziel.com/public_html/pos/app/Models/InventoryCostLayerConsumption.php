<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InventoryCostLayerConsumption extends Model
{
    use HasFactory, HasUlids;

    protected $fillable = [
        'vendor_id',
        'warehouse_id',
        'product_id',
        'layer_id',
        'order_id',
        'order_item_id',
        'stock_movement_id',
        'consumed_qty',
        'unit_cost',
        'total_cost',
    ];

    protected function casts(): array
    {
        return [
            'consumed_qty' => 'decimal:4',
            'unit_cost' => 'decimal:4',
            'total_cost' => 'decimal:4',
        ];
    }

    public function layer(): BelongsTo
    {
        return $this->belongsTo(InventoryCostLayer::class, 'layer_id');
    }

    public function stockMovement(): BelongsTo
    {
        return $this->belongsTo(StockMovement::class, 'stock_movement_id');
    }
}
