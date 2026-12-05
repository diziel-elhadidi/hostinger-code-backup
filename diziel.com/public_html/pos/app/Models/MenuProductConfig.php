<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MenuProductConfig extends Model
{
    use HasFactory, HasUlids;

    protected $fillable = [
        'vendor_id',
        'menu_id',
        'product_id',
        'menu_price',
        'is_visible',
        'display_order',
    ];

    protected function casts(): array
    {
        return [
            'menu_price'    => 'decimal:2',
            'is_visible'    => 'boolean',
            'display_order' => 'integer',
        ];
    }

    public function menu(): BelongsTo
    {
        return $this->belongsTo(VendorMenu::class, 'menu_id');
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
