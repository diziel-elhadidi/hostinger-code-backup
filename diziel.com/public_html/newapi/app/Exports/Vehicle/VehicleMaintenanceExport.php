<?php

namespace App\Exports\Vehicle;

use App\Models\Vehicle;
use Maatwebsite\Excel\Concerns\FromCollection;
use Maatwebsite\Excel\Concerns\WithHeadings;

class VehicleMaintenanceExport implements FromCollection, WithHeadings
{
    public function __construct(
        private readonly Vehicle $vehicle
    ) {}

    public function collection()
    {
        return $this->vehicle->maintenanceRecords()
            ->orderBy('performed_at')
            ->get()
            ->map(function ($record) {
                return [
                    'ID' => $record->id,
                    'Performed At' => $record->performed_at,
                    'Type' => $record->maintenance_type,
                    'Title' => $record->title,
                    'Description' => $record->description,
                    'Parts Changed' => $record->parts_changed ? json_encode($record->parts_changed) : null,
                    'Cost' => (float) $record->cost,
                    'Odometer (km)' => $record->odometer_km,
                    'Technician' => $record->technician_name,
                    'Notes' => $record->notes,
                ];
            });
    }

    public function headings(): array
    {
        return [
            'ID',
            'Performed At',
            'Type',
            'Title',
            'Description',
            'Parts Changed',
            'Cost',
            'Odometer (km)',
            'Technician',
            'Notes',
        ];
    }
}

