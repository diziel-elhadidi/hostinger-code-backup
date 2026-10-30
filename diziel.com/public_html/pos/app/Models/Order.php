<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Order extends Model
{
    use HasFactory, HasUlids, SoftDeletes;

    protected $fillable = [
        'vendor_id',
        'branch_id',
        'warehouse_id',
        'shift_id',
        'user_id',
        'customer_id',
        'reference',
        'tracking_token',
        'channel',
        'status',
        'fulfillment_status',
        'order_public_status',
        'subtotal',
        'discount',
        'tax',
        'total',
        'note',
        'customer_name',
        'customer_phone',
        'customer_email',
        'shipping_address',
        'paid_at',
        'estimated_ready_at',
    ];

    protected function casts(): array
    {
        return [
            'subtotal'           => 'decimal:2',
            'discount'           => 'decimal:2',
            'tax'                => 'decimal:2',
            'total'              => 'decimal:2',
            'paid_at'            => 'datetime',
            'estimated_ready_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Order $order): void {
            if (empty($order->tracking_token)) {
                $order->tracking_token = self::generateTrackingToken();
            }
        });
    }

    /** Generates a human-friendly, cryptographically secure tracking token: TRK-XXXXXXXXXX */
    public static function generateTrackingToken(): string
    {
        // 32-char unambiguous uppercase alphabet (no 0/O/1/I/L)
        $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $bytes = random_bytes(10);
        $token = '';
        for ($i = 0; $i < 10; $i++) {
            // Each byte maps uniformly to 32 chars (256 / 32 = 8, no bias)
            $token .= $chars[ord($bytes[$i]) & 0x1F];
        }
        return 'TRK-' . $token;
    }

    // ── Relationships ──────────────────────────────────────────────────────────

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

    public function shift(): BelongsTo
    {
        return $this->belongsTo(Shift::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function refunds(): HasMany
    {
        return $this->hasMany(Refund::class);
    }

    public function trackingEvents(): HasMany
    {
        return $this->hasMany(OrderTrackingEvent::class)->orderBy('created_at');
    }
}
