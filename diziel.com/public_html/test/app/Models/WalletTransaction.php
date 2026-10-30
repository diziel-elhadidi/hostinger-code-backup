<?php

namespace App\Models;

use App\Enums\Wallet\TransactionStatus;
use App\Enums\Wallet\TransactionType;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class WalletTransaction extends Model
{
    /** @use HasFactory<\Database\Factories\WalletTransactionFactory> */
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'wallet_id',
        'transaction_id',
        'type',
        'amount',
        'balance_before',
        'balance_after',
        'description',
        'reference_type',
        'reference_id',
        'status',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'type' => TransactionType::class,
            'amount' => 'decimal:2',
            'balance_before' => 'decimal:2',
            'balance_after' => 'decimal:2',
            'status' => TransactionStatus::class,
        ];
    }

    /**
     * Get the wallet this transaction belongs to.
     */
    public function wallet(): BelongsTo
    {
        return $this->belongsTo(DriverWallet::class, 'wallet_id');
    }

    /**
     * Get the transaction associated with this wallet transaction.
     */
    public function transaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class);
    }

    /**
     * Get the reference model (polymorphic).
     */
    public function reference(): MorphTo
    {
        return $this->morphTo('reference');
    }

    /**
     * Check if the transaction is a credit.
     */
    public function isCredit(): bool
    {
        return $this->type === TransactionType::Credit;
    }

    /**
     * Check if the transaction is a debit.
     */
    public function isDebit(): bool
    {
        return $this->type === TransactionType::Debit;
    }

    /**
     * Check if the transaction is completed.
     */
    public function isCompleted(): bool
    {
        return $this->status === TransactionStatus::Completed;
    }

    /**
     * Scope a query to only include credit transactions.
     */
    public function scopeCredits($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('type', TransactionType::Credit->value);
    }

    /**
     * Scope a query to only include debit transactions.
     */
    public function scopeDebits($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('type', TransactionType::Debit->value);
    }

    /**
     * Scope a query to only include completed transactions.
     */
    public function scopeCompleted($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', TransactionStatus::Completed->value);
    }
}
