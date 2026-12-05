<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ReservationException extends Model
{
    use HasUlids;

    public $timestamps = false;

    protected $fillable = [
        'vendor_id',
        'date',
        'type',
        'is_closed',
        'opening_time',
        'closing_time',
        'reason',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'date'       => 'date',
            'is_closed'  => 'boolean',
            'created_at' => 'datetime',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }
}
