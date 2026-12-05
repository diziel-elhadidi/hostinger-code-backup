<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Reservation;
use App\Models\Vendor;
use App\Services\NotificationService;
use App\Services\SlotEngineService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;

class BookingController extends Controller
{
    public function __construct(
        private readonly SlotEngineService  $slotEngine,
        private readonly NotificationService $notifications,
    ) {}

    /** GET /api/booking/{vendorSlug} — vendor info + booking settings. */
    public function show(string $vendorSlug): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);

        if (! $vendor) {
            return response()->json(['message' => 'Booking page not found.'], 404);
        }

        if (! $vendor->reservations_enabled) {
            return response()->json(['message' => 'Reservations are not enabled for this venue.', 'reservations_enabled' => false], 403);
        }

        $logoUrl = null;
        if (is_string($vendor->logo_url) && $vendor->logo_url !== '') {
            $logoUrl = Storage::disk('public')->url($vendor->logo_url);
        }

        return response()->json([
            'data' => [
                'vendor' => [
                    'name'            => $vendor->store_name ?: $vendor->name,
                    'display_name'    => $vendor->store_name ?: $vendor->name,
                    'logo_url'        => $logoUrl,
                    'primary_color'   => $vendor->primary_color ?? '#6366f1',
                    'secondary_color' => $vendor->secondary_color ?? '#8b5cf6',
                    'slug'            => $vendor->slug,
                ],
                'settings' => $this->settingsPayload($vendor),
            ],
        ]);
    }

    /** GET /api/booking/{vendorSlug}/closed-dates?year=2026&month=5 */
    public function closedDates(Request $request, string $vendorSlug): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);
        if (! $vendor || ! $vendor->reservations_enabled) {
            return response()->json(['data' => []], 200);
        }

        $year  = (int) ($request->query('year', now()->year));
        $month = (int) ($request->query('month', now()->month));

        if ($year < 2020 || $year > 2100 || $month < 1 || $month > 12) {
            return response()->json(['message' => 'Invalid year/month.'], 422);
        }

        $closed = $this->slotEngine->getClosedDatesInMonth($vendor, $year, $month);

        return response()->json(['data' => ['closed_dates' => $closed]]);
    }

    /** GET /api/booking/{vendorSlug}/slots?date=2026-05-15&guests=2 */
    public function slots(Request $request, string $vendorSlug): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);
        if (! $vendor || ! $vendor->reservations_enabled) {
            return response()->json(['data' => ['slots' => []]], 200);
        }

        $validator = Validator::make($request->all(), [
            'date'   => ['required', 'date', 'after_or_equal:today'],
            'guests' => ['nullable', 'integer', 'min:1', 'max:50'],
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Invalid request.', 'errors' => $validator->errors()], 422);
        }

        $tz     = $vendor->timezone ?? 'UTC';
        $date   = Carbon::parse($request->query('date'), $tz)->startOfDay();
        $guests = (int)($request->query('guests', 1));

        $slots = $this->slotEngine->generateSlots($vendor, $date, $guests);

        return response()->json([
            'data' => [
                'date'  => $date->toDateString(),
                'slots' => $slots,
            ],
        ]);
    }

    /** POST /api/booking/{vendorSlug} — create a reservation. */
    public function store(Request $request, string $vendorSlug): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);

        if (! $vendor || ! $vendor->reservations_enabled) {
            return response()->json(['message' => 'Reservations are not available for this venue.'], 404);
        }

        $rules = [
            'customer_name'    => ['required', 'string', 'max:100'],
            'customer_phone'   => ['required', 'string', 'max:30'],
            'customer_email'   => ['nullable', 'email', 'max:100'],
            'guests_count'     => ['required', 'integer', 'min:1', 'max:50'],
            'reservation_date' => ['required', 'date', 'after_or_equal:today'],
            'reservation_time' => ['required', 'date_format:H:i'],
            'special_request'  => ['nullable', 'string', 'max:500'],
        ];

        if ($vendor->reservation_require_email) {
            $rules['customer_email'] = ['required', 'email', 'max:100'];
        }

        $validator = Validator::make($request->all(), $rules);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validation failed.', 'errors' => $validator->errors()], 422);
        }

        $data = $validator->validated();

        // Validate that the requested slot is actually available
        $tz     = $vendor->timezone ?? 'UTC';
        $date   = Carbon::parse($data['reservation_date'], $tz)->startOfDay();
        $guests = (int)$data['guests_count'];

        $slots = $this->slotEngine->generateSlots($vendor, $date, $guests);

        $requestedTime   = $data['reservation_time'];
        $slotAvailable   = collect($slots)->first(fn ($s) => $s['time'] === $requestedTime && $s['available']);

        if (! $slotAvailable) {
            return response()->json([
                'message' => 'The selected time slot is not available.',
                'errors'  => ['reservation_time' => ['This time slot is not available.']],
            ], 422);
        }

        $initialStatus = $vendor->reservation_auto_confirm ? 'confirmed' : 'pending';

        $reservation = Reservation::create([
            'vendor_id'        => $vendor->id,
            'reference'        => Reservation::generateReference(),
            'customer_name'    => $data['customer_name'],
            'customer_phone'   => $data['customer_phone'],
            'customer_email'   => $data['customer_email'] ?? null,
            'guests_count'     => $guests,
            'reservation_date' => $data['reservation_date'],
            'reservation_time' => $data['reservation_time'],
            'special_request'  => $data['special_request'] ?? null,
            'status'           => $initialStatus,
            'source'           => 'booking',
        ]);

        $dateFormatted = $reservation->reservation_date->format('M j, Y');

        $this->notifications->notifyVendor($vendor->id, 'reservation_created', [
            'title'   => "New booking — {$reservation->customer_name}",
            'message' => "{$reservation->guests_count} guest(s) on {$dateFormatted} at {$reservation->reservation_time}",
            'data'    => [
                'reservation_id' => $reservation->id,
                'reference'      => $reservation->reference,
                'type'           => 'reservation_created',
            ],
        ]);

        return response()->json([
            'data' => [
                'reference'        => $reservation->reference,
                'status'           => $reservation->status,
                'reservation_date' => $reservation->reservation_date->toDateString(),
                'reservation_time' => $reservation->reservation_time,
                'auto_confirmed'   => $vendor->reservation_auto_confirm,
            ],
            'message' => 'Reservation created successfully.',
        ], 201);
    }

    private function resolveVendor(string $slug): ?Vendor
    {
        return Vendor::where('slug', $slug)->where('status', 'active')->first();
    }

    private function settingsPayload(Vendor $vendor): array
    {
        return [
            'reservations_enabled'           => $vendor->reservations_enabled,
            'auto_confirm'                   => $vendor->reservation_auto_confirm ?? false,
            'allow_cancellation'             => $vendor->reservation_allow_cancellation ?? true,
            'require_phone'                  => $vendor->reservation_require_phone ?? true,
            'require_email'                  => $vendor->reservation_require_email ?? false,
            'slot_interval'                  => $vendor->reservation_slot_interval ?? 30,
            'preparation_buffer'             => $vendor->reservation_preparation_buffer ?? 0,
            'lead_time_hours'                => $vendor->reservation_lead_time_hours ?? 1,
            'max_future_days'                => $vendor->reservation_max_future_days ?? 90,
        ];
    }
}
