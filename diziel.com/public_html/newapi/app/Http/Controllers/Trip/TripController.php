<?php

namespace App\Http\Controllers\Trip;

use App\Enums\Trip\FareType;
use App\Exceptions\Trip\OfferNotFoundException;
use App\Exceptions\Trip\TripStateException;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Trip\AcceptDirectRequest;
use App\Http\Requests\Trip\AcceptOfferRequest;
use App\Http\Requests\Trip\CancelTripRequest;
use App\Http\Requests\Trip\CompleteTripRequest;
use App\Http\Requests\Trip\DeleteTripRequest;
use App\Http\Requests\Trip\StartTripRequest;
use App\Http\Requests\Trip\StoreTripRequest;
use App\Http\Requests\Trip\UpdateTripRequest;
use App\Http\Resources\Trip\TripCollection;
use App\Http\Resources\Trip\TripResource;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Services\Trip\TripService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

class TripController extends Controller
{
    public function __construct(
        private readonly TripService $tripService
    ) {}

    #[OA\Get(
        path: '/trips',
        summary: 'List trips (filtered by user role)',
        description: 'Retrieve a paginated list of trips filtered based on the authenticated user\'s role. Results are ordered by creation date (latest first). Regular users see only their own trips (filtered by user_id) with all relationships (user, accepted driver, accepted vehicle, offers). Drivers see trips where they are the accepted driver (filtered by accepted_driver_id) with all relationships. SuperAdmins see all trips with complete relationships and can apply additional filters using query parameters: status (pending, accepted, started, completed, cancelled), vehicle_type_id (integer ID of vehicle type), user_id, driver_id (filters by accepted_driver_id), pickup_address (partial match), and destination_address (partial match). Results are paginated with configurable page size.',
        tags: ['Trips'],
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
                name: 'page',
                in: 'query',
                description: 'Page number for pagination (default: 1)',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)
            ),
            new OA\Parameter(
                name: 'per_page',
                in: 'query',
                description: 'Number of items per page (default: 15)',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 15, minimum: 1, maximum: 100)
            ),
            new OA\Parameter(
                name: 'status',
                in: 'query',
                description: 'Filter by trip status (exact match). Only available for SuperAdmins. Valid values: pending, accepted, started, completed, cancelled.',
                required: false,
                schema: new OA\Schema(
                    type: 'string',
                    enum: ['pending', 'accepted', 'started', 'completed', 'cancelled'],
                    example: 'pending'
                )
            ),
            new OA\Parameter(
                name: 'vehicle_type_id',
                in: 'query',
                description: 'Filter by vehicle type ID (exact match). Only available for SuperAdmins.',
                required: false,
                schema: new OA\Schema(
                    type: 'integer',
                    example: 1
                )
            ),
            new OA\Parameter(
                name: 'user_id',
                in: 'query',
                description: 'Filter by user ID (exact match). Only available for SuperAdmins.',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)
            ),
            new OA\Parameter(
                name: 'driver_id',
                in: 'query',
                description: 'Filter by accepted driver ID (exact match). Only available for SuperAdmins. Filters trips where the driver with this ID is the accepted driver.',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)
            ),
            new OA\Parameter(
                name: 'pickup_address',
                in: 'query',
                description: 'Filter by pickup address (partial match, case-insensitive). Only available for SuperAdmins. Uses LIKE search, so partial addresses will match.',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'Main St', maxLength: 500)
            ),
            new OA\Parameter(
                name: 'destination_address',
                in: 'query',
                description: 'Filter by destination address (partial match, case-insensitive). Only available for SuperAdmins. Uses LIKE search, so partial addresses will match.',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'Oak Ave', maxLength: 500)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Trips retrieved successfully. Returns paginated collection with trips filtered by user role. Each trip includes relevant relationships based on the user type.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Trips retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            description: 'Paginated response containing trips array and pagination metadata',
                            properties: [
                                new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/Trip')),
                                new OA\Property(property: 'current_page', type: 'integer', example: 1),
                                new OA\Property(property: 'per_page', type: 'integer', example: 15),
                                new OA\Property(property: 'total', type: 'integer', example: 50),
                                new OA\Property(property: 'last_page', type: 'integer', example: 4),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
        ]
    )]
    public function index(Request $request): JsonResponse
    {
        $trips = $this->tripService->getTripsForUser($request->user());

        return ApiResponse::success(new TripCollection($trips), 'messages.trips_retrieved_successfully');
    }

    #[OA\Post(
        path: '/trips',
        summary: 'Create a new trip',
        description: <<<'DESC'
