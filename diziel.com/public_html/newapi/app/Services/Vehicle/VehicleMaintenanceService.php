<?php

namespace App\Services\Vehicle;

use App\Models\User;
use App\Models\Vehicle;
use App\Models\VehicleMaintenance;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;

class VehicleMaintenanceService
{
    use HandlesPagination;

    /**
     * Get maintenance history for a vehicle with filters and pagination.
     *
     * @param  array<string, mixed>  $filters
     */
    public function getHistory(Vehicle $vehicle, array $filters = [], ?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = $vehicle->maintenanceRecords()
            ->with(['creator'])
            ->orderByDesc('performed_at')
            ->orderByDesc('id');

        $this->applyFilters($query, $filters);

        return $query->paginate(
            $pagination['perPage'],
            ['*'],
            'page',
            $pagination['page']
        );
    }

    /**
     * Create a new maintenance record for a vehicle.
     *
     * @param  array<string, mixed>  $data
     */
    public function createMaintenance(Vehicle $vehicle, array $data, ?User $user = null): VehicleMaintenance
    {
        $payload = [
            'vehicle_id' => $vehicle->id,
            'performed_at' => $data['performed_at'] ?? now(),
            'maintenance_type' => $data['maintenance_type'] ?? 'periodic',
            'title' => $data['title'],
            'description' => $data['description'] ?? null,
            'parts_changed' => $data['parts_changed'] ?? null,
            'cost' => $data['cost'] ?? 0,
            'odometer_km' => $data['odometer_km'] ?? null,
            'technician_name' => $data['technician_name'] ?? null,
            'notes' => $data['notes'] ?? null,
            'created_by' => $user?->id,
        ];

        /** @var VehicleMaintenance $maintenance */
        $maintenance = VehicleMaintenance::query()->create($payload);

        return $maintenance->load(['creator']);
    }

    /**
     * Get summarized maintenance statistics for a vehicle.
     *
     * @return array<string, mixed>
     */
    public function getSummary(Vehicle $vehicle): array
    {
        $baseQuery = $vehicle->maintenanceRecords();

        $totalCost = (float) $baseQuery->clone()->sum('cost');
        $totalCount = (int) $baseQuery->clone()->count();

        $daily = $baseQuery->clone()
            ->selectRaw('DATE(performed_at) as date, COUNT(*) as count, SUM(cost) as total_cost')
            ->groupBy('date')
            ->orderBy('date', 'desc')
            ->limit(31)
            ->get();

        $monthly = $baseQuery->clone()
            ->selectRaw('YEAR(performed_at) as year, MONTH(performed_at) as month, COUNT(*) as count, SUM(cost) as total_cost')
            ->groupBy('year', 'month')
            ->orderBy('year', 'desc')
            ->orderBy('month', 'desc')
            ->limit(24)
            ->get();

        $yearly = $baseQuery->clone()
            ->selectRaw('YEAR(performed_at) as year, COUNT(*) as count, SUM(cost) as total_cost')
            ->groupBy('year')
            ->orderBy('year', 'desc')
            ->get();

        return [
            'total_cost' => $totalCost,
            'total_count' => $totalCount,
            'daily' => $daily,
            'monthly' => $monthly,
            'yearly' => $yearly,
        ];
    }

    /**
     * Apply filters to the maintenance history query.
     *
     * @param  array<string, mixed>  $filters
     */
    private function applyFilters(Builder|HasMany $query, array $filters): void
    {
        if (! empty($filters['from_date'])) {
            $query->whereDate('performed_at', '>=', $filters['from_date']);
        }

        if (! empty($filters['to_date'])) {
            $query->whereDate('performed_at', '<=', $filters['to_date']);
        }

        if (! empty($filters['maintenance_type'])) {
            $query->where('maintenance_type', $filters['maintenance_type']);
        }

        if (! empty($filters['min_cost'])) {
            $query->where('cost', '>=', (float) $filters['min_cost']);
        }

        if (! empty($filters['max_cost'])) {
            $query->where('cost', '<=', (float) $filters['max_cost']);
        }
    }
}

