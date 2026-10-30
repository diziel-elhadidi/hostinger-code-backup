<?php

namespace App\Models;

use App\Enums\User\IdVerificationStatus;
use App\Enums\UserType;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Fortify\TwoFactorAuthenticatable;

/**
 * User model.
 *
 * Represents a user in the system. Users can be of three types:
 * - User: Regular application user
 * - Driver: Driver who can provide services
 * - SuperAdmin: System administrator with full access
 *
 * @property int $id
 * @property string $name
 * @property string $email
 * @property UserType $type
 * @property string|null $phone
 * @property string|null $photo_url
 * @property \Illuminate\Support\Carbon|null $date_of_birth
 * @property string|null $gender
 * @property string|null $address
 * @property string|null $city
 * @property string|null $state
 * @property string|null $postal_code
 * @property string|null $country
 * @property \Illuminate\Support\Carbon|null $email_verified_at
 * @property \Illuminate\Support\Carbon|null $created_at
 * @property \Illuminate\Support\Carbon|null $updated_at
 * @property int|null $organization_id
 * @property \Illuminate\Support\Carbon|null $deleted_at
 */
class User extends Authenticatable
{
    /** @use HasFactory<\Database\Factories\UserFactory> */
    use HasFactory, Notifiable, SoftDeletes, TwoFactorAuthenticatable;
    use \App\Traits\BelongsToOrganization;

    /**
     * Boot the model.
     */
    protected static function booted(): void
    {
        //
    }

    /**
     * Scope: one row per (phone, type) — same person can have e.g. type user and type driver with separate credentials.
     *
     * @param  Builder<User>  $query
     * @return Builder<User>
     */
    public function scopeForPhoneAndType(Builder $query, string $phone, UserType $type): Builder
    {
        return $query->where('phone', $phone)->where('type', $type);
    }

    /**
     * Phone strings to try against `users.phone` (exact match) for login lookup.
     *
     * @return list<string>
     */
    public static function authLoginPhoneCandidates(string $phone): array
    {
        $trimmed = trim($phone);
        $digits = preg_replace('/\D+/', '', $trimmed);

        $candidates = [];
        if ($trimmed !== '') {
            $candidates[] = $trimmed;
        }
        if ($digits !== '') {
            $candidates[] = $digits;
            $strippedLeadingZeros = ltrim($digits, '0');
            if ($strippedLeadingZeros !== '' && $strippedLeadingZeros !== $digits) {
                $candidates[] = $strippedLeadingZeros;
            }
        }

        // Egypt +20 ↔ local leading 0 (e.g. +2010… ↔ 010…)
        if (str_starts_with($digits, '20') && strlen($digits) >= 11) {
            $national = substr($digits, 2);
            $candidates[] = '0'.$national;
            $candidates[] = $national;
            $candidates[] = '+'.$digits;
            $candidates[] = '+20'.$national;
        }

        if (str_starts_with($digits, '0') && strlen($digits) >= 10) {
            $withoutLeadingZeros = ltrim($digits, '0');
            if ($withoutLeadingZeros !== '') {
                $candidates[] = '20'.$withoutLeadingZeros;
                $candidates[] = '+20'.$withoutLeadingZeros;
            }
        }

        $unique = [];
        foreach ($candidates as $c) {
            $c = trim((string) $c);
            if ($c !== '') {
                $unique[$c] = true;
            }
        }

        return array_keys($unique);
    }

