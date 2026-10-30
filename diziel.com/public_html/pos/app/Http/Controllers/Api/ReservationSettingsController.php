<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ReservationException;
use App\Models\ReservationWorkingHour;
use App\Models\Vendor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ReservationSettingsController extends Controller
{
    /** GET /api/reservations/settings */
    public function show(Request $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $workingHours = ReservationWorkingHour::where('vendor_id', $vendor->id)
            ->orderBy('day_of_week')
            ->get()
            ->keyBy('day_of_week');

        // Ensure all 7 days are present
        $schedule = [];
        for ($day = 0; $day <= 6; $day++) {
            $wh = $workingHours->get($day);
            $schedule[] = [
                'day_of_week'       => $day,
                'day_name'          => ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][$day],
                'is_open'           => $wh ? (bool) $wh->is_open : false,
                'opening_time'      => $wh?->opening_time ? substr($wh->opening_time, 0, 5) : '09:00',
                'closing_time'      => $wh?->closing_time ? substr($wh->closing_time, 0, 5) : '22:00',
                'max_guests_per_slot' => $wh?->max_guests_per_slot,
            ];
        }

        $exceptions = ReservationException::where('vendor_id', $vendor->id)
            ->orderBy('date')
            ->get()
            ->map(fn ($e) => [
                'id'           => $e->id,
                'date'         => $e->date->toDateString(),
                'type'         => $e->type,
                'is_closed'    => $e->is_closed,
                'opening_time' => $e->opening_time ? substr($e->opening_time, 0, 5) : null,
                'closing_time' => $e->closing_time ? substr($e->closing_time, 0, 5) : null,
                'reason'       => $e->reason,
            ]);

        return response()->json([
            'data' => [
                'general' => [
                    'reservations_enabled'           => $vendor->reservations_enabled ?? false,
                    'auto_confirm'                   => $vendor->reservation_auto_confirm ?? false,
                    'allow_cancellation'             => $vendor->reservation_allow_cancellation ?? true,
                    'require_phone'                  => $vendor->reservation_require_phone ?? true,
                    'require_email'                  => $vendor->reservation_require_email ?? false,
                ],
                'time_slots' => [
                    'slot_interval'       => $vendor->reservation_slot_interval ?? 30,
                    'preparation_buffer'  => $vendor->reservation_preparation_buffer ?? 0,
                    'lead_time_hours'     => $vendor->reservation_lead_time_hours ?? 1,
                    'max_future_days'     => $vendor->reservation_max_future_days ?? 90,
                ],
                'schedule'   => $schedule,
                'exceptions' => $exceptions,
            ],
        ]);
    }

    /** PUT /api/reservations/settings/general */
    public function updateGeneral(Request $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $data = $request->validate([
            'reservations_enabled'  => ['sometimes', 'boolean'],
            'auto_confirm'          => ['sometimes', 'boolean'],
            'allow_cancellation'    => ['sometimes', 'boolean'],
            'require_phone'         => ['sometimes', 'boolean'],
            'require_email'         => ['sometimes', 'boolean'],
        ]);

        $vendor->update(array_filter([
            'reservations_enabled'           => $data['reservations_enabled'] ?? null,
            'reservation_auto_confirm'       => $data['auto_confirm'] ?? null,
            'reservation_allow_cancellation' => $data['allow_cancellation'] ?? null,
            'reservation_require_phone'      => $data['require_phone'] ?? null,
            'reservation_require_email'      => $data['require_email'] ?? null,
        ], fn ($v) => $v !== null));

        return response()->json(['message' => 'General settings updated.']);
    }

    /** PUT /api/reservations/settings/time-slots */
    public function updateTimeSlots(Request $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $data = $request->validate([
            'slot_interval'      => ['sometimes', 'integer', Rule::in([15, 30, 60])],
            'preparation_buffer' => ['sometimes', 'integer', 'min:0', 'max:120'],
            'lead_time_hours'    => ['sometimes', 'integer', 'min:0', 'max:72'],
            'max_future_days'    => ['sometimes', 'integer', 'min:1', 'max:365'],
        ]);

        $vendor->update(array_filter([
            'reservation_slot_interval'      => $data['slot_interval'] ?? null,
            'reservation_preparation_buffer' => $data['preparation_buffer'] ?? null,
            'reservation_lead_time_hours'    => $data['lead_time_hours'] ?? null,
            'reservation_max_future_days'    => $data['max_future_days'] ?? null,
        ], fn ($v) => $v !== null));

        return response()->json(['message' => 'Time slot settings updated.']);
    }

    /** PUT /api/reservations/settings/schedule — upsert all 7 days at once */
    public function updateSchedule(Request $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $data = $request->validate([
            'schedule'                         => ['required', 'array', 'min:7', 'max:7'],
            'schedule.*.day_of_week'           => ['required', 'integer', 'min:0', 'max:6'],
            'schedule.*.is_open'               => ['required', 'boolean'],
            'schedule.*.opening_time'          => ['required', 'date_format:H:i'],
            'schedule.*.closing_time'          => ['required', 'date_format:H:i', 'after:schedule.*.opening_time'],
            'schedule.*.max_guests_per_slot'   => ['nullable', 'integer', 'min:1', 'max:9999'],
        ]);

        $now = now();
        foreach ($data['schedule'] as $row) {
            ReservationWorkingHour::updateOrCreate(
                ['vendor_id' => $vendor->id, 'day_of_week' => $row['day_of_week']],
                [
                    'is_open'           => $row['is_open'],
                    'opening_time'      => $row['opening_time'],
                    'closing_time'      => $row['closing_time'],
                    'max_guests_per_slot' => $row['max_guests_per_slot'] ?? null,
                    'created_at'        => $now,
                ]
            );
        }

        return response()->json(['message' => 'Schedule updated.']);
    }

    /** POST /api/reservations/settings/exceptions */
    public function storeException(Request $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $data = $request->validate([
            'date'         => ['required', 'date'],
            'type'         => ['required', 'string', Rule::in(['closed', 'custom_hours'])],
            'is_closed'    => ['required', 'boolean'],
            'opening_time' => ['nullable', 'required_if:is_closed,false', 'date_format:H:i'],
            'closing_time' => ['nullable', 'required_if:is_closed,false', 'date_format:H:i'],
            'reason'       => ['nullable', 'string', 'max:255'],
        ]);

        $exception = ReservationException::updateOrCreate(
            ['vendor_id' => $vendor->id, 'date' => $data['date']],
            [
                'type'         => $data['type'],
                'is_closed'    => $data['is_closed'],
                'opening_time' => $data['opening_time'] ?? null,
                'closing_time' => $data['closing_time'] ?? null,
                'reason'       => $data['reason'] ?? null,
                'created_at'   => now(),
            ]
        );

        return response()->json([
            'data' => [
                'id'           => $exception->id,
                'date'         => $exception->date->toDateString(),
                'type'         => $exception->type,
                'is_closed'    => $exception->is_closed,
                'opening_time' => $exception->opening_time,
                'closing_time' => $exception->closing_time,
                'reason'       => $exception->reason,
            ],
        ], 201);
    }

    /** DELETE /api/reservations/settings/exceptions/{id} */
    public function destroyException(Request $request, string $id): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $exception = ReservationException::where('vendor_id', $vendor->id)->findOrFail($id);
        $exception->delete();

        return response()->json(['message' => 'Exception removed.']);
    }
}
