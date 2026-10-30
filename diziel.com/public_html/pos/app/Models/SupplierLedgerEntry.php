<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SupplierLedgerEntry extends Model
{
    use HasUlids;

    protected $fillable = [
        'vendor_id',
        'supplier_id',
        'type',
        'reference_type',
        'reference_id',
        'description',
        'debit',
        'credit',
        'balance_after',
        'entry_date',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'debit'        => 'decimal:4',
            'credit'       => 'decimal:4',
            'balance_after'=> 'decimal:4',
            'entry_date'   => 'datetime',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
