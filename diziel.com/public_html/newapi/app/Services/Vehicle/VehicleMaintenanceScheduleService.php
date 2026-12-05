<?php

namespace App\Services\Vehicle;

use App\Models\Vehicle;
use App\Models\VehicleMaintenanceSchedule;
use Carbon\Carbon;

class VehicleMaintenanceScheduleService
{
    /**
     * Create or update a maintenance schedule for a vehicle.
     *
     * @param  array<string, mixed>  $data
     */
    public function upsertSchedule(Vehicle $vehicle, array $data): VehicleMaintenanceSchedule
    {
        /** @var VehicleMaintenanceSchedule $schedule */
        $schedule = VehicleMaintenanceSchedule::query()->updateOrCreate(
            [
                'vehicle_id' => $vehicle->id,
                'maintenance_item' => $data['maintenance_item'],
            ],
            [
                'interval_km' => $data['interval_km'] ?? null,
                'interval_months' => $data['interval_months'] ?? null,
                'last_maintenance_at' => $data['last_maintenance_at'] ?? null,
                'last_maintenance_odometer' => $data['last_maintenance_odometer'] ?? null,
                'next_due_date' => $data['next_due_date'] ?? null,
                'next_due_odometer' => $data['next_due_odometer'] ?? null,
                'is_active' => $data['is_active'] ?? true,
            ]
        );

        return $schedule;
    }

    /**
     * Update schedule next due date/odometer based on a performed maintenance.
     */
    public function updateScheduleAfterMaintenance(
        Vehicle $vehicle,
        string $maintenanceItem,
        ?Carbon $performedAt,
        ?int $odometerKm
    ): void {
        /** @var VehicleMaintenanceSchedule|null $schedule */
        $schedule = VehicleMaintenanceSchedule::query()
            ->where('vehicle_id', $vehicle->id)
            ->where('maintenance_item', $maintenanceItem)
            ->first();

        if (! $schedule) {
            return;
        }

        $schedule->last_maintenance_at = $performedAt ?? now();
        $schedule->last_maintenance_odometer = $odometerKm;

        if ($schedule->interval_months !== null) {
            $schedule->next_due_date = ($performedAt ?? now())->copy()->addMonths($schedule->interval_months);
        }

        if ($schedule->interval_km !== null && $odometerKm !== null) {
            $schedule->next_due_odometer = $odometerKm + $schedule->interval_km;
        }

        $schedule->save();
    }
}