Create a new trip. **Users** and **TenantAdmins** (organization admins) can create trips.

**Organization/Company trips (من الداشبورد):**
- `allows_offers: false` → سعر ثابت، السائق يقبل مباشرة بدون عروض. يتطلب منظمة.
- `required_slots` → عدد السائقين (مثلاً 3 شاحنات).
- `exclusive_duration_minutes` → أولوية لسائقي الشركة (بالدقائق). لو حطيت المدة فقط، كل سائقي الشركة يتضافوا تلقائي. بعد انتهاء المدة تبعت لباقي السائقين.
- `exclusive_driver_ids` → اختياري: تحديد سائقين معينين. لو ما بعتوش مع المدة، كل سائقي الشركة ياخدوا الأولوية.

**Round trip (ذهاب وعودة):**
- `route_mode`: `round_trip` مع `round_trip_price` = سعر **الرحلة كاملة** ذهابًا وإيابًا. `base_price` يظل سعر **الاتجاه الواحد** (دهاب فقط).
- شروط: `pricing_type=fixed`، `required_slots=1`، و`round_trip_price` ≥ `base_price`.
- السائق عند العرض أو القبول يختار `fare_type`: `one_way` أو `round_trip` ويضع `offered_price` المطابق لسعر القائمة لتلك الدرجة.
- **دورة الحياة:** رحلة واحدة في النظام — `POST .../start` **مرة واحدة** (بداية التنفيذ، تشمل العقد كاملًا بما فيه العودة)، ثم loading → aging، و`POST .../complete` **مرة واحدة** بعد انتهاء الذهاب والعودة معًا (لا يوجد start/complete منفصل لساق العودة).

