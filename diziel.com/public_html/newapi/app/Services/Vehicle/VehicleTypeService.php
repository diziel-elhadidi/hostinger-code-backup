<?php

namespace App\Services\Vehicle;

use App\Exceptions\Vehicle\VehicleTypeNotFoundException;
use App\Models\VehicleType;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Collection;

class VehicleTypeService
{
    use AppliesFilters;
    use HandlesPagination;

    /**
     * Get all vehicle types with pagination.
     *
     * @param  int|null  $organizationId  When set, filter to that organization only (SuperAdmin tooling).
     * @param  bool  $platformCatalogOnly  When true, only platform-wide types (organization_id null) — shared catalog for all tenants and users.
     */
    public function getAll(?int $perPage = null, ?int $organizationId = null, bool $platformCatalogOnly = false): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = VehicleType::query();

        if ($platformCatalogOnly) {
            $query->whereNull('organization_id');
        } elseif ($organizationId !== null) {
            $query->forOrganization($organizationId);
        }

        // Apply filters
        $this->applyFilters($query);

        // Apply sorting
        $query->orderBy('order')->orderBy('name');

        return $query->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Get only active vehicle types.
     *
     * @param  int|null  $organizationId  When set, filter to that organization only (SuperAdmin tooling).
     * @param  bool  $platformCatalogOnly  When true, only platform-wide active types.
     */
    public function getActive(?int $organizationId = null, bool $platformCatalogOnly = false): Collection
    {
        $query = VehicleType::active();

        if ($platformCatalogOnly) {
            $query->whereNull('organization_id');
        } elseif ($organizationId !== null) {
            $query->forOrganization($organizationId);
        }

        return $query
            ->orderBy('order')
            ->orderBy('name')
            ->get();
    }

    /**
     * Get a single vehicle type by ID.
     *
     * @throws VehicleTypeNotFoundException
     */
    public function getById(int $id): VehicleType
    {
        $vehicleType = VehicleType::find($id);

        if (! $vehicleType) {
            throw new VehicleTypeNotFoundException();
        }

        return $vehicleType;
    }

    /**
     * Create a new vehicle type.
     *
     * @param  int|null  $organizationId  TenantAdmin: scope to organization; SuperAdmin: null = platform-wide type.
     */
    public function create(array $data, ?int $organizationId = null): VehicleType
    {
        return VehicleType::create([
            'organization_id' => $organizationId,
            'name' => $data['name'],
            'name_ar' => $data['name_ar'],
            'status' => $data['status'] ?? 'active',
            'order' => $data['order'] ?? null,
        ]);
    }

    /**
     * Update a vehicle type.
     */
    public function update(VehicleType $vehicleType, array $data): VehicleType
    {
        $vehicleType->update([
            'name' => $data['name'] ?? $vehicleType->name,
            'name_ar' => $data['name_ar'] ?? $vehicleType->name_ar,
            'status' => $data['status'] ?? $vehicleType->status,
            'order' => $data['order'] ?? $vehicleType->order,
        ]);

        return $vehicleType->fresh();
    }

    /**
     * Delete a vehicle type (soft delete via status change).
     */
    public function delete(VehicleType $vehicleType): bool
    {
        // Instead of deleting, we change status to inactive
        // This allows reactivation if needed
        return $vehicleType->update(['status' => 'inactive']);
    }

    /**
     * Activate a vehicle type.
     */
    public function activate(VehicleType $vehicleType): bool
    {
        return $vehicleType->update(['status' => 'active']);
    }

    /**
     * Deactivate a vehicle type.
     */
    public function deactivate(VehicleType $vehicleType): bool
    {
        return $vehicleType->update(['status' => 'inactive']);
    }

    /**
     * Apply filters to the query.
     *
     * @param  \Illuminate\Database\Eloquent\Builder  $query
     */
    private function applyFilters($query): void
    {
        // Filter by status (exact match)
        $this->applyExactFilter($query, 'status');

        // Filter by name (LIKE search)
        $this->applyLikeFilter($query, 'name');

        // Filter by name_ar (LIKE search)
        $this->applyLikeFilter($query, 'name_ar');
    }
}
