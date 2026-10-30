<?php

namespace App\Http\Controllers\Trip;

use App\Exceptions\Trip\OfferNotFoundException;
use App\Exceptions\Trip\OfferStateException;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Trip\DeleteTripOfferRequest;
use App\Http\Requests\Trip\StoreTripOfferRequest;
use App\Http\Requests\Trip\UpdateTripOfferRequest;
use App\Http\Requests\Trip\WithdrawTripOfferRequest;
use App\Http\Resources\Trip\TripOfferResource;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Services\Trip\TripOfferService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

class TripOfferController extends Controller
{
    public function __construct(
        private readonly TripOfferService $offerService
    ) {}
    #[OA\Get(
        path: '/trips/{trip}/offers',
        summary: 'List offers for a trip',
        description: 'Retrieve all offers for a specific trip. Only the trip owner, accepted driver, or super admin can view offers.',
        tags: ['Trip Offers'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'trip',
                in: 'path',
                required: true,
                description: 'Trip ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Offers retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Offers retrieved successfully'),
                        new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/TripOffer')),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only trip owner, accepted driver, or admin can view offers'),
            new OA\Response(response: 404, description: 'Trip not found'),
        ]
    )]
    public function index(Request $request, Trip $trip): JsonResponse
    {
        $user = $request->user();

        if (!$this->offerService->canUserViewOffers($trip, $user)) {
            return ApiResponse::forbidden('messages.not_authorized_view_offers');
        }

        $offers = $this->offerService->getOffersForTrip($trip);

        return ApiResponse::success(TripOfferResource::collection($offers), 'messages.offers_retrieved_successfully');
    }

    #[OA\Post(
        path: '/trips/{trip}/offers',
        summary: 'Create a trip offer',
        description: 'Create a new offer for a trip. Only drivers can create offers for pending trips matching their vehicle type. Duplicate pending offers per driver are rejected (422). **Matching list price** uses the driver\'s `fare_type`: compare `offered_price` to the trip\'s list price for that tier — `one_way` → owner `base_price` (single) or `base_price/required_slots` (split); `round_trip` → `round_trip_price` or its per-slot share when the trip publishes a round-trip bundle. Exact match ⇒ approval message. Optional body field `fare_type` defaults to `one_way`. Vehicle must be verified, active, and owned by the driver.',
        tags: ['Trip Offers'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'trip',
                in: 'path',
                required: true,
                description: 'Trip ID for which to create an offer',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['offered_price', 'vehicle_id'],
                properties: [
                    new OA\Property(property: 'offered_price', type: 'number', format: 'float', example: 50.00, description: 'Offer amount for the selected fare tier (whole trip for single driver; per-slot for split).', minimum: 0),
                    new OA\Property(property: 'fare_type', type: 'string', enum: ['one_way', 'round_trip'], nullable: true, example: 'one_way', description: '`round_trip` only when trip has `route_mode=round_trip` and `round_trip_price`. Defaults to `one_way`.'),
                    new OA\Property(property: 'vehicle_id', type: 'integer', example: 1, description: 'ID of the vehicle to use for the trip. Must belong to the authenticated driver and be verified and active.'),
                    new OA\Property(property: 'notes', type: 'string', nullable: true, maxLength: 1000, example: 'I can pick you up 10 minutes early', description: 'Optional notes to the trip owner'),
                    new OA\Property(property: 'accommodation_paid_by', type: 'string', enum: ['user', 'driver'], nullable: true, description: 'المبيت - Who pays: user or driver.'),
                    new OA\Property(property: 'accommodation_amount', type: 'number', format: 'float', nullable: true, minimum: 0, description: 'المبيت - Amount.'),
                    new OA\Property(property: 'tips_paid_by', type: 'string', enum: ['user', 'driver'], nullable: true, description: 'الإكراميات - Who pays: user or driver.'),
                    new OA\Property(property: 'tips_amount', type: 'number', format: 'float', nullable: true, minimum: 0, description: 'الإكراميات - Amount.'),
                    new OA\Property(property: 'road_expenses_paid_by', type: 'string', enum: ['user', 'driver'], nullable: true, description: 'مصروفات الطريق - Who pays: user or driver.'),
                    new OA\Property(property: 'road_expenses_amount', type: 'number', format: 'float', nullable: true, minimum: 0, description: 'مصروفات الطريق - Amount.'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Offer created (pending). If offered_price matches the list price for the chosen fare_type, response message indicates approval-at-list-price. TripOfferCreated is dispatched.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Offer created successfully', description: 'Or "approved at list price" when offered_price matches the tier list price.'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/TripOffer'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Only active verified drivers can create offers. Trip must be in pending status and match driver\'s vehicle types.'),
            new OA\Response(response: 404, description: 'Trip not found - The specified trip ID does not exist'),
            new OA\Response(response: 422, description: 'Validation error - Driver already has a pending offer for this trip (must update or withdraw existing offer first), invalid vehicle_id, or trip is not in pending status'),
        ]
    )]
    public function store(StoreTripOfferRequest $request, Trip $trip): JsonResponse
    {
        $user = $request->user();
        $driver = $user->driver;

        try {
            $offer = $this->offerService->create($trip, $driver, $request->validated());

            $isApproval = $this->offerService->isApproval($trip, $offer);

            $message = $isApproval 
                ? 'messages.offer_approved_base_price'
                : 'messages.offer_created_successfully';

            return ApiResponse::created(new TripOfferResource($offer), $message);
        } catch (OfferStateException $e) {
            return ApiResponse::error('messages.already_pending_offer', null, 422);
        }
    }

    #[OA\Get(
        path: '/trips/{trip}/offers/{offer}',
        summary: 'Get offer details',
        description: 'Retrieve detailed information about a specific trip offer.',
        tags: ['Trip Offers'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'trip',
                in: 'path',
                required: true,
                description: 'Trip ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'offer',
                in: 'path',
                required: true,
                description: 'Offer ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Offer retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Offer retrieved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/TripOffer'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 404, description: 'Trip or offer not found'),
            new OA\Response(response: 422, description: 'Offer does not belong to this trip'),
        ]
    )]
    public function show(Trip $trip, TripOffer $offer): JsonResponse
    {
        if (!$this->offerService->belongsToTrip($offer, $trip)) {
            return ApiResponse::error('messages.offer_not_belong_trip', null, 422);
        }

        $offer = $this->offerService->getById($offer->id);

        return ApiResponse::success(new TripOfferResource($offer), 'messages.offer_retrieved_successfully');
    }

    #[OA\Put(
        path: '/trips/{trip}/offers/{offer}',
        summary: 'Update an offer',
        description: 'Update a pending offer (driver owner only). `offered_price`, `fare_type`, and `notes` can change. List-price approval uses the same tier rules as create. Invalid `fare_type` for the trip returns 422.',
        tags: ['Trip Offers'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'trip',
                in: 'path',
                required: true,
                description: 'Trip ID to which the offer belongs',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'offer',
                in: 'path',
                required: true,
                description: 'Offer ID to update',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'offered_price', type: 'number', format: 'float', nullable: true, example: 80.00, description: 'Updated amount for the current or new fare tier.', minimum: 0),
                    new OA\Property(property: 'fare_type', type: 'string', enum: ['one_way', 'round_trip'], nullable: true, description: 'Switch tier between one-way and round-trip bundle when the trip supports both.'),
                    new OA\Property(property: 'notes', type: 'string', nullable: true, maxLength: 1000, description: 'Updated notes to the trip owner'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Offer updated successfully. Returns the updated offer with all relationships loaded.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Offer updated successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/TripOffer'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Only the driver who created the offer can update it. Offer must be in pending status.'),
            new OA\Response(response: 404, description: 'Trip or offer not found - The specified trip or offer ID does not exist'),
            new OA\Response(response: 422, description: 'Validation error - Offer does not belong to this trip, offer is not in pending status, or invalid field values'),
        ]
    )]
    public function update(UpdateTripOfferRequest $request, Trip $trip, TripOffer $offer): JsonResponse
    {
        try {
            $offer = $this->offerService->update($offer, $request->only(['offered_price', 'fare_type', 'notes']));
        } catch (OfferStateException $e) {
            return ApiResponse::error($e->getMessage(), null, 422);
        }

        return ApiResponse::success(new TripOfferResource($offer), 'messages.offer_updated_successfully');
    }

    #[OA\Delete(
        path: '/trips/{trip}/offers/{offer}',
        summary: 'Withdraw an offer',
        description: 'Withdraw a trip offer. Only the driver who created the offer can withdraw it, and only if it is in pending status.',
        tags: ['Trip Offers'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'trip',
                in: 'path',
                required: true,
                description: 'Trip ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'offer',
                in: 'path',
                required: true,
                description: 'Offer ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 204,
                description: 'Offer withdrawn successfully'
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only offer owner can withdraw'),
            new OA\Response(response: 404, description: 'Trip or offer not found'),
            new OA\Response(response: 422, description: 'Only pending offers can be withdrawn'),
        ]
    )]
    public function destroy(DeleteTripOfferRequest $request, Trip $trip, TripOffer $offer): JsonResponse
    {
        $user = $request->user();

        try {
            $this->offerService->withdraw($offer, $user);

            return ApiResponse::noContent();
        } catch (OfferStateException $e) {
            return ApiResponse::error('messages.unable_to_withdraw_offer', null, 422);
        }
    }

    #[OA\Post(
        path: '/trips/{trip}/offers/{offer}/withdraw',
        summary: 'Withdraw a trip offer',
        description: 'Semantically withdraw a trip offer. This endpoint is preferred over DELETE as it explicitly indicates the driver is withdrawing their offer. Only the driver who created the offer can withdraw it, and only if it is in "pending" status. When withdrawn: the offer status changes to "withdrawn", a TripOfferRejected event is dispatched with reason "withdrawn" (triggering notifications), and the driver can then create a new offer for the same trip if desired. The offer must belong to the specified trip. This operation validates offer ownership and state before proceeding.',
        tags: ['Trip Offers'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'trip',
                in: 'path',
                required: true,
                description: 'Trip ID to which the offer belongs',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'offer',
                in: 'path',
                required: true,
                description: 'Offer ID to withdraw',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Offer withdrawn successfully. Offer status is now "withdrawn". TripOfferRejected event has been dispatched. Driver can create a new offer for this trip if desired.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Offer withdrawn successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/TripOffer'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Only the driver who created the offer can withdraw it'),
            new OA\Response(response: 404, description: 'Trip or offer not found - The specified trip or offer ID does not exist'),
            new OA\Response(response: 422, description: 'Offer cannot be withdrawn - Offer must be in "pending" status. Accepted, rejected, or already withdrawn offers cannot be withdrawn. Also returns 422 if offer does not belong to the specified trip.'),
        ]
    )]
    public function withdraw(WithdrawTripOfferRequest $request, Trip $trip, TripOffer $offer): JsonResponse
    {
        // Verify offer belongs to trip
        if (!$this->offerService->belongsToTrip($offer, $trip)) {
            return ApiResponse::error('messages.offer_not_belong_trip', null, 422);
        }

        $user = $request->user();

        try {
            $this->offerService->withdraw($offer, $user);

            return ApiResponse::success(
                new TripOfferResource($offer->fresh()),
                'messages.offer_withdrawn_successfully'
            );
        } catch (OfferStateException $e) {
            return ApiResponse::error('messages.unable_to_withdraw_offer', null, 422);
        }
    }
}

