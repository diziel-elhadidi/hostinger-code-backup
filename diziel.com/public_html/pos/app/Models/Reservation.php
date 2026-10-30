<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Reservation extends Model
{
    use HasUlids;

    protected $fillable = [
        'vendor_id',
        'reference',
        'customer_name',
        'customer_phone',
        'customer_email',
        'guests_count',
        'reservation_date',
        'reservation_time',
        'special_request',
        'status',
        'source',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'reservation_date' => 'date',
            'guests_count'     => 'integer',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function statusLogs(): HasMany
    {
        return $this->hasMany(ReservationStatusLog::class)->orderBy('created_at');
    }

    // Future: tableAssignment(): BelongsTo — when table management is added
    // Future: deposit(): HasOne       — when reservation deposits are added
    // Future: reminders(): HasMany    — when SMS/WhatsApp reminders are added

    public static function generateReference(): string
    {
        do {
            $ref = 'RES-' . strtoupper(substr(md5(uniqid((string) mt_rand(), true)), 0, 8));
        } while (static::where('reference', $ref)->exists());

        return $ref;
    }
}
