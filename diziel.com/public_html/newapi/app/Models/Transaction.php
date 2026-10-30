<?php

namespace App\Models;

use App\Enums\Payment\Method as PaymentMethod;
use App\Enums\Transaction\Status;
use App\Enums\Transaction\Type;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class Transaction extends Model
{
    /** @use HasFactory<\Database\Factories\TransactionFactory> */
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'transaction_number',
        'trip_id',
        'user_id',
        'driver_id',
        'type',
        'status',
        'amount',
        'currency',
        'platform_fee',
        'platform_fee_amount',
        'driver_earnings',
        'coupon_id',
        'discount_amount',
        'final_amount',
        'payment_method',
        'payment_gateway',
        'payment_gateway_transaction_id',
        'payment_gateway_response',
        'description',
        'metadata',
        'processed_at',
        'failed_at',
        'failure_reason',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'type' => Type::class,
            'status' => Status::class,
            'amount' => 'decimal:2',
            'platform_fee' => 'decimal:2',
            'platform_fee_amount' => 'decimal:2',
            'driver_earnings' => 'decimal:2',
            'discount_amount' => 'decimal:2',
            'final_amount' => 'decimal:2',
            'payment_method' => PaymentMethod::class,
            'payment_gateway_response' => 'array',
            'metadata' => 'array',
            'processed_at' => 'datetime',
            'failed_at' => 'datetime',
        ];
    }

    /**
     * Boot the model.
     */
    protected static function booted(): void
    {
        static::creating(function ($transaction) {
            if (empty($transaction->transaction_number)) {
                $transaction->transaction_number = static::generateTransactionNumber();
            }
        });
    }

    /**
     * Generate a unique transaction number.
     */
    public static function generateTransactionNumber(): string
    {
        do {
            $number = 'TXN-'.date('Ymd').'-'.strtoupper(Str::random(8));
        } while (static::where('transaction_number', $number)->exists());

        return $number;
    }

    /**
     * Get the trip associated with this transaction.
     */
    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }

    /**
     * Get the user who made this transaction.
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Get the driver associated with this transaction.
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    /**
     * Get the coupon used in this transaction.
     */
    public function coupon(): BelongsTo
    {
        return $this->belongsTo(Coupon::class);
    }

    /**
     * Check if the transaction is pending.
     */
    public function isPending(): bool
    {
        return $this->status === Status::Pending;
    }

    /**
     * Check if the transaction is processing.
     */
    public function isProcessing(): bool
    {
        return $this->status === Status::Processing;
    }

    /**
     * Check if the transaction is completed.
     */
    public function isCompleted(): bool
    {
        return $this->status === Status::Completed;
    }

    /**
     * Check if the transaction failed.
     */
    public function isFailed(): bool
    {
        return $this->status === Status::Failed;
    }

    /**
     * Scope a query to only include payment transactions.
     */
    public function scopePayments($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('type', Type::Payment->value);
    }

    /**
     * Scope a query to only include completed transactions.
     */
    public function scopeCompleted($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Completed->value);
    }

    /**
     * Scope a query to filter by user.
     */
    public function scopeForUser($query, int $userId): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('user_id', $userId);
    }

    /**
     * Scope a query to filter by driver.
     */
    public function scopeForDriver($query, int $driverId): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('driver_id', $driverId);
    }
}
