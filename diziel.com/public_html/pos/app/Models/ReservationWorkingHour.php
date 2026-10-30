<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ReservationWorkingHour extends Model
{
    use HasUlids;

    public $timestamps = false;

    protected $fillable = [
        'vendor_id',
        'day_of_week',
        'is_open',
        'opening_time',
        'closing_time',
        'max_guests_per_slot',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'day_of_week'       => 'integer',
            'is_open'           => 'boolean',
            'max_guests_per_slot' => 'integer',
            'created_at'        => 'datetime',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    /** Human-readable day name. */
    public function getDayNameAttribute(): string
    {
        return ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][$this->day_of_week] ?? '';
    }
}
