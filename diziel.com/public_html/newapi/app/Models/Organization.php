<?php

namespace App\Models;

use App\Enums\OrganizationType;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Organization extends Model
{
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'phone',
        'email',
        'password',
        'id_card_image',
        'utility_receipt',
        'commercial_register',
        'tax_card',
        'address',
        'governorate_id',
        'type',
        'status',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'type' => OrganizationType::class,
        ];
    }

    /**
     * Get the governorate for this organization.
     */
    public function governorate(): BelongsTo
    {
        return $this->belongsTo(Governorate::class);
    }

    /**
     * Get the tenant admin user for this organization.
     */
    public function tenantAdmin(): HasOne
    {
        return $this->hasOne(User::class, 'organization_id')
            ->where('type', \App\Enums\UserType::TenantAdmin);
    }

    /**
     * Get all users belonging to this organization.
     */
    public function users(): HasMany
    {
        return $this->hasMany(User::class, 'organization_id');
    }

    /**
     * Get all drivers belonging to this organization.
     */
    public function drivers(): HasMany
    {
        return $this->hasMany(Driver::class, 'organization_id');
    }

    /**
     * Get all trips for this organization.
     */
    public function trips(): HasMany
    {
        return $this->hasMany(Trip::class, 'organization_id');
    }

    /**
     * Scope a query to filter by organization type.
     */
    public function scopeOfType($query, OrganizationType $type): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('type', $type);
    }

    /**
     * Scope a query to only include active organizations.
     */
    public function scopeActive($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', 'active');
    }
}