**Flow:** Trip created (pending) → TripCreated event → notifications → drivers see in GET /trips/available (or ?company_only=1 for رحلات الشركات).
DESC,
        tags: ['Trips'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar).',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar).',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['pickup_address', 'destination_address', 'vehicle_type_id', 'scheduled_at'],
                properties: [
                    new OA\Property(property: 'pickup_address', type: 'string', example: 'المصانع - المنطقة الصناعية', description: 'عنوان التحميل', maxLength: 500),
                    new OA\Property(property: 'pickup_lat', type: 'number', format: 'float', nullable: true, example: 30.0444, description: 'خط عرض نقطة التحميل', minimum: -90, maximum: 90),
                    new OA\Property(property: 'pickup_lng', type: 'number', format: 'float', nullable: true, example: 31.2357, description: 'خط طول نقطة التحميل', minimum: -180, maximum: 180),
                    new OA\Property(property: 'destination_address', type: 'string', example: 'ميناء الإسكندرية', description: 'عنوان الوجهة', maxLength: 500),
                    new OA\Property(property: 'destination_lat', type: 'number', format: 'float', nullable: true, example: 31.2001, description: 'خط عرض الوجهة', minimum: -90, maximum: 90),
                    new OA\Property(property: 'destination_lng', type: 'number', format: 'float', nullable: true, example: 29.9187, description: 'خط طول الوجهة', minimum: -180, maximum: 180),
                    new OA\Property(property: 'vehicle_type_id', type: 'integer', example: 1, description: 'نوع المركبة. من GET /vehicle-types/active'),
                    new OA\Property(property: 'base_price', type: 'number', format: 'float', example: 5000, description: 'سعر **الاتجاه الواحد** (ذهاب فقط) عند fixed. للرحلة المقسمة: الإجمالي قبل القسمة على required_slots.', minimum: 0),
                    new OA\Property(property: 'route_mode', type: 'string', enum: ['one_way', 'round_trip'], nullable: true, example: 'one_way', description: 'للذهاب والعودة: استخدم `round_trip` مع `round_trip_price`.'),
                    new OA\Property(property: 'round_trip_price', type: 'number', format: 'float', nullable: true, example: 8000, description: 'إجمالي ذهاب+عودة عندما `route_mode=round_trip`. يجب أن يكون ≥ base_price.', minimum: 0),
                    new OA\Property(property: 'pricing_type', type: 'string', enum: ['fixed', 'per_unit'], nullable: true, example: 'fixed', description: 'fixed = سعر ثابت. per_unit = سعر لكل وحدة وزن (ناولون).'),
                    new OA\Property(property: 'price_per_unit', type: 'number', format: 'float', nullable: true, example: 1000, description: 'السعر للوحدة. مطلوب مع pricing_type=per_unit.', minimum: 0),
                    new OA\Property(property: 'scheduled_at', type: 'string', format: 'date-time', example: '2025-03-26T08:00:00Z', description: 'تاريخ ووقت الرحلة (ISO 8601). لازم يكون مستقبلي.'),
                    new OA\Property(property: 'trip_title', type: 'string', nullable: true, maxLength: 255, description: 'عنوان الرحلة (اختياري)'),
                    new OA\Property(property: 'description', type: 'string', nullable: true, maxLength: 1000, description: 'وصف الرحلة'),
                    new OA\Property(property: 'notes', type: 'string', nullable: true, maxLength: 1000, description: 'ملاحظات للسائق'),
                    new OA\Property(property: 'weight', type: 'string', nullable: true, maxLength: 255, description: 'الوزن (نص)'),
                    new OA\Property(property: 'material', type: 'string', nullable: true, maxLength: 255, description: 'نوع البضاعة'),
                    new OA\Property(property: 'total_weight', type: 'number', format: 'float', nullable: true, example: 100, description: 'الوزن الكلي. مع required_slots: slot_capacity = total_weight/required_slots. مطلوب مع per_unit.'),
                    new OA\Property(property: 'required_slots', type: 'integer', nullable: true, example: 3, description: 'عدد السائقين. للشركة مع allows_offers=false: حدد كام سائق محتاج. مع total_weight: عدد الشاحنات.'),
                    new OA\Property(property: 'weight_unit_id', type: 'integer', nullable: true, example: 1, description: 'وحدة الوزن. من GET /weight-units/active'),
                    new OA\Property(property: 'accommodation_paid_by', type: 'string', enum: ['user', 'driver'], nullable: true, example: 'user', description: 'المبيت - من يدفع'),
                    new OA\Property(property: 'accommodation_amount', type: 'number', format: 'float', nullable: true, example: 500, description: 'المبيت - المبلغ', minimum: 0),
                    new OA\Property(property: 'tips_paid_by', type: 'string', enum: ['user', 'driver'], nullable: true, example: 'user', description: 'الإكراميات - من يدفع'),
                    new OA\Property(property: 'tips_amount', type: 'number', format: 'float', nullable: true, example: 100, description: 'الإكراميات - المبلغ', minimum: 0),
                    new OA\Property(property: 'road_expenses_paid_by', type: 'string', enum: ['user', 'driver'], nullable: true, example: 'driver', description: 'مصروفات الطريق - من يدفع'),
                    new OA\Property(property: 'road_expenses_amount', type: 'number', format: 'float', nullable: true, example: 200, description: 'مصروفات الطريق - المبلغ', minimum: 0),
                    new OA\Property(property: 'deposit_paid_by', type: 'string', enum: ['user', 'driver'], nullable: true, example: 'driver', description: 'التأمين/العربون - من يدفع'),
                    new OA\Property(property: 'deposit_amount', type: 'number', format: 'float', nullable: true, example: 500, description: 'التأمين/العربون - المبلغ', minimum: 0),
                    new OA\Property(property: 'allows_offers', type: 'boolean', nullable: true, default: true, description: 'false = رحلة شركة بسعر ثابت، السائق يقبل مباشرة بدون عروض. يتطلب مستخدم منظمة.'),
                    new OA\Property(property: 'exclusive_driver_ids', type: 'array', nullable: true, description: 'سائقي الشركة اللي ياخدوا أولوية. اختياري: لو حطيت exclusive_duration_minutes فقط، كل سائقي الشركة يتضافوا تلقائي.', items: new OA\Items(type: 'integer')),
                    new OA\Property(property: 'exclusive_duration_minutes', type: 'integer', nullable: true, example: 30, description: 'مدة الأولوية بالدقائق (1-1440). سائقي الشركة يشوفوا الرحلة أولاً، بعدها تبعت لباقي السائقين.', minimum: 1, maximum: 1440),
                ],
                example: [
                    'pickup_address' => 'المصانع - المنطقة الصناعية',
                    'destination_address' => 'ميناء الإسكندرية',
                    'vehicle_type_id' => 1,
                    'base_price' => 15000,
                    'scheduled_at' => '2025-03-26T08:00:00Z',
                    'allows_offers' => false,
                    'required_slots' => 3,
                    'exclusive_duration_minutes' => 30,
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Trip created successfully. Returns the created trip with status "pending" and all relationships loaded. TripCreated event has been dispatched.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Trip created successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Trip'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Only users (type: user) and TenantAdmins can create trips. Drivers and SuperAdmins cannot create trips.'),
            new OA\Response(response: 422, description: 'Validation error - Check required fields, date format, and value constraints'),
        ]
    )]
    public function store(StoreTripRequest $request): JsonResponse
    {
        $user = $request->user();
        $trip = $this->tripService->create([
            ...$request->validated(),
            'user_id' => $user->id,
            'organization_id' => $user->organization_id,
        ]);

        return ApiResponse::created(new TripResource($trip), 'messages.trip_created_successfully');
    }

    #[OA\Get(
        path: '/trips/{trip}',
        summary: 'Get trip details',
        description: 'Retrieve detailed information about a specific trip. Users can see their own trips, drivers can see trips they can offer on or have accepted, and admins can see all trips.',
        tags: ['Trips'],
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
                description: 'Trip retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Trip retrieved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Trip'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Trip not found'),
        ]
    )]
    public function show(Request $request, Trip $trip): JsonResponse
    {
        $user = $request->user();

        if (! $this->tripService->canUserViewTrip($trip, $user)) {
            return ApiResponse::forbidden('messages.not_authorized_view_trip');
        }

        $trip = $this->tripService->getById($trip->id);

        return ApiResponse::success(new TripResource($trip), 'messages.trip_retrieved_successfully');
    }

    #[OA\Put(
        path: '/trips/{trip}',
        summary: 'Update trip',
        description: 'Update trip details. Only the trip owner can update a trip, and only if it is in pending status. Round-trip fields (`route_mode`, `round_trip_price`) follow the same rules as create (fixed pricing, single slot when round_trip).',
        tags: ['Trips'],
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
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'pickup_address', type: 'string', nullable: true),
                    new OA\Property(property: 'pickup_lat', type: 'number', format: 'float', nullable: true),
                    new OA\Property(property: 'pickup_lng', type: 'number', format: 'float', nullable: true),
                    new OA\Property(property: 'destination_address', type: 'string', nullable: true),
                    new OA\Property(property: 'destination_lat', type: 'number', format: 'float', nullable: true),
                    new OA\Property(property: 'destination_lng', type: 'number', format: 'float', nullable: true),
                    new OA\Property(property: 'vehicle_type_id', type: 'integer', nullable: true, example: 1, description: 'Vehicle type ID. Must be an active vehicle type.'),
                    new OA\Property(property: 'base_price', type: 'number', format: 'float', nullable: true),
                    new OA\Property(property: 'route_mode', type: 'string', enum: ['one_way', 'round_trip'], nullable: true),
                    new OA\Property(property: 'round_trip_price', type: 'number', format: 'float', nullable: true, description: 'Bundle go+return; required when route_mode is round_trip'),
                    new OA\Property(property: 'scheduled_at', type: 'string', format: 'date-time', nullable: true),
                    new OA\Property(property: 'description', type: 'string', nullable: true),
                    new OA\Property(property: 'notes', type: 'string', nullable: true),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Trip updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Trip updated successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Trip'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Must be trip owner and trip must be pending'),
            new OA\Response(response: 404, description: 'Trip not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function update(UpdateTripRequest $request, Trip $trip): JsonResponse
    {
        $trip = $this->tripService->update($trip, $request->validated(), $request->user());

        return ApiResponse::success(new TripResource($trip), 'messages.trip_updated_successfully');
    }

    #[OA\Delete(
        path: '/trips/{trip}',
        summary: 'Delete a trip',
        description: 'Delete a trip. Only the trip owner can delete a trip, and only if it is in pending status.',
        tags: ['Trips'],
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
                response: 204,
                description: 'Trip deleted successfully'
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Must be trip owner'),
            new OA\Response(response: 404, description: 'Trip not found'),
            new OA\Response(response: 422, description: 'Only pending trips can be deleted'),
        ]
    )]
    public function destroy(DeleteTripRequest $request, Trip $trip): JsonResponse
    {
        $this->tripService->delete($trip);

        return ApiResponse::noContent();
    }

    #[OA\Post(
        path: '/trips/{trip}/accept-offer',
        summary: 'Accept a trip offer',
        description: 'Accept an offer for a trip. Only the trip owner can accept offers. **Single trips:** Accept one offer → trip status = accepted, other offers rejected, accepted_driver_id/vehicle_id set. **Split trips:** Accept multiple offers (one per slot) until required_slots filled → each acceptance creates a TripSegment; one driver = one slot. When all slots filled, trip status = accepted. For split trips, use segment start/complete routes. **Pricing:** The accepted offer\'s `fare_type` is saved on the trip as `selected_fare_type`; `final_price` comes from the offer when not already set (e.g. coupon). Payment gross for fees uses the tier (`one_way` = `base_price`, `round_trip` = `round_trip_price` when applicable).',
        tags: ['Trips'],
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
                description: 'Trip ID for which to accept an offer',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['offer_id'],
                properties: [
                    new OA\Property(property: 'offer_id', type: 'integer', example: 1, description: 'ID of the offer to accept. The offer must belong to this trip and be in pending status.'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Offer accepted successfully. Trip status is now "accepted" with accepted_driver_id and accepted_vehicle_id set. All other offers for this trip have been rejected. TripAccepted and TripOfferAccepted events have been dispatched.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Offer accepted successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Trip'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Only the trip owner can accept offers. Trip must be in pending status.'),
            new OA\Response(response: 404, description: 'Trip or offer not found - The specified trip or offer ID does not exist'),
            new OA\Response(response: 422, description: 'Validation error - Offer does not belong to this trip, trip is not in pending status, or offer is not in pending status'),
        ]
    )]
    public function acceptOffer(AcceptOfferRequest $request, Trip $trip): JsonResponse
    {
        $offer = TripOffer::findOrFail($request->validated()['offer_id']);

        try {
            $trip = $this->tripService->acceptOffer($trip, $offer, $request->user());

            return ApiResponse::success(new TripResource($trip), 'messages.offer_accepted_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error('messages.unable_to_accept_offer', null, 422);
        } catch (OfferNotFoundException $e) {
            return ApiResponse::error('messages.offer_not_belong_trip', null, 422);
        }
    }

    #[OA\Post(
        path: '/trips/{trip}/accept-direct',
        summary: 'Accept fixed-price trip directly (رحلات الشركات)',
        description: <<<'DESC'
للرحلات ذات السعر الثابت (`allows_offers=false`). السائق يقبل بالسعر المنشور للدرجة التي يختارها — بدون تفاوض بعرض منفصل. **Drivers only.**

- **single**: السعر الكلي = `base_price` عند `fare_type=one_way`، أو `round_trip_price` عند `fare_type=round_trip` (إن وُجدت).
- **split**: السعر لكل سائق = (إجمالي الدرجة المختارة) / `required_slots`.

جسم الطلب:
- `vehicle_id` (مطلوب)
- `fare_type` (اختياري): `one_way` (افتراضي) أو `round_trip` إذا الرحلة تسمح بباقة الذهاب والعودة.

المركبة يجب أن تكون verified و active وتطابق نوع الرحلة.
DESC,
        tags: ['Trips'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'trip', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 123), description: 'Trip ID'),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['vehicle_id'],
                properties: [
                    new OA\Property(property: 'vehicle_id', type: 'integer', example: 5, description: 'معرف المركبة (verified و active تابعة للسائق)'),
                    new OA\Property(property: 'fare_type', type: 'string', enum: ['one_way', 'round_trip'], nullable: true, example: 'round_trip', description: 'درجة السعر: ذهاب فقط أو ذهاب وعودة (إن كانت الرحلة round_trip ومعها round_trip_price)'),
                ],
                example: ['vehicle_id' => 5, 'fare_type' => 'round_trip']
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'تم قبول الرحلة بنجاح',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Offer accepted successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Trip'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - للسائقين فقط، ورحلات السعر الثابت فقط'),
            new OA\Response(response: 404, description: 'Trip not found'),
            new OA\Response(response: 422, description: 'Validation - المركبة غير صالحة أو الرحلة تقبل عروض'),
        ]
    )]
    public function acceptDirect(AcceptDirectRequest $request, Trip $trip): JsonResponse
    {
        try {
            $validated = $request->validated();
            $fareType = isset($validated['fare_type'])
                ? ($validated['fare_type'] instanceof FareType
                    ? $validated['fare_type']
                    : FareType::from($validated['fare_type']))
                : null;

            $trip = $this->tripService->acceptDirect(
                $trip,
                $request->user()->driver,
                $validated['vehicle_id'],
                $fareType
            );

            return ApiResponse::success(new TripResource($trip), 'messages.offer_accepted_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error($e->getMessage(), null, 422);
        }
    }

    #[OA\Post(
        path: '/trips/{trip}/start',
        summary: 'Start a trip',
        description: 'Start a trip that has been accepted. Both the trip owner and the accepted driver can start a trip. Requirements: (1) Trip must be in "accepted" status. (2) Payment requirements: For online payments (credit card, debit card, wallet), payment_status must be "paid". For cash payments, payment_status can be "pending" (payment will be completed when trip is completed). If payment_method is not set (null), it is treated as cash by default. When started: the trip status changes to "started", the started_at timestamp is recorded, the trip cache is cleared, and a TripStarted event is dispatched (triggering notifications and activity logging). This indicates the driver has arrived at the pickup location and the trip is in progress. The trip can then be completed or cancelled.

**Round trip (`route_mode=round_trip` / bundled go+return price):** There is still **one** trip record and **one** lifecycle. Call **start once** when execution begins (typically at pickup — covers the whole contracted journey including return). There is **no** second `start` for the return leg. Same as one-way for state transitions after that (loading → aging → complete).',
        tags: ['Trips'],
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
                description: 'Trip ID to start',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Trip started successfully. Trip status is now "started" with started_at timestamp set. TripStarted event has been dispatched.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Trip started successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Trip'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Must be the trip owner or the accepted driver for this trip'),
            new OA\Response(response: 404, description: 'Trip not found - The specified trip ID does not exist'),
            new OA\Response(response: 422, description: 'Trip cannot be started - Trip must be in "accepted" status and payment must be completed (for online payments) or payment method must be cash (for cash payments). Pending, started, completed, or cancelled trips cannot be started.'),
        ]
    )]
    public function start(StartTripRequest $request, Trip $trip): JsonResponse
    {
        $user = $request->user();

        try {
            $trip = $this->tripService->start($trip, $user);

            return ApiResponse::success(new TripResource($trip), 'messages.trip_started_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error('messages.trip_cannot_be_started', null, 422);
        }
    }

    #[OA\Post(
        path: '/trips/{trip}/move-to-loading',
        summary: 'Move trip to loading',
        description: 'Move a single trip from started to loading. Only the accepted driver can do this. In loading status, driver uploads policy_before photo. Not applicable to split trips (use segment endpoints).',
        tags: ['Trips'],
        security: [['session' => []]],
        parameters: [new OA\Parameter(name: 'trip', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1))],
        responses: [
            new OA\Response(response: 200, description: 'Trip moved to loading successfully'),
            new OA\Response(response: 422, description: 'Trip must be in started status; not for split trips'),
        ]
    )]
    public function moveToLoading(Request $request, Trip $trip): JsonResponse
    {
        if ($trip->isSplit()) {
            return ApiResponse::error('Use segment endpoints for split trips.', null, 422);
        }

        if (! $this->tripService->canUserViewTrip($trip, $request->user())) {
            return ApiResponse::forbidden('messages.not_authorized_view_trip');
        }

        try {
            $trip = $this->tripService->moveToLoading($trip, $request->user());

            return ApiResponse::success(new TripResource($trip), 'messages.trip_moved_to_loading_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error($e->getMessage(), null, 422);
        }
    }

    #[OA\Post(
        path: '/trips/{trip}/move-to-aging',
        summary: 'Move trip to aging',
        description: 'Move a single trip from loading to aging. Requires policy_before photo. Only the accepted driver can do this. In aging status, driver uploads policy_after photo. Not applicable to split trips.',
        tags: ['Trips'],
        security: [['session' => []]],
        parameters: [new OA\Parameter(name: 'trip', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1))],
        responses: [
            new OA\Response(response: 200, description: 'Trip moved to aging successfully'),
            new OA\Response(response: 422, description: 'Trip must be in loading status with policy_before uploaded'),
        ]
    )]
    public function moveToAging(Request $request, Trip $trip): JsonResponse
    {
        if ($trip->isSplit()) {
            return ApiResponse::error('Use segment endpoints for split trips.', null, 422);
        }

        if (! $this->tripService->canUserViewTrip($trip, $request->user())) {
            return ApiResponse::forbidden('messages.not_authorized_view_trip');
        }

        try {
            $trip = $this->tripService->moveToAging($trip, $request->user());

            return ApiResponse::success(new TripResource($trip), 'messages.trip_moved_to_aging_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error($e->getMessage(), null, 422);
        }
    }

    #[OA\Post(
        path: '/trips/{trip}/complete',
        summary: 'Complete a trip',
        description: 'Complete a single trip. Only the accepted driver can complete. Trip must be in "aging" status with policy_after photo uploaded. When completed: the trip status changes to "completed", the completed_at timestamp is recorded, the trip cache is cleared, and a TripCompleted event is dispatched. For split trips, use POST /trips/{trip}/segments/{segment}/complete instead.

**Round trip:** Call **complete once** after **both** directions (go and return) of the bundled trip are done and policy_after is satisfied — there is **no** separate `complete` API for "return only". `completed_at` marks full closure of that trip.',
        tags: ['Trips'],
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
                description: 'Trip ID to complete',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Trip completed successfully. Trip status is now "completed" with completed_at timestamp set. TripCompleted event has been dispatched, triggering statistics updates and notifications.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Trip completed successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Trip'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Only the accepted driver for this trip can complete it. Trip owner cannot complete trips.'),
            new OA\Response(response: 404, description: 'Trip not found - The specified trip ID does not exist'),
            new OA\Response(response: 422, description: 'Trip cannot be completed - Trip must be in aging status with policy_after uploaded. Use segment complete for split trips.'),
        ]
    )]
    public function complete(CompleteTripRequest $request, Trip $trip): JsonResponse
    {
        $user = $request->user();

        try {
            $trip = $this->tripService->complete($trip, $user);

            return ApiResponse::success(new TripResource($trip), 'messages.trip_completed_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error('messages.trip_cannot_be_completed', null, 422);
        }
    }

    #[OA\Post(
        path: '/trips/{trip}/cancel',
        summary: 'Cancel a trip',
        description: 'Cancel a trip. Both the trip owner and the accepted driver can cancel a trip. Trip can be cancelled if it is in "pending", "accepted", or "started" status. Completed trips cannot be cancelled. When cancelled: the trip status changes to "cancelled", the cancelled_at timestamp is recorded, the cancellation_reason is stored (if provided), the trip cache is cleared, and a TripCancelled event is dispatched (triggering notifications and activity logging). If the trip was accepted, the accepted driver and vehicle references remain but the trip is marked as cancelled. All pending offers for cancelled trips remain in the system but are no longer actionable.',
        tags: ['Trips'],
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
                description: 'Trip ID to cancel',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: false,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'cancellation_reason', type: 'string', nullable: true, maxLength: 1000, example: 'Driver unavailable', description: 'Optional reason for cancellation. Recommended for transparency and analytics.'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Trip cancelled successfully. Trip status is now "cancelled" with cancelled_at timestamp and cancellation_reason (if provided) set. TripCancelled event has been dispatched.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Trip cancelled successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Trip'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Must be the trip owner or the accepted driver for this trip'),
            new OA\Response(response: 404, description: 'Trip not found - The specified trip ID does not exist'),
            new OA\Response(response: 422, description: 'Trip cannot be cancelled - Trip must be in "pending", "accepted", or "started" status. Completed trips cannot be cancelled.'),
        ]
    )]
    public function cancel(CancelTripRequest $request, Trip $trip): JsonResponse
    {
        if (! $trip->canBeCancelled()) {
            return ApiResponse::error('messages.trip_cannot_be_cancelled', null, 422);
        }

        try {
            $trip = $this->tripService->cancel($trip, $request->user(), $request->validated()['cancellation_reason'] ?? null);

            return ApiResponse::success(new TripResource($trip), 'messages.trip_cancelled_successfully');
        } catch (TripStateException $e) {
            return ApiResponse::error('messages.trip_cannot_be_cancelled', null, 422);
        }
    }

    #[OA\Get(
        path: '/trips/available',
        operationId: 'getTripsAvailableForDriver',
        summary: 'Get available trips for driver',
        description: <<<'DESC'
