<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\UpdateReservationStatusRequest;
use App\Models\Reservation;
use App\Models\ReservationStatusLog;
use App\Models\Vendor;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class ReservationController extends Controller
{
    /**
     * Valid status transitions.
     * pending → confirmed → seated → completed (terminal)
     * pending|confirmed → cancelled (terminal)
     * confirmed         → no_show  (terminal)
     */
    private const ALLOWED_TRANSITIONS = [
        'pending'   => ['confirmed', 'cancelled'],
        'confirmed' => ['seated', 'cancelled', 'no_show'],
        'seated'    => ['completed', 'cancelled'],
        'completed' => [],
        'cancelled' => [],
        'no_show'   => [],
    ];

    private const NOTIFICATION_MAP = [
        'confirmed' => 'reservation_confirmed',
        'cancelled' => 'reservation_cancelled',
        'completed' => 'reservation_completed',
        'no_show'   => 'reservation_no_show',
    ];

    public function __construct(private readonly NotificationService $notifications) {}

    public function index(Request $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $validated = $request->validate([
            'status'     => ['nullable', 'string'],
            'date'       => ['nullable', 'date'],
            'date_from'  => ['nullable', 'date'],
            'date_to'    => ['nullable', 'date'],
            'source'     => ['nullable', 'string', 'max:30'],
            'guests_min' => ['nullable', 'integer', 'min:1'],
            'guests_max' => ['nullable', 'integer', 'min:1'],
            'today'      => ['nullable', 'boolean'],
            'upcoming'   => ['nullable', 'boolean'],
            'search'     => ['nullable', 'string', 'max:100'],
            'per_page'   => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $today = now($vendor->timezone ?? 'UTC')->toDateString();

        $reservations = Reservation::where('vendor_id', $vendor->id)
            ->when($validated['status'] ?? null, fn ($q, $s) => $q->where('status', $s))
            ->when($validated['date'] ?? null, fn ($q, $d) => $q->whereDate('reservation_date', $d))
            ->when($validated['date_from'] ?? null, fn ($q, $d) => $q->whereDate('reservation_date', '>=', $d))
            ->when($validated['date_to'] ?? null, fn ($q, $d) => $q->whereDate('reservation_date', '<=', $d))
            ->when($validated['source'] ?? null, fn ($q, $s) => $q->where('source', $s))
            ->when($validated['guests_min'] ?? null, fn ($q, $g) => $q->where('guests_count', '>=', $g))
            ->when($validated['guests_max'] ?? null, fn ($q, $g) => $q->where('guests_count', '<=', $g))
            ->when(filter_var($validated['today'] ?? false, FILTER_VALIDATE_BOOLEAN), fn ($q) => $q->whereDate('reservation_date', $today))
            ->when(filter_var($validated['upcoming'] ?? false, FILTER_VALIDATE_BOOLEAN), fn ($q) => $q
                ->whereDate('reservation_date', '>=', $today)
                ->whereNotIn('status', ['cancelled', 'no_show', 'completed'])
            )
            ->when($validated['search'] ?? null, fn ($q, $s) =>
                $q->where(fn ($q) =>
                    $q->where('customer_name', 'like', "%{$s}%")
                      ->orWhere('customer_phone', 'like', "%{$s}%")
                      ->orWhere('reference', 'like', "%{$s}%")
                )
            )
            ->orderByDesc('reservation_date')
            ->orderByDesc('reservation_time')
            ->paginate($validated['per_page'] ?? 20);

        return response()->json([
            'data' => $reservations->map(fn ($r) => $this->formatReservation($r)),
            'meta' => [
                'current_page' => $reservations->currentPage(),
                'per_page'     => $reservations->perPage(),
                'total'        => $reservations->total(),
                'last_page'    => $reservations->lastPage(),
            ],
        ]);
    }

    public function stats(Request $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $today = now($vendor->timezone ?? 'UTC')->toDateString();
        $base  = fn () => Reservation::where('vendor_id', $vendor->id);

        return response()->json(['data' => [
            'total'           => $base()->count(),
            'pending_today'   => $base()->where('status', 'pending')->whereDate('reservation_date', $today)->count(),
            'confirmed_today' => $base()->where('status', 'confirmed')->whereDate('reservation_date', $today)->count(),
            'completed_today' => $base()->where('status', 'completed')->whereDate('reservation_date', $today)->count(),
            'no_shows_total'  => $base()->where('status', 'no_show')->count(),
            'upcoming'        => $base()
                ->whereDate('reservation_date', '>=', $today)
                ->whereNotIn('status', ['cancelled', 'no_show', 'completed'])
                ->count(),
        ]]);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $reservation = Reservation::where('vendor_id', $vendor->id)
            ->with(['statusLogs.changedByUser'])
            ->findOrFail($id);

        return response()->json(['data' => $this->formatReservation($reservation, true)]);
    }

    public function updateStatus(UpdateReservationStatusRequest $request, string $id): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $reservation = Reservation::where('vendor_id', $vendor->id)->findOrFail($id);
        $data        = $request->validated();
        $newStatus   = $data['status'];
        $fromStatus  = $reservation->status;

        $allowed = self::ALLOWED_TRANSITIONS[$fromStatus] ?? [];

        if (! in_array($newStatus, $allowed, true)) {
            return response()->json([
                'message' => "Cannot transition from '{$fromStatus}' to '{$newStatus}'.",
                'allowed' => $allowed,
            ], 422);
        }

        $reservation->status = $newStatus;
        if (isset($data['notes'])) {
            $reservation->notes = $data['notes'];
        }
        $reservation->save();

        ReservationStatusLog::create([
            'reservation_id' => $reservation->id,
            'from_status'    => $fromStatus,
            'to_status'      => $newStatus,
            'changed_by'     => Auth::id(),
            'notes'          => $data['notes'] ?? null,
        ]);

        $this->dispatchStatusNotification($vendor->id, $reservation, $newStatus);

        $reservation->load(['statusLogs.changedByUser']);

        return response()->json(['data' => $this->formatReservation($reservation, true)]);
    }

    private function dispatchStatusNotification(string $vendorId, Reservation $r, string $newStatus): void
    {
        $type = self::NOTIFICATION_MAP[$newStatus] ?? null;
        if (! $type) {
            return;
        }

        $dateLabel = $r->reservation_date->format('M j');

        $messages = [
            'reservation_confirmed' => [
                'title'   => "Reservation confirmed — {$r->customer_name}",
                'message' => "{$r->reference} confirmed for {$dateLabel} at {$r->reservation_time}",
            ],
            'reservation_cancelled' => [
                'title'   => "Reservation cancelled — {$r->customer_name}",
                'message' => "{$r->reference} has been cancelled.",
            ],
            'reservation_completed' => [
                'title'   => "Reservation completed — {$r->customer_name}",
                'message' => "{$r->reference} marked as completed.",
            ],
            'reservation_no_show' => [
                'title'   => "No show — {$r->customer_name}",
                'message' => "{$r->reference} was marked as no-show.",
            ],
        ];

        $msg = $messages[$type];

        $this->notifications->notifyVendor($vendorId, $type, [
            'title'   => $msg['title'],
            'message' => $msg['message'],
            'data'    => [
                'reservation_id' => $r->id,
                'reference'      => $r->reference,
                'type'           => $type,
            ],
        ]);
    }

    private function formatReservation(Reservation $r, bool $withLogs = false): array
    {
        $data = [
            'id'               => $r->id,
            'reference'        => $r->reference,
            'customer_name'    => $r->customer_name,
            'customer_phone'   => $r->customer_phone,
            'customer_email'   => $r->customer_email,
            'guests_count'     => $r->guests_count,
            'reservation_date' => $r->reservation_date?->toDateString(),
            'reservation_time' => $r->reservation_time,
            'special_request'  => $r->special_request,
            'status'           => $r->status,
            'source'           => $r->source,
            'notes'            => $r->notes,
            'created_at'       => $r->created_at?->toDateTimeString(),
        ];

        if ($withLogs && $r->relationLoaded('statusLogs')) {
            $data['status_logs'] = $r->statusLogs->map(fn ($log) => [
                'id'          => $log->id,
                'from_status' => $log->from_status,
                'to_status'   => $log->to_status,
                'changed_by'  => $log->changedByUser?->name,
                'notes'       => $log->notes,
                'created_at'  => $log->created_at?->toDateTimeString(),
            ])->values()->toArray();
        }

        return $data;
    }
}
