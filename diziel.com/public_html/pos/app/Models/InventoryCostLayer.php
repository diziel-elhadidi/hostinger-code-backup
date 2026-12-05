<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class InventoryCostLayer extends Model
{
    use HasFactory, HasUlids;

    protected $fillable = [
        'vendor_id',
        'branch_id',
        'warehouse_id',
        'product_id',
        'original_qty',
        'remaining_qty',
        'unit_cost',
        'reference_type',
        'reference_id',
    ];

    protected function casts(): array
    {
        return [
            'original_qty' => 'decimal:4',
            'remaining_qty' => 'decimal:4',
            'unit_cost' => 'decimal:4',
        ];
    }

    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function consumptions(): HasMany
    {
        return $this->hasMany(InventoryCostLayerConsumption::class, 'layer_id');
    }
}
