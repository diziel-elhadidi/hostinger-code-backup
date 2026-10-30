<?php

namespace App\Http\Controllers\Trip;

use App\Exceptions\Trip\TripStateException;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Resources\Trip\TripSegmentResource;
use App\Models\Trip;
use App\Services\Trip\TripService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

class SegmentController extends Controller
{
    public function __construct(
        private readonly TripService $tripService
    ) {}

    #[OA\Get(
        path: '/trips/{trip}/segments',
        summary: 'List segments for a split trip',
        description: 'Retrieve all segments for a split shipment trip. Only available for trips with trip_type=split (created with total_weight and slot_capacity). Trip owner, drivers with assigned segments, or super admin can view. Each segment represents one driver/vehicle slot.',
        tags: ['Trip Segments'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar)',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference',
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
                description: 'Segments retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Retrieved successfully'),
                        new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/TripSegment')),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Not authorized to view this trip'),
            new OA\Response(response: 422, description: 'Segments only available for split trips'),
        ]
    )]
    public function index(Request $request, Trip $trip): JsonResponse
    {
        if (! $this->tripService->canUserViewTrip($trip, $request->user())) {
            return ApiResponse::forbidden('messages.not_authorized_view_trip');
        }

        if (! $trip->isSplit()) {
            return ApiResponse::error('Segments are only available for split trips.', null, 422);
        }

        $segments = $this->tripService->getSegments($trip);

        return ApiResponse::success(TripSegmentResource::collection($segments), 'messages.retrieved_successfully');
    }

    #[OA\Post(
        path: '/trips/{trip}/segments/{tripSegment}/start',
        summary: 'Start a segment',
        description: 'Start a trip segment (split shipments only). Only the driver assigned to this segment can start it. Any driver can start their segment at any time (no order required). Only this segment becomes "started"; the trip stays "accepted" until all segments are completed. Display each driver state from segments[].status.',
        tags: ['Trip Segments'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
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
                name: 'tripSegment',
                in: 'path',
                required: true,
                description: 'Segment ID to start',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Segment started successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Segment started successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/TripSegment'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Not authorized - only the assigned driver can start this segment'),
            new OA\Response(response: 422, description: 'Segment cannot be started - may already be started/completed or not a split trip'),
        ]
    )]
    public function start(Request $request, Trip $trip, \App\Models\TripSegment $tripSegment): JsonResponse
    {
        if ($tripSegment->trip_id !== $trip->id) {
            return ApiResponse::error('Segment does not belong to this trip.', null, 422);
        }

        if (! $this->tripService->canUserViewTrip($trip, $request->user())) {
            return ApiResponse::forbidden('messages.not_authorized_view_trip');
        }

        try {
            $segment = $this->tripService->startSegment($tripSegment, $request->user());

            return ApiResponse::success(new TripSegmentResource($segment), 'messages.segment_started_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error($e->getMessage(), null, 422);
        }
    }

    #[OA\Post(
        path: '/trips/{trip}/segments/{tripSegment}/move-to-loading',
        summary: 'Move segment to loading',
        description: 'Move a trip segment from started to loading (split shipments only). Only the assigned driver can do this. In loading status, driver uploads policy_before photo.',
        tags: ['Trip Segments'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'trip', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1)),
            new OA\Parameter(name: 'tripSegment', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Segment moved to loading successfully'),
            new OA\Response(response: 422, description: 'Segment must be in started status'),
        ]
    )]
    public function moveToLoading(Request $request, Trip $trip, \App\Models\TripSegment $tripSegment): JsonResponse
    {
        if ($tripSegment->trip_id !== $trip->id) {
            return ApiResponse::error('Segment does not belong to this trip.', null, 422);
        }

        if (! $this->tripService->canUserViewTrip($trip, $request->user())) {
            return ApiResponse::forbidden('messages.not_authorized_view_trip');
        }

        try {
            $segment = $this->tripService->moveSegmentToLoading($tripSegment, $request->user());

            return ApiResponse::success(new TripSegmentResource($segment), 'messages.segment_moved_to_loading_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error($e->getMessage(), null, 422);
        }
    }

    #[OA\Post(
        path: '/trips/{trip}/segments/{tripSegment}/move-to-aging',
        summary: 'Move segment to aging',
        description: 'Move a trip segment from loading to aging (split shipments only). Requires policy_before photo. Only the assigned driver can do this. In aging status, driver uploads policy_after photo.',
        tags: ['Trip Segments'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'trip', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1)),
            new OA\Parameter(name: 'tripSegment', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Segment moved to aging successfully'),
            new OA\Response(response: 422, description: 'Segment must be in loading status with policy_before uploaded'),
        ]
    )]
    public function moveToAging(Request $request, Trip $trip, \App\Models\TripSegment $tripSegment): JsonResponse
    {
        if ($tripSegment->trip_id !== $trip->id) {
            return ApiResponse::error('Segment does not belong to this trip.', null, 422);
        }

        if (! $this->tripService->canUserViewTrip($trip, $request->user())) {
            return ApiResponse::forbidden('messages.not_authorized_view_trip');
        }

        try {
            $segment = $this->tripService->moveSegmentToAging($tripSegment, $request->user());

            return ApiResponse::success(new TripSegmentResource($segment), 'messages.segment_moved_to_aging_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error($e->getMessage(), null, 422);
        }
    }

    #[OA\Post(
        path: '/trips/{trip}/segments/{tripSegment}/complete',
        summary: 'Complete a segment',
        description: 'Complete a trip segment (split shipments only). Only the assigned driver can complete. Segment must be in "aging" status with policy_after photo uploaded. When all segments are completed, the trip status changes to "completed".',
        tags: ['Trip Segments'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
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
                name: 'tripSegment',
                in: 'path',
                required: true,
                description: 'Segment ID to complete',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Segment completed successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Segment completed successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/TripSegment'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Not authorized - only the assigned driver can complete this segment'),
            new OA\Response(response: 422, description: 'Segment cannot be completed - must be in aging status with policy_after uploaded'),
        ]
    )]
    public function complete(Request $request, Trip $trip, \App\Models\TripSegment $tripSegment): JsonResponse
    {
        if ($tripSegment->trip_id !== $trip->id) {
            return ApiResponse::error('Segment does not belong to this trip.', null, 422);
        }

        if (! $this->tripService->canUserViewTrip($trip, $request->user())) {
            return ApiResponse::forbidden('messages.not_authorized_view_trip');
        }

        try {
            $segment = $this->tripService->completeSegment($tripSegment, $request->user());

            return ApiResponse::success(new TripSegmentResource($segment), 'messages.segment_completed_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error($e->getMessage(), null, 422);
        }
    }
}
