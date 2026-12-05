<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DriverWallet extends Model
{
    /** @use HasFactory<\Database\Factories\DriverWalletFactory> */
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'driver_id',
        'balance',
        'pending_balance',
        'total_earnings',
        'total_withdrawn',
        'currency',
        'is_active',
        'last_transaction_at',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'balance' => 'decimal:2',
            'pending_balance' => 'decimal:2',
            'total_earnings' => 'decimal:2',
            'total_withdrawn' => 'decimal:2',
            'is_active' => 'boolean',
            'last_transaction_at' => 'datetime',
        ];
    }

    /**
     * Get the driver that owns this wallet.
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    /**
     * Get all wallet transactions.
     */
    public function transactions(): HasMany
    {
        return $this->hasMany(WalletTransaction::class, 'wallet_id');
    }

    /**
     * Get available balance (balance - pending_balance).
     * For cash payments, this can be negative.
     */
    public function getAvailableBalanceAttribute(): float
    {
        // Allow negative balance for cash payments
        return $this->balance - $this->pending_balance;
    }

    /**
     * Check if wallet has sufficient balance.
     */
    public function hasSufficientBalance(float $amount): bool
    {
        return $this->available_balance >= $amount;
    }

    /**
     * Get outstanding debt amount (negative balance).
     */
    public function getOutstandingDebt(): float
    {
        return $this->balance < 0 ? abs($this->balance) : 0;
    }

    /**
     * Check if driver has outstanding debt.
     */
    public function hasOutstandingDebt(): bool
    {
        return $this->balance < 0;
    }

    /**
     * Check if driver can accept new trips based on debt limit.
     */
    public function canAcceptTrips(): bool
    {
        $settingsService = app(\App\Services\Settings\SettingsService::class);
        $maxDebtLimit = $settingsService->getMaxDriverDebtLimit();

        // If limit is 0, no restriction (unlimited debt allowed)
        if ($maxDebtLimit == 0) {
            return true;
        }

        // Check if driver debt exceeds the limit
        $outstandingDebt = $this->getOutstandingDebt();

        return $outstandingDebt < $maxDebtLimit;
    }

    /**
     * Scope a query to only include active wallets.
     */
    public function scopeActive($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('is_active', true);
    }
}
