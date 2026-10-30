<?php

namespace App\Http\Resources\Vehicle;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\ResourceCollection;

class VehicleCollection extends ResourceCollection
{
    /**
     * The resource that this resource collects.
     *
     * @var string
     */
    public $collects = VehicleResource::class;

    /**
     * Transform the resource collection into an array.
     *
     * @return array<int|string, mixed>
     */
    public function toArray(Request $request): array
    {
        // Group head+trailer combinations together
        $groupedVehicles = $this->groupHeadTrailerCombinations();
        
        // If the resource is a paginator, include pagination metadata
        if ($this->resource instanceof \Illuminate\Contracts\Pagination\LengthAwarePaginator) {
            $paginator = $this->resource;
            
            return [
                'data' => $groupedVehicles,
                'current_page' => $paginator->currentPage(),
                'first_page_url' => $paginator->url(1),
                'from' => $paginator->firstItem(),
                'last_page' => $paginator->lastPage(),
                'last_page_url' => $paginator->url($paginator->lastPage()),
                'links' => $this->formatLinks($paginator),
                'next_page_url' => $paginator->nextPageUrl(),
                'path' => $paginator->path(),
                'per_page' => $paginator->perPage(),
                'prev_page_url' => $paginator->previousPageUrl(),
                'to' => $paginator->lastItem(),
                'total' => count($groupedVehicles), // Update total to reflect grouped count
            ];
        }

        // Fallback for non-paginated collections
        return [
            'data' => $groupedVehicles,
        ];
    }

    /**
     * Format pagination links to match Laravel's standard format.
     *
     * @param  \Illuminate\Contracts\Pagination\LengthAwarePaginator  $paginator
     * @return array<int, array<string, mixed>>
     */
    private function formatLinks($paginator): array
    {
        $links = [];
        $currentPage = $paginator->currentPage();
        $lastPage = $paginator->lastPage();
        
        // Show up to 7 page numbers around current page
        $maxLinks = 7;
        $halfMax = floor($maxLinks / 2);
        
        // Calculate start and end page numbers
        $start = max(1, $currentPage - $halfMax);
        $end = min($lastPage, $currentPage + $halfMax);
        
        // Adjust if we're near the beginning or end
        if ($currentPage <= $halfMax) {
            $end = min($maxLinks, $lastPage);
        }
        if ($currentPage >= $lastPage - $halfMax) {
            $start = max(1, $lastPage - $maxLinks + 1);
        }
        
        // Previous page link
        $links[] = [
            'url' => $paginator->previousPageUrl(),
            'label' => 'Previous',
            'active' => false,
        ];
        
        // First page link (if not in range)
        if ($start > 1) {
            $links[] = [
                'url' => $paginator->url(1),
                'label' => '1',
                'active' => false,
            ];
            
            // Add ellipsis if there's a gap
            if ($start > 2) {
                $links[] = [
                    'url' => null,
                    'label' => '...',
                    'active' => false,
                ];
            }
        }
        
        // Page number links in range
        for ($page = $start; $page <= $end; $page++) {
            $links[] = [
                'url' => $paginator->url($page),
                'label' => (string) $page,
                'active' => $page === $currentPage,
            ];
        }
        
        // Next page link
        $links[] = [
            'url' => $paginator->nextPageUrl(),
            'label' => 'Next',
            'active' => false,
        ];
        
        // Last page link (if not on last page and not already shown)
        if ($currentPage < $lastPage) {
            // Add ellipsis if there's a gap
            if ($end < $lastPage - 1) {
                $links[] = [
                    'url' => null,
                    'label' => '...',
                    'active' => false,
                ];
            }
            
            if ($end < $lastPage) {
                $links[] = [
                    'url' => $paginator->url($lastPage),
                    'label' => (string) $lastPage,
                    'active' => false,
                ];
            }
        }
        
        return $links;
    }

