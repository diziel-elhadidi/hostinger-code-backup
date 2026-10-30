<?php

namespace App\Services\Vehicle;

use App\Enums\Vehicle\Status;
use App\Enums\Vehicle\VerificationStatus;
use App\Models\Driver;
use App\Models\Vehicle;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use App\Traits\HasCacheKeys;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class VehicleService
{
    use AppliesFilters;
    use HandlesPagination;
    use HasCacheKeys;

    /**
     * Get all vehicles with pagination.
     * Optimized for head+trailer combinations display.
     *
     * @param  int|null  $organizationId  When set (TenantAdmin), filter vehicles by organization
     */
    public function getAll(?int $perPage = null, ?int $organizationId = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = Vehicle::query()
            ->with([
                'driver.user',
                'vehicleType',
                'verifier',
                'creator',
                'updater',
                'head',
                'trailers' => function ($query) {
                    // Eager load trailer relationships for composite display
                    $query->with(['driver.user', 'vehicleType']);
                },
            ]);

        if ($organizationId !== null) {
            // Filter vehicles by organization through their drivers
            $query->whereHas('driver', function ($driverQuery) use ($organizationId) {
                $driverQuery->forOrganization($organizationId);
            });
        }

        // Apply filters
        $this->applyFilters($query);

        return $query->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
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

        // Filter by verification_status (exact match)
        $this->applyExactFilter($query, 'verification_status');

        // Filter by driver_id (exact match)
        $this->applyExactFilter($query, 'driver_id');

        // Filter by vehicle_type_id (exact match)
        $this->applyExactFilter($query, 'vehicle_type_id');

        // Filter by part_type (exact match)
        $this->applyExactFilter($query, 'part_type');

        // Filter by head_id (exact match) - for trailers
        $this->applyExactFilter($query, 'head_id');

        // Filter by make (LIKE search)
        $this->applyLikeFilter($query, 'make');

        // Filter by model (LIKE search)
        $this->applyLikeFilter($query, 'model');

        // Filter by license_plate (LIKE search)
        $this->applyLikeFilter($query, 'license_plate');
    }

    /**
     * Get vehicles by driver with pagination.
     * Optimized for head+trailer combinations display.
     */
    public function getByDriver(Driver $driver, ?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        return Vehicle::query()
            ->where('driver_id', $driver->id)
            ->with([
                'driver.user', 
                'vehicleType', 
                'verifier', 
                'creator', 
                'updater', 
                'head',
                'trailers' => function($query) {
                    $query->with(['driver.user', 'vehicleType']);
                }
            ])
            ->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Get vehicles grouped by composite units (head+trailer combinations).
     * Returns only head vehicles and regular vehicles, with trailers loaded as relationships.
     *
     * @param  int|null  $organizationId  When set (TenantAdmin), filter vehicles by organization
     */
    public function getCompositeUnits(?int $perPage = null, ?int $organizationId = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = Vehicle::query()
            ->whereIn('part_type', ['regular', 'head']) // Only get main units
            ->with([
                'driver.user',
                'vehicleType',
                'verifier',
                'creator',
                'updater',
                'trailers' => function ($query) {
                    $query->with(['driver.user', 'vehicleType', 'verifier']);
                },
            ]);

        if ($organizationId !== null) {
            // Filter vehicles by organization through their drivers
            $query->whereHas('driver', function ($driverQuery) use ($organizationId) {
                $driverQuery->forOrganization($organizationId);
            });
        }

        // Apply filters
        $this->applyFilters($query);

        return $query->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Get a single vehicle by ID.
     */
    public function getById(int $id): Vehicle
    {
        return Vehicle::query()
            ->with(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'head', 'trailers'])
            ->findOrFail($id);
    }

    /**
     * Create a new vehicle.
     *
     * @param  array<string, mixed>  $data
     */
    public function create(array $data): Vehicle
    {
        return DB::transaction(function () use ($data) {
            // If setting as primary, unset other primary vehicles for the driver
            if (isset($data['is_primary']) && $data['is_primary']) {
                Vehicle::query()
                    ->where('driver_id', $data['driver_id'])
                    ->update(['is_primary' => false]);
            }

            // Ensure part_type is set
            if (! isset($data['part_type'])) {
                $data['part_type'] = \App\Enums\Vehicle\PartType::Regular->value;
            }

            // Validate head_id for trailers
            if (isset($data['part_type']) && $data['part_type'] === \App\Enums\Vehicle\PartType::Trailer->value) {
                if (! isset($data['head_id'])) {
                    throw new \InvalidArgumentException('Trailer must have a head_id');
                }
                // Verify head exists and is actually a head
                $head = Vehicle::find($data['head_id']);
                if (! $head || $head->part_type !== \App\Enums\Vehicle\PartType::Head->value) {
                    throw new \InvalidArgumentException('head_id must reference a head vehicle');
                }
                // Verify head belongs to same driver
                if ($head->driver_id !== $data['driver_id']) {
                    throw new \InvalidArgumentException('Head and trailer must belong to the same driver');
                }
            } else {
                // Head or regular vehicles cannot have head_id
                if (isset($data['head_id'])) {
                    unset($data['head_id']);
                }
            }

            // Trailer cannot have engine_number
            if (isset($data['part_type']) && $data['part_type'] === \App\Enums\Vehicle\PartType::Trailer->value) {
                unset($data['engine_number']);
            }

            $vehicle = Vehicle::query()->create($data);

            // Clear driver vehicle types cache
            $this->clearDriverVehicleTypesCache($vehicle->driver_id);

            return $vehicle->load(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'head', 'trailers']);
        });
    }


    /**
     * Create head and trailer together in a single transaction.
     *
     * @param  array<string, mixed>  $headData
     * @param  array<string, mixed>  $trailerData
     * @param  int|null  $createdBy
     * @return array{head: Vehicle, trailer: Vehicle}
     */
    public function createHeadAndTrailer(array $headData, array $trailerData, ?int $createdBy = null): array
    {
        return DB::transaction(function () use ($headData, $trailerData, $createdBy) {
            // Ensure head has part_type = head
            $headData['part_type'] = \App\Enums\Vehicle\PartType::Head->value;
            $headData['head_id'] = null; // Head cannot have head_id
            
            // Ensure trailer has part_type = trailer
            $trailerData['part_type'] = \App\Enums\Vehicle\PartType::Trailer->value;
            $trailerData['engine_number'] = null; // Trailer cannot have engine_number
            
            // Set created_by if provided
            if ($createdBy) {
                $headData['created_by'] = $createdBy;
                $trailerData['created_by'] = $createdBy;
            }

            // Ensure both belong to same driver
            $driverId = $headData['driver_id'] ?? $trailerData['driver_id'];
            $headData['driver_id'] = $driverId;
            $trailerData['driver_id'] = $driverId;

            // If setting head as primary, unset other primary vehicles for the driver
            if (isset($headData['is_primary']) && $headData['is_primary']) {
                Vehicle::query()
                    ->where('driver_id', $driverId)
                    ->update(['is_primary' => false]);
            }

            // Create head vehicle first
            $head = Vehicle::query()->create($headData);

            // Set trailer's head_id to the created head
            $trailerData['head_id'] = $head->id;

            // Create trailer vehicle
            $trailer = Vehicle::query()->create($trailerData);

            // Clear driver vehicle types cache
            $this->clearDriverVehicleTypesCache($driverId);

            return [
                'head' => $head->load(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'trailers']),
                'trailer' => $trailer->load(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'head']),
            ];
        });
    }

    /**
     * Update an existing vehicle.
     *
     * @param  array<string, mixed>  $data
     */
    public function update(Vehicle $vehicle, array $data): Vehicle
    {
        return DB::transaction(function () use ($vehicle, $data) {
            // If setting as primary, unset other primary vehicles for the driver
            if (isset($data['is_primary']) && $data['is_primary'] && ! $vehicle->is_primary) {
                Vehicle::query()
                    ->where('driver_id', $vehicle->driver_id)
                    ->where('id', '!=', $vehicle->id)
                    ->update(['is_primary' => false]);
            }

            // Validate part_type changes
            if (isset($data['part_type'])) {
                $newPartType = $data['part_type'];
                $oldPartType = $vehicle->part_type->value;


                // If changing to trailer, validate head_id
                if ($newPartType === \App\Enums\Vehicle\PartType::Trailer->value) {

                    if (! isset($data['head_id']) && ! $vehicle->head_id) {
                        throw new \InvalidArgumentException('Trailer must have a head_id');
                    }
                    $headId = $data['head_id'] ?? $vehicle->head_id;
                    if ($headId) {
                        $head = Vehicle::find($headId);
                        if (! $head || $head->part_type !== \App\Enums\Vehicle\PartType::Head->value) {
                            throw new \InvalidArgumentException('head_id must reference a head vehicle');
                        }
                        if ($head->driver_id !== $vehicle->driver_id) {
                            throw new \InvalidArgumentException('Head and trailer must belong to the same driver');
                        }
                    }
                    // Remove engine_number if changing to trailer
                    unset($data['engine_number']);
                } elseif ($newPartType === \App\Enums\Vehicle\PartType::Head->value) {
                    // Head cannot have head_id
                    unset($data['head_id']);
                    // If existing vehicle has trailers, we might want to handle this
                    if ($vehicle->trailers()->count() > 0 && $oldPartType !== \App\Enums\Vehicle\PartType::Head->value) {
                        // This head will now be the head for existing trailers - validate
                    }
                } else {
                    // Regular vehicle cannot have head_id
                    unset($data['head_id']);
                }
            } else {
                // Validate head_id changes for existing trailers
                if ($vehicle->part_type === \App\Enums\Vehicle\PartType::Trailer->value && isset($data['head_id'])) {
                    $head = Vehicle::find($data['head_id']);
                    if (! $head || $head->part_type !== \App\Enums\Vehicle\PartType::Head->value) {
                        throw new \InvalidArgumentException('head_id must reference a head vehicle');
                    }
                    if ($head->driver_id !== $vehicle->driver_id) {
                        throw new \InvalidArgumentException('Head and trailer must belong to the same driver');
                    }
                }
            }

            // Trailer cannot have engine_number
            if ($vehicle->part_type === \App\Enums\Vehicle\PartType::Trailer->value && isset($data['engine_number'])) {
                unset($data['engine_number']);
            }

            $vehicle->update($data);

            // Clear driver vehicle types cache if vehicle_type_id changed
            if (isset($data['vehicle_type_id']) || isset($data['status']) || isset($data['verification_status']) || isset($data['part_type'])) {
                $this->clearDriverVehicleTypesCache($vehicle->driver_id);
            }

            return $vehicle->fresh(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'head', 'trailers']);
        });
    }

    /**
     * Update head and trailer as a single composite unit.
     * This ensures vehicle-level fields (color, make) stay synchronized.
     *
     * @param  array<string, mixed>  $headData
     * @param  array<string, mixed>  $trailerData
     * @param  int|null  $updatedBy
     * @return array{head: Vehicle, trailer: Vehicle}
     */
    public function updateHeadAndTrailer(int $headId, array $headData, array $trailerData, ?int $updatedBy = null): array
    {
        
        return DB::transaction(function () use ($headId, $headData, $trailerData, $updatedBy) {
            $head = Vehicle::query()
                ->with(['trailers'])
                ->where('id', $headId)
                ->where('part_type', \App\Enums\Vehicle\PartType::Head->value)
                ->firstOrFail();


            // Extract vehicle-level fields that should be synchronized
            $vehicleLevelFields = [
                'color' => $headData['color'] ?? $trailerData['color'] ?? $head->color,
                'make' => $headData['make'] ?? $trailerData['make'] ?? $head->make,
                'vehicle_type_id' => $headData['vehicle_type_id'] ?? $trailerData['vehicle_type_id'] ?? $head->vehicle_type_id,
            ];
            

            // Set updated_by if provided
            if ($updatedBy) {
                $headData['updated_by'] = $updatedBy;
                $trailerData['updated_by'] = $updatedBy;
            }

            // Merge vehicle-level fields into both head and trailer data
            $headData = array_merge($vehicleLevelFields, $headData);
            $trailerData = array_merge($vehicleLevelFields, $trailerData);

            // Ensure head keeps its part_type
            $headData['part_type'] = \App\Enums\Vehicle\PartType::Head->value;
            $headData['head_id'] = null; // Head cannot have head_id
            
            // If setting head as primary, unset other primary vehicles for the driver
            if (isset($headData['is_primary']) && $headData['is_primary'] && !$head->is_primary) {
                Vehicle::query()
                    ->where('driver_id', $head->driver_id)
                    ->where('id', '!=', $head->id)
                    ->update(['is_primary' => false]);
            }

            // Update head vehicle
            $head->update($headData);

            // Find the trailer associated with this head
            $trailer = $head->trailers()->first();
            if ($trailer) {
                // Ensure trailer keeps its part_type and head_id
                $trailerData['part_type'] = \App\Enums\Vehicle\PartType::Trailer->value;
                $trailerData['head_id'] = $head->id;
                $trailerData['engine_number'] = null; // Trailer cannot have engine_number

                // Update trailer vehicle
                $trailer->update($trailerData);
            }

            // Clear driver vehicle types cache
            if (isset($headData['vehicle_type_id']) || isset($headData['status']) || isset($headData['verification_status'])) {
                $this->clearDriverVehicleTypesCache($head->driver_id);
            }

            $result = [
                'head' => $head->fresh(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'trailers']),
                'trailer' => $trailer ? $trailer->fresh(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'head']) : null,
            ];
            
            
            return $result;
        });
    }

    /**
     * Delete a vehicle.
     * Handles head+trailer relationships properly:
     * - Deleting a head will also delete its trailers
     * - Deleting a trailer will only delete the trailer
     */
    public function delete(Vehicle $vehicle): bool
    {
        return DB::transaction(function () use ($vehicle) {
            $driverId = $vehicle->driver_id;
            
            // If deleting a head vehicle, also delete all its trailers
            if ($vehicle->isHead()) {
                $trailerIds = $vehicle->trailers()->pluck('id')->toArray();
                
                // Delete all trailers first
                foreach ($trailerIds as $trailerId) {
                    $trailer = Vehicle::find($trailerId);
                    if ($trailer) {
                        $trailer->delete();
                    }
                }
            }
            
            // Delete the main vehicle
            $deleted = $vehicle->delete();

            // Clear driver vehicle types cache
            if ($deleted) {
                $this->clearDriverVehicleTypesCache($driverId);
            }

            return $deleted;
        });
    }

    /**
     * Delete a head+trailer combination as a single composite unit.
     * This ensures both head and trailer are deleted together.
     */
    public function deleteComposite(Vehicle $headVehicle): bool
    {
        return DB::transaction(function () use ($headVehicle) {
            // Verify this is a head vehicle
            if (!$headVehicle->isHead()) {
                throw new \InvalidArgumentException('Vehicle must be a head vehicle');
            }

            $driverId = $headVehicle->driver_id;
            
            // Get all trailers
            $trailers = $headVehicle->trailers()->get();
            
            // Delete all trailers first
            foreach ($trailers as $trailer) {
                $trailer->delete();
            }
            
            // Delete the head vehicle
            $deleted = $headVehicle->delete();

            // Clear driver vehicle types cache
            if ($deleted) {
                $this->clearDriverVehicleTypesCache($driverId);
            }

            return $deleted;
        });
    }

    /**
     * Verify a vehicle.
     */
    public function verify(Vehicle $vehicle, int $verifiedBy, ?string $rejectionReason = null): Vehicle
    {
        return DB::transaction(function () use ($vehicle, $verifiedBy, $rejectionReason) {
            $status = $rejectionReason
                ? VerificationStatus::Rejected
                : VerificationStatus::Verified;

            $updateData = [
                'verification_status' => $status,
                'verification_date' => now(),
                'verified_by' => $verifiedBy,
            ];

            $vehicleStatus = $status === VerificationStatus::Verified ? Status::Active : Status::Inactive;
            $updateData['status'] = $vehicleStatus;

            // Only set rejection reason if document is being rejected
            if ($rejectionReason) {
                $updateData['verification_notes'] = $rejectionReason;
            } else {
                // Clear verification notes if verifying
                $updateData['verification_notes'] = null;
            }

            $vehicle->update($updateData);

            // Clear driver vehicle types cache (verification status affects availability)
            $this->clearDriverVehicleTypesCache($vehicle->driver_id);

            return $vehicle->fresh(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'head', 'trailers']);
        });
    }

    /**
     * Set vehicle as primary.
     */
    public function setAsPrimary(Vehicle $vehicle): Vehicle
    {
        return DB::transaction(function () use ($vehicle) {
            // Unset other primary vehicles for the driver
            Vehicle::query()
                ->where('driver_id', $vehicle->driver_id)
                ->where('id', '!=', $vehicle->id)
                ->update(['is_primary' => false]);

            $vehicle->update(['is_primary' => true]);

            // Note: Primary status doesn't affect vehicle types cache, but we could clear it if needed

            return $vehicle->fresh(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'head', 'trailers']);
        });
    }

    /**
     * Update vehicle status.
     */
    public function updateStatus(Vehicle $vehicle, Status $status): Vehicle
    {
        return DB::transaction(function () use ($vehicle, $status) {
            $vehicle->update(['status' => $status]);

            // Clear driver vehicle types cache if status affects availability
            if ($status === Status::Inactive || $status === Status::Active) {
                $this->clearDriverVehicleTypesCache($vehicle->driver_id);
            }

            return $vehicle->fresh(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'head', 'trailers']);
        });
    }
}
