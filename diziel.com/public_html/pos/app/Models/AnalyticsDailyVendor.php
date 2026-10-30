<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AnalyticsDailyVendor extends Model
{
    protected $table = 'analytics_daily_vendor';

    protected $fillable = [
        'stat_date',
        'vendor_id',
        'orders_count',
        'revenue',
    ];

    protected function casts(): array
    {
        return [
            'stat_date' => 'date',
            'revenue'   => 'decimal:2',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }
}