    /**
     * Resolve user for POST /auth/login by phone (excludes drivers — they use /driver/login).
     * Prefers organization / dashboard accounts over app `user` when several rows share the same number.
     */
    public static function findForAuthLoginByPhone(string $phone): ?self
    {
        $candidates = self::authLoginPhoneCandidates($phone);
        if ($candidates === []) {
            return null;
        }

        $priority = [
            UserType::TenantAdmin,
            UserType::Admin,
            UserType::SuperAdmin,
            UserType::User,
        ];

        foreach ($priority as $type) {
            $user = self::query()
                ->whereIn('phone', $candidates)
                ->where('type', $type)
                ->first();
            if ($user !== null) {
                return $user;
            }
        }

        return null;
    }

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'password',
        'type',
        'phone',
        'organization_id',
        'otp_code',
        'otp_expires_at',
        'fcm_token',
        'photo_url',
        'date_of_birth',
        'gender',
        'address',
        'city',
        'state',
        'postal_code',
        'country',
        'rating',
        'national_id',
        'national_id_front_path',
        'national_id_back_path',
        'id_verification_status',
        'id_verified_at',
        'id_verified_by',
        'id_rejection_reason',
        'blocked_by',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'otp_code',
        'otp_expires_at',
        'two_factor_secret',
        'two_factor_recovery_codes',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'otp_expires_at' => 'datetime',
            'two_factor_confirmed_at' => 'datetime',
            'date_of_birth' => 'date',
            'type' => UserType::class,
            'rating' => 'decimal:2',
            'id_verification_status' => IdVerificationStatus::class,
            'id_verified_at' => 'datetime',
        ];
    }

    /**
     * Get the organization this user belongs to.
     */
    public function organization(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    /**
     * Admin user who verified or rejected national ID.
     */
    public function idVerifier(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(User::class, 'id_verified_by');
    }

    /**
     * Get the driver profile associated with the user.
     */
    public function driver(): HasOne
    {
        return $this->hasOne(Driver::class);
    }

    /**
     * Get the user who blocked this user.
     */
    public function blocker(): \Illuminate\Database\Eloquent\Relations\BelongsTo
    {
        return $this->belongsTo(User::class, 'blocked_by');
    }

    /**
     * Check if this user was blocked by a platform-level SuperAdmin (organization_id = null).
     */
    public function wasBlockedBySuperAdmin(): bool
    {
        if ($this->blocked_by === null) {
            return false;
        }

        $blocker = User::withTrashed()->find($this->blocked_by);

        return $blocker !== null && $blocker->isSuperAdmin();
    }

    /**
     * Get the trips created by the user.
     */
    public function trips(): HasMany
    {
        return $this->hasMany(Trip::class);
    }

    /**
     * Get all transactions for this user.
     */
    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    /**
     * Get all coupon usages for this user.
     */
    public function couponUsages(): HasMany
    {
        return $this->hasMany(UserCouponUsage::class);
    }

    /**
     * Get all ratings for this user (as the rated entity).
     */
    public function ratings(): HasMany
    {
        return $this->hasMany(TripRating::class, 'rated_user_id');
    }

    /**
     * Get all notification recipients for this user.
     */
    public function notificationRecipients(): HasMany
    {
        return $this->hasMany(NotificationRecipient::class);
    }

    /**
     * Get all store orders placed by this user.
     */
    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    /**
     * Shopping cart for the store (one row per user).
     */
    public function storeCart(): HasOne
    {
        return $this->hasOne(Cart::class);
    }

    /**
     * Get the roles assigned to this user.
     */
    public function roles(): \Illuminate\Database\Eloquent\Relations\BelongsToMany
    {
        return $this->belongsToMany(Role::class, 'user_role');
    }

    /**
     * Check if the user has a specific role.
     */
    public function hasRole(string $roleSlug): bool
    {
        if ($this->isSuperAdmin()) {
            return true;
        }

        $roles = $this->roles();

        if ($this->isOrganizationStaff()) {
            $roles = $roles->where('roles.organization_id', $this->organization_id);
        }

        return $roles->where('slug', $roleSlug)->exists();
    }

    /**
     * Check if the user has a specific permission.
     */
    public function hasPermission(string $permissionSlug): bool
    {
        if ($this->isSuperAdmin()) {
            return true;
        }

        $roles = $this->roles();

        if ($this->isOrganizationStaff()) {
            $roles = $roles->where('roles.organization_id', $this->organization_id);
        }

        return $roles
            ->whereHas('permissions', function ($query) use ($permissionSlug) {
                $query->where('slug', $permissionSlug);
            })
            ->exists();
    }

    /**
     * Check if the user has any of the given permissions.
     */
    public function hasAnyPermission(array $permissionSlugs): bool
    {
        if ($this->isSuperAdmin()) {
            return true;
        }

        foreach ($permissionSlugs as $permissionSlug) {
            if ($this->hasPermission($permissionSlug)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Check if the user has all of the given permissions.
     */
    public function hasAllPermissions(array $permissionSlugs): bool
    {
        if ($this->isSuperAdmin()) {
            return true;
        }

        foreach ($permissionSlugs as $permissionSlug) {
            if (! $this->hasPermission($permissionSlug)) {
                return false;
            }
        }

        return true;
    }

    /**
     * Assign a role to this user.
     */
    public function assignRole(Role|string $role): void
    {
        if (is_string($role)) {
            $role = $this->resolveRoleBySlug($role);
        }

        if (! $this->hasRole($role->slug)) {
            $this->roles()->attach($role->id);
        }
    }

    /**
     * Remove a role from this user.
     */
    public function removeRole(Role|string $role): void
    {
        if (is_string($role)) {
            $role = $this->resolveRoleBySlug($role);
        }

        $this->roles()->detach($role->id);
    }

    /**
     * Resolve a role by slug within this user's organization (or platform template when organization_id is null).
     */
    private function resolveRoleBySlug(string $slug): Role
    {
        $query = Role::where('slug', $slug);
        if ($this->organization_id) {
            $query->where('organization_id', $this->organization_id);
        } else {
            $query->whereNull('organization_id');
        }

        return $query->firstOrFail();
    }

    /**
     * Sync roles for this user.
     */
    public function syncRoles(array $roleIds): void
    {
        $this->roles()->sync($roleIds);
    }

    /**
     * Get all permissions for this user (through roles).
     */
    public function getPermissions(): \Illuminate\Database\Eloquent\Collection
    {
        if ($this->isSuperAdmin()) {
            return Permission::whereNull('organization_id')->get();
        }

        $roles = $this->roles();

        if ($this->isOrganizationStaff()) {
            $roles = $roles->where('roles.organization_id', $this->organization_id);
        }

        $roleIds = $roles->pluck('roles.id')->toArray();

        $q = Permission::whereHas('roles', function ($query) use ($roleIds) {
            $query->whereIn('roles.id', $roleIds);
        });
        if ($this->isOrganizationStaff()) {
            $q->where('organization_id', $this->organization_id);
        }

        return $q->get();
    }

    /**
     * Check if the user is a regular user.
     */
    public function isUser(): bool
    {
        return $this->type === UserType::User;
    }

    /**
     * Check if the user is a driver.
     */
    public function isDriver(): bool
    {
        return $this->type === UserType::Driver;
    }

    /**
     * Check if the user is a super admin.
     */
    public function isSuperAdmin(): bool
    {
        return $this->type === UserType::SuperAdmin;
    }

    /**
     * Check if the user is a tenant admin.
     */
    public function isTenantAdmin(): bool
    {
        return $this->type === UserType::TenantAdmin;
    }

    /**
     * Additional dashboard user for an organization (not the primary TenantAdmin created with the org).
     */
    public function isDashboardAdmin(): bool
    {
        return $this->type === UserType::Admin;
    }

    /**
     * User is scoped to an organization for admin/dashboard APIs (primary tenant or org admin).
     */
    public function isOrganizationStaff(): bool
    {
        return $this->organization_id !== null
            && ($this->isTenantAdmin() || $this->isDashboardAdmin());
    }

    /**
     * Organization ID for data scoping in admin APIs, or null for platform-wide (e.g. SuperAdmin).
     */
    public function organizationScopeId(): ?int
    {
        return $this->isOrganizationStaff() ? $this->organization_id : null;
    }

    /**
     * Check if the user has admin access (SuperAdmin or organization-scoped dashboard staff).
     */
    public function hasAdminAccess(): bool
    {
        return $this->isSuperAdmin() || $this->isOrganizationStaff();
    }

    /**
     * Scope a query to filter by user type.
     */
    public function scopeByType($query, UserType $type): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('type', $type);
    }
}