Retrieve trips matching the driver's vehicle types. **Drivers only.**

**Tabs:**
- **الرحلات العادية** (default): `GET /trips/available` أو `?company_only=0` → رحلات الأفراد فقط (بدون رحلات الشركات). **سائقو الأسطول (تابعون لمنظمة):** تظهر هذه الرحلات فقط إذا كان للسائق `sees_consumer_trips=true` (يضبطه أدمن المنظمة عند إنشاء/تعديل السائق).
- **رحلات الشركات**: `GET /trips/available?company_only=1` → رحلات المنظمات فقط (لا يتأثر بخيار رحلات المستخدمين).

كل رحلة فيها `allows_offers` و `is_company_trip`. لو `allows_offers=false` السائق يستخدم POST /accept-direct بدل تقديم عرض.
DESC,
        tags: ['Trips'],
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
                name: 'page',
                in: 'query',
                description: 'Page number for pagination (default: 1)',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)
            ),
            new OA\Parameter(
                name: 'per_page',
                in: 'query',
                description: 'Number of items per page (default: 15). Ignored if limit is provided.',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 15, minimum: 1, maximum: 100)
            ),
            new OA\Parameter(
                name: 'limit',
                in: 'query',
                description: 'Alias for per_page. Takes precedence over per_page if both are provided.',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 50, minimum: 1, maximum: 100)
            ),
            new OA\Parameter(
                name: 'status',
                in: 'query',
                description: 'Filter by trip status. Supports comma-separated values (e.g., "pending,accepted"). If not provided, defaults to "pending" trips only. Only trips matching the driver\'s vehicle types are returned regardless of status filter.',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'pending', description: 'Comma-separated status values: pending,accepted,started,completed,cancelled')
            ),
            new OA\Parameter(
                name: 'company_only',
                in: 'query',
                description: '0 أو غير موجود = الرحلات العادية فقط (بدون رحلات الشركات). 1 = رحلات الشركات فقط (تاب رحلات الشركات).',
                required: false,
                schema: new OA\Schema(type: 'integer', enum: [0, 1], example: 0)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Available trips retrieved successfully. Returns paginated collection of trips matching the driver\'s vehicle types, filtered by status if provided. Each trip includes the driver\'s own offers pre-loaded.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Available trips retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            description: 'Paginated response containing trips array and pagination metadata',
                            properties: [
                                new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/Trip')),
                                new OA\Property(property: 'current_page', type: 'integer', example: 1),
                                new OA\Property(property: 'per_page', type: 'integer', example: 15),
                                new OA\Property(property: 'total', type: 'integer', example: 25),
                                new OA\Property(property: 'last_page', type: 'integer', example: 2),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Only users with driver role can access this endpoint. Regular users and SuperAdmins cannot access available trips.'),
        ]
    )]
    public function availableForDriver(Request $request): JsonResponse
    {
        $user = $request->user();

        // Ensure user is a driver
        if (! $user->isDriver() || ! $user->driver) {
            return ApiResponse::forbidden('messages.only_drivers_can_access_available_trips');
        }

        $statuses = $request->has('status') ? explode(',', $request->get('status')) : null;
        $companyOnly = (bool) $request->get('company_only', false);
        $trips = $this->tripService->getAvailableTripsForDriver($user->driver, $statuses, null, $companyOnly);

        return ApiResponse::success(
            TripResource::collection($trips),
            'messages.available_trips_retrieved_successfully'
        );
    }
}
