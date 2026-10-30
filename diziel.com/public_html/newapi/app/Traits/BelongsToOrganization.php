<?php

namespace App\Traits;

trait BelongsToOrganization
{
    /**
     * Scope a query to filter by organization.
     */
    public function scopeForOrganization($query, ?int $organizationId): \Illuminate\Database\Eloquent\Builder
    {
        if ($organizationId === null) {
            return $query->whereNull('organization_id');
        }

        return $query->where('organization_id', $organizationId);
    }

    /**
     * Scope a query for organization (tenant) or platform (no filter when null).
     * When organizationId is set, filter by that organization; when null, apply no filter (platform view).
     */
    public function scopeForOrganizationOrPlatform($query, ?int $organizationId): \Illuminate\Database\Eloquent\Builder
    {
        if ($organizationId === null) {
            return $query;
        }

        return $query->where('organization_id', $organizationId);
    }
}
