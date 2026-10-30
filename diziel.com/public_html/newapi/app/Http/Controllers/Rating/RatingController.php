<?php

namespace App\Http\Controllers\Rating;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Rating\StoreRatingRequest;
use App\Http\Resources\Rating\TripRatingCollection;
use App\Http\Resources\Rating\TripRatingResource;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\User;
use App\Services\Rating\RatingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Ratings', description: 'Trip rating and review endpoints')]
class RatingController extends Controller
{
    public function __construct(
        private readonly RatingService $ratingService
    ) {}

    #[OA\Post(
        path: '/trips/{trip}/ratings',
        summary: 'Submit a rating for a trip',
        description: 'Submit a rating and optional review for a completed trip. Single trips: user rates driver, driver rates user (one each). Split trips: user can rate each driver separately (rated_driver_id required); each driver can rate user once. Overall rating required (1-5); aspect ratings and review optional. Driver/user ratings recalculated automatically.',
        tags: ['Ratings'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'Accept-Language', in: 'header', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')),
            new OA\Parameter(name: 'locale', in: 'query', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')),
            new OA\Parameter(name: 'trip', in: 'path', required: true, description: 'Trip ID', schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(ref: '#/components/schemas/StoreRatingRequest')
        ),
        responses: [
            new OA\Response(response: 201, description: 'Rating submitted successfully', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string', example: 'Rating submitted successfully'),
                new OA\Property(property: 'data', ref: '#/components/schemas/TripRating'),
            ])),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - User must be trip creator or driver participant, trip must be completed'),
            new OA\Response(response: 404, description: 'Trip not found'),
            new OA\Response(response: 422, description: 'Validation error, trip not completed, already rated, or (split) rated_driver_id required/invalid'),
        ]
    )]
    public function store(StoreRatingRequest $request, Trip $trip): JsonResponse
    {
        $rating = $this->ratingService->submitRating([
            'trip_id' => $trip->id,
            'rated_by_user_id' => $request->user()->id,
            ...$request->validated(),
        ]);

        return ApiResponse::created(new TripRatingResource($rating), __('messages.rating_submitted_successfully'));
    }

    #[OA\Get(
        path: '/trips/{trip}/ratings',
        summary: 'Get all ratings for a trip',
        description: 'Retrieve all ratings submitted for a specific trip. Returns both user and driver ratings if they exist.',
        tags: ['Ratings'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'Accept-Language', in: 'header', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')),
            new OA\Parameter(name: 'locale', in: 'query', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')),
            new OA\Parameter(name: 'trip', in: 'path', required: true, description: 'Trip ID', schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Ratings retrieved successfully', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string', example: 'Ratings retrieved successfully'),
                new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/TripRating')),
            ])),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 404, description: 'Trip not found'),
        ]
    )]
    public function getTripRatings(Trip $trip): JsonResponse
    {
        $ratings = $this->ratingService->getRatingsForTrip($trip);

        return ApiResponse::success(TripRatingCollection::make($ratings), __('messages.ratings_retrieved_successfully'));
    }

    #[OA\Get(
        path: '/drivers/{driver}/ratings',
        summary: 'Get all ratings for a driver',
        description: 'Retrieve all ratings submitted for a specific driver across all trips.',
        tags: ['Ratings'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'Accept-Language', in: 'header', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')),
            new OA\Parameter(name: 'locale', in: 'query', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')),
            new OA\Parameter(name: 'driver', in: 'path', required: true, description: 'Driver ID', schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Ratings retrieved successfully', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string', example: 'Ratings retrieved successfully'),
                new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/TripRating')),
            ])),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 404, description: 'Driver not found'),
        ]
    )]
    public function getDriverRatings(Driver $driver): JsonResponse
    {
        $ratings = $this->ratingService->getRatingsForDriver($driver);

        return ApiResponse::success(TripRatingCollection::make($ratings), __('messages.ratings_retrieved_successfully'));
    }

    #[OA\Get(
        path: '/users/{user}/ratings',
        summary: 'Get all ratings for a user',
        description: 'Retrieve all ratings submitted for a specific user across all trips.',
        tags: ['Ratings'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'Accept-Language', in: 'header', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')),
            new OA\Parameter(name: 'locale', in: 'query', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')),
            new OA\Parameter(name: 'user', in: 'path', required: true, description: 'User ID', schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Ratings retrieved successfully', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string', example: 'Ratings retrieved successfully'),
                new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/TripRating')),
            ])),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 404, description: 'User not found'),
        ]
    )]
    public function getUserRatings(User $user): JsonResponse
    {
        $ratings = $this->ratingService->getRatingsForUser($user);

        return ApiResponse::success(TripRatingCollection::make($ratings), __('messages.ratings_retrieved_successfully'));
    }

    #[OA\Get(
        path: '/trips/{trip}/can-rate',
        summary: 'Check if user can rate a trip',
        description: 'Check if user can submit at least one rating. Single: one per participant. Split: creator rates each driver; driver rates user once. True when trip completed, user is participant, entity not yet rated.',
        tags: ['Ratings'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'Accept-Language', in: 'header', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')),
            new OA\Parameter(name: 'locale', in: 'query', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')),
            new OA\Parameter(name: 'trip', in: 'path', required: true, description: 'Trip ID', schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Can rate status retrieved', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string', example: 'Can rate status retrieved'),
                new OA\Property(property: 'data', type: 'object', properties: [
                    new OA\Property(property: 'can_rate', type: 'boolean', example: true),
                ]),
            ])),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 404, description: 'Trip not found'),
        ]
    )]
    public function canRate(Request $request, Trip $trip): JsonResponse
    {
        $canRate = $this->ratingService->canUserRateTrip($request->user(), $trip);

        return ApiResponse::success(['can_rate' => $canRate], __('messages.can_rate_status_retrieved'));
    }
}

