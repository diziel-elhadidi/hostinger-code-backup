<?php

namespace App\Console\Commands;

use App\Models\VehicleMaintenanceSchedule;
use App\Models\Vehicle;
use Illuminate\Console\Command;

class CheckVehicleMaintenanceDue extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'maintenance:check-due';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Check vehicles for due maintenance based on schedules and log basic info (placeholder for notifications).';

    public function handle(): int
    {
        $schedules = VehicleMaintenanceSchedule::query()
            ->where('is_active', true)
            ->with(['vehicle.driver'])
            ->get();

        foreach ($schedules as $schedule) {
            /** @var Vehicle|null $vehicle */
            $vehicle = $schedule->vehicle;
            if (! $vehicle) {
                continue;
            }

            $currentOdometer = $vehicle->mileage;
            $dueByKm = $schedule->next_due_odometer !== null
                && $currentOdometer !== null
                && $currentOdometer >= $schedule->next_due_odometer;

            $today = now()->toDateString();
            $dueByDate = $schedule->next_due_date !== null
                && $today >= $schedule->next_due_date->toDateString();

            if ($dueByKm || $dueByDate) {
                // Placeholder: integrate with existing notification system in a follow-up iteration.
                $this->info(sprintf(
                    'Vehicle #%d maintenance "%s" is due (vehicle mileage: %s, next due at: %s / %s).',
                    $vehicle->id,
                    $schedule->maintenance_item,
                    $currentOdometer ?? 'N/A',
                    $schedule->next_due_odometer ?? 'N/A',
                    $schedule->next_due_date?->toDateString() ?? 'N/A'
                ));
            }
        }

        return self::SUCCESS;
    }
}

