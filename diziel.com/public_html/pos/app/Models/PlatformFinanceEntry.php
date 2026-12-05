<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PlatformFinanceEntry extends Model
{
    use HasUlids;

    protected $fillable = [
        'type',
        'category_id',
        'amount',
        'currency',
        'title',
        'description',
        'entry_date',
        'status',
        'vendor_id',
        'billing_payment_id',
        'reference',
        'payment_method',
        'recurring',
        'notes',
        'metadata',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'amount'     => 'decimal:2',
            'entry_date' => 'date',
            'metadata'   => 'array',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(PlatformFinanceCategory::class, 'category_id');
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function billingPayment(): BelongsTo
    {
        return $this->belongsTo(BillingPayment::class, 'billing_payment_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function isCounted(): bool
    {
        return in_array($this->status, ['confirmed', 'pending'], true);
    }

    public function signedAmount(): float
    {
        $amount = (float) $this->amount;

        return $this->type === 'expense' ? -abs($amount) : abs($amount);
    }
}
