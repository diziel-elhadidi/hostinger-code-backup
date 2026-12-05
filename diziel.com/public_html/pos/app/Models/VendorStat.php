<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VendorStat extends Model
{
    protected $table = 'vendor_stats';

    protected $primaryKey = 'vendor_id';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'vendor_id',
        'total_orders',
        'total_revenue',
        'last_order_at',
        'last_store_open_at',
    ];

    protected function casts(): array
    {
        return [
            'total_revenue'       => 'decimal:2',
            'last_order_at'       => 'datetime',
            'last_store_open_at' => 'datetime',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class, 'vendor_id');
    }
}
