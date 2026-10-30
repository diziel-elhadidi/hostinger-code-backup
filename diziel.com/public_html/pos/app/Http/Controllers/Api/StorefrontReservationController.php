<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\StoreReservationRequest;
use App\Models\Reservation;
use App\Models\Vendor;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;

class StorefrontReservationController extends Controller
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function store(StoreReservationRequest $request, string $vendorSlug): JsonResponse
    {
        $vendor = Vendor::where('slug', $vendorSlug)
            ->where('status', 'active')
            ->where('reservations_enabled', true)
            ->first();

        if (! $vendor) {
            return response()->json(['message' => 'Reservations are not available for this store.'], 404);
        }

        $data = $request->validated();

        $reservation = Reservation::create([
            'vendor_id'        => $vendor->id,
            'reference'        => Reservation::generateReference(),
            'customer_name'    => $data['customer_name'],
            'customer_phone'   => $data['customer_phone'],
            'customer_email'   => $data['customer_email'] ?? null,
            'guests_count'     => $data['guests_count'],
            'reservation_date' => $data['reservation_date'],
            'reservation_time' => $data['reservation_time'],
            'special_request'  => $data['special_request'] ?? null,
            'status'           => 'pending',
            'source'           => 'storefront',
        ]);

        $dateFormatted = $reservation->reservation_date->format('M j, Y');

        $this->notifications->notifyVendor($vendor->id, 'reservation_created', [
            'title'   => "New reservation — {$reservation->customer_name}",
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
            ],
            'message' => 'Reservation created successfully.',
        ], 201);
    }
}
