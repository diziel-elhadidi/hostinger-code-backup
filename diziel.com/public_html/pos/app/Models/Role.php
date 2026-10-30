<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Role extends Model
{
    use HasFactory, HasUlids, SoftDeletes;

    protected $fillable = [
        'vendor_id',
        'name',
        'description',
        'is_system',
        'is_protected',
    ];

    protected function casts(): array
    {
        return [
            'is_system'    => 'boolean',
            'is_protected' => 'boolean',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class);
    }

    public function permissions(): BelongsToMany
    {
        return $this->belongsToMany(Permission::class);
    }

    /**
     * Owner is the workspace super-role: can never be edited or deleted from the UI,
     * and always implicitly carries every vendor permission.
     */
    public function isOwner(): bool
    {
        return $this->name === 'Owner';
    }

    /**
     * Convenience scope used everywhere we need vendor-scoped lookups.
     */
    public function scopeForVendor($query, ?string $vendorId)
    {
        return $query->where('vendor_id', $vendorId);
    }
}
