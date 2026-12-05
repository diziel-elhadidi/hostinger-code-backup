<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserDevice extends Model
{
    use HasFactory, HasUlids;

    protected $fillable = [
        'user_id',
        'vendor_id',
        'device_name',
        'ip_address',
        'city',
        'country',
        'user_agent',
        'device_fingerprint',
        'device_token',
        'device_key',
        'last_login_at',
        'is_blocked',
        'is_expired',
    ];

    protected function casts(): array
    {
        return [
            'last_login_at' => 'datetime',
            'is_blocked' => 'boolean',
            'is_expired' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }
}