    /**
     * Group head+trailer combinations into composite vehicle units.
     * 
     * @return array<int, mixed>
     */
    private function groupHeadTrailerCombinations(): array
    {
        $grouped = [];
        $processedIds = [];
        
        foreach ($this->collection as $vehicleResource) {
            $vehicle = $vehicleResource->resource;
            
            // Skip if already processed
            if (in_array($vehicle->id, $processedIds)) {
                continue;
            }
            
            // If this is a head vehicle, use loaded trailers relationship
            if ($vehicle->part_type && $vehicle->part_type->value === 'head') {
                $vehicleData = $vehicleResource->toArray(request());
                
                // Mark head as processed
                $processedIds[] = $vehicle->id;
                
                // Use the loaded trailers relationship instead of searching in collection
                $trailers = [];
                if ($vehicle->relationLoaded('trailers') && $vehicle->trailers) {
                    foreach ($vehicle->trailers as $trailer) {
                        $trailerResource = new VehicleResource($trailer);
                        $trailers[] = $trailerResource->toArray(request());
                        $processedIds[] = $trailer->id;
                    }
                }
                
                // Create composite vehicle structure - merged head + trailer data
                $compositeVehicle = [];
                
                // Use head ID as composite vehicle ID
                $compositeVehicle['id'] = $vehicle->id;
                $compositeVehicle['driver_id'] = $vehicle->driver_id;
                $compositeVehicle['organization_id'] = $vehicle->relationLoaded('driver') && $vehicle->driver ? $vehicle->driver->organization_id : null;
                $compositeVehicle['driver'] = $vehicleData['driver'];
                
                // Vehicle basic info (from head)
                $compositeVehicle['make'] = $vehicle->make;
                $compositeVehicle['model'] = $vehicle->model;
                $compositeVehicle['year'] = $vehicle->year;
                $compositeVehicle['color'] = $vehicle->color;
                
                // Mark as composite type
                $compositeVehicle['vehicle_type'] = 'composite';
                $compositeVehicle['part_type'] = 'composite'; // Changed from head to composite
                
                // Display name
                $compositeVehicle['display_name'] = $vehicle->make . ' ' . $vehicle->model . ' (رأس + مقطورة)';
                
                // Head-specific data
                $compositeVehicle['head'] = [
                    'id' => $vehicle->id,
                    'license_plate' => $vehicle->license_plate,
                    'chassis_number' => $vehicle->chassis_number,
                    'engine_number' => $vehicle->engine_number,
                    'number_of_axles' => $vehicle->number_of_axles,
                    'max_load' => $vehicle->max_load,
                    'length' => $vehicle->length,
                    'photos' => $vehicleData['photos'] ?? null,
                ];
                
                // Trailer-specific data
                $compositeVehicle['trailer'] = !empty($trailers) ? [
                    'id' => $trailers[0]['id'],
                    'license_plate' => $trailers[0]['license_plate'],
                    'chassis_number' => $trailers[0]['chassis_number'],
                    'engine_number' => $trailers[0]['engine_number'], // Should be null
                    'number_of_axles' => $trailers[0]['number_of_axles'],
                    'max_load' => $trailers[0]['max_load'],
                    'length' => $trailers[0]['length'],
                    'photos' => $trailers[0]['photos'] ?? null,
                    'model' => $trailers[0]['model'],
                    'year' => $trailers[0]['year'],
                ] : null;
                
                // Combined specifications
                $compositeVehicle['total_axles'] = $vehicle->number_of_axles + collect($trailers)->sum('number_of_axles');
                $compositeVehicle['total_max_load'] = $vehicle->max_load + collect($trailers)->sum('max_load');
                $compositeVehicle['total_length'] = $vehicle->length + collect($trailers)->sum('length');
                
                // Common fields (from head)
                $compositeVehicle['fuel_type'] = $vehicle->fuel_type;
                $compositeVehicle['transmission'] = $vehicle->transmission;
                $compositeVehicle['doors'] = $vehicle->doors;
                $compositeVehicle['seats'] = $vehicle->seats;
                $compositeVehicle['is_primary'] = $vehicle->is_primary;
                $compositeVehicle['status'] = $vehicleData['status'];
                $compositeVehicle['verification_status'] = $vehicleData['verification_status'];
                $compositeVehicle['verification_date'] = $vehicleData['verification_date'] ?? null;
                $compositeVehicle['verified_by'] = $vehicleData['verified_by'] ?? null;
                $compositeVehicle['verifier'] = $vehicleData['verifier'] ?? null;
                $compositeVehicle['verification_notes'] = $vehicleData['verification_notes'] ?? null;
                
                // Registration and insurance info (from head)
                $compositeVehicle['registration_number'] = $vehicle->registration_number;
                $compositeVehicle['registration_expiry'] = $vehicleData['registration_expiry'] ?? null;
                $compositeVehicle['registration_state'] = $vehicle->registration_state;
                $compositeVehicle['insurance_provider'] = $vehicle->insurance_provider;
                $compositeVehicle['insurance_policy_number'] = $vehicle->insurance_policy_number;
                $compositeVehicle['insurance_expiry'] = $vehicleData['insurance_expiry'] ?? null;
                
                // Inspection info (from head)
                $compositeVehicle['inspection_date'] = $vehicleData['inspection_date'] ?? null;
                $compositeVehicle['inspection_expiry'] = $vehicleData['inspection_expiry'] ?? null;
                $compositeVehicle['inspection_certificate'] = $vehicle->inspection_certificate;
                
                // Vehicle condition (from head)
                $compositeVehicle['mileage'] = $vehicle->mileage;
                $compositeVehicle['condition_rating'] = $vehicle->condition_rating;
                $compositeVehicle['last_maintenance_date'] = $vehicleData['last_maintenance_date'] ?? null;
                $compositeVehicle['next_maintenance_due'] = $vehicleData['next_maintenance_due'] ?? null;
                
                // Additional info (from head)
                $compositeVehicle['features'] = $vehicle->features;
                $compositeVehicle['notes'] = $vehicle->notes;
                
                // Tracking fields
                $compositeVehicle['created_by'] = $vehicle->created_by;
                $compositeVehicle['creator'] = $vehicleData['creator'] ?? null;
                $compositeVehicle['updated_by'] = $vehicle->updated_by;
                $compositeVehicle['updater'] = $vehicleData['updater'] ?? null;
                $compositeVehicle['created_at'] = $vehicleData['created_at'];
                $compositeVehicle['updated_at'] = $vehicleData['updated_at'];
                $grouped[] = $compositeVehicle;
                
            } 
            // If this is a regular vehicle or orphaned trailer, add as-is
            elseif ($vehicle->part_type && $vehicle->part_type->value === 'regular') {
                $vehicleData = $vehicleResource->toArray(request());
                $vehicleData['vehicle_type'] = 'regular';
                $vehicleData['display_name'] = $vehicle->make . ' ' . $vehicle->model;
                $grouped[] = $vehicleData;
                $processedIds[] = $vehicle->id;
            }
            // Handle orphaned trailers (trailers without a head or head not in current list)
            elseif ($vehicle->part_type && $vehicle->part_type->value === 'trailer') {
                $vehicleData = $vehicleResource->toArray(request());
                $vehicleData['vehicle_type'] = 'orphaned_trailer';
                $vehicleData['display_name'] = $vehicle->make . ' ' . $vehicle->model . ' (مقطورة منفصلة)';
                $grouped[] = $vehicleData;
                $processedIds[] = $vehicle->id;
            }
        }
        
        return $grouped;
    }

    /**
     * Get additional data that should be returned with the resource array.
     *
     * @return array<string, mixed>
     */
    public function with(Request $request): array
    {
        // Don't add 'success' here as ApiResponse::success() already handles it
        return [];
    }
}
