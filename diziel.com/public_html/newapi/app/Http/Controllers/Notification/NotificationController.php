<?php

namespace App\Http\Controllers\Notification;

use App\Enums\UserType;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Notification\SendNotificationRequest;
use App\Http\Resources\Notification\NotificationCollection;
use App\Http\Resources\Notification\NotificationResource;
use App\Http\Resources\Notification\UserNotificationResource;
use App\Models\Driver;
use App\Models\Notification as NotificationModel;
use App\Models\NotificationRecipient;
use App\Models\User;
use App\Services\Notification\FcmService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use OpenApi\Attributes as OA;

class NotificationController extends Controller
{
    public function __construct(
        private readonly FcmService $fcmService
    ) {}

    #[OA\Post(
        path: '/admin/notifications/send',
        summary: 'Send notification to users or drivers',
        description: 'Send FCM push notification to a specific user, driver, all users, or all drivers. This endpoint is only accessible by super admins. The notification can include custom data payload for handling in the mobile app.',
        tags: ['Notifications'],
        security: [['sanctum' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['title', 'body', 'target_type'],
                properties: [
                    new OA\Property(property: 'title', type: 'string', example: 'New Update', description: 'Notification title'),
                    new OA\Property(property: 'body', type: 'string', example: 'You have a new message', description: 'Notification body text'),
                    new OA\Property(
                        property: 'target_type',
                        type: 'string',
                        enum: ['user', 'driver', 'all_users', 'all_drivers'],
                        example: 'user',
                        description: 'Target type: user (single user), driver (single driver), all_users (all users), all_drivers (all drivers)'
                    ),
                    new OA\Property(property: 'user_id', type: 'integer', nullable: true, example: 1, description: 'Required when target_type is "user"'),
                    new OA\Property(property: 'driver_id', type: 'integer', nullable: true, example: 1, description: 'Required when target_type is "driver"'),
                    new OA\Property(
                        property: 'data',
                        type: 'object',
                        nullable: true,
                        example: ['type' => 'custom', 'action' => 'open_screen'],
                        description: 'Additional data payload for the notification'
                    ),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Notification sent successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Notification sent successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'sent_count', type: 'integer', example: 5, description: 'Number of notifications sent successfully'),
                                new OA\Property(property: 'total_count', type: 'integer', example: 5, description: 'Total number of targets'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only super admins can send notifications'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function send(SendNotificationRequest $request): JsonResponse
    {
        $targetType = $request->target_type;
        $title = $request->title;
        $body = $request->body;
        $data = $request->data ?? [];
        $sentBy = $request->user();
        $organizationId = $sentBy->organizationScopeId();

        $sentCount = 0;
        $totalCount = 0;
        $recipients = [];

        return DB::transaction(function () use ($targetType, $title, $body, $data, $sentBy, $request, $organizationId, &$sentCount, &$totalCount, &$recipients) {
            // Collect recipients based on target type
            switch ($targetType) {
                case 'user':
                    $user = User::find($request->user_id);
                    if (! $user) {
                        return ApiResponse::notFound('User not found');
                    }

                    if ($organizationId !== null && (int) $user->organization_id !== (int) $organizationId) {
                        return ApiResponse::forbidden();
                    }

                    if (! $user->fcm_token) {
                        return ApiResponse::error('User does not have an FCM token', null, 400);
                    }

                    $totalCount = 1;
                    $recipients = [$user];
                    break;

                case 'driver':
                    $driver = Driver::with('user')->find($request->driver_id);
                    if (! $driver || ! $driver->user) {
                        return ApiResponse::notFound('Driver not found');
                    }

                    if ($organizationId !== null && (int) $driver->organization_id !== (int) $organizationId) {
                        return ApiResponse::forbidden();
                    }

                    if (! $driver->user->fcm_token) {
                        return ApiResponse::error('Driver does not have an FCM token', null, 400);
                    }

                    $totalCount = 1;
                    $recipients = [$driver->user];
                    break;

                case 'all_users':
                    $usersQuery = User::query()
                        ->where('type', UserType::User)
                        ->whereNotNull('fcm_token');
                    if ($organizationId !== null) {
                        $usersQuery->where('organization_id', $organizationId);
                    }
                    $users = $usersQuery->get();

                    $totalCount = $users->count();
                    $recipients = $users->all();
                    break;

                case 'all_drivers':
                    $driversQuery = Driver::query()
                        ->with('user')
                        ->whereHas('user', function ($query) {
                            $query->whereNotNull('fcm_token');
                        });
                    if ($organizationId !== null) {
                        $driversQuery->where('organization_id', $organizationId);
                    }
                    $drivers = $driversQuery->get()
                        ->map(fn ($driver) => $driver->user)
                        ->filter(fn ($user) => $user !== null)
                        ->values();

                    $totalCount = $drivers->count();
                    $recipients = $drivers->all();
                    break;
            }

            // Save notification to database first
            $notification = NotificationModel::create([
                'organization_id' => $organizationId,
                'title' => $title,
                'body' => $body,
                'target_type' => $targetType,
                'target_user_id' => $request->user_id ?? null,
                'target_driver_id' => $request->driver_id ?? null,
                'sent_count' => 0, // Will be updated after sending
                'total_count' => $totalCount,
                'data' => $data,
                'sent_by' => $sentBy->id,
                'sent_at' => now(),
            ]);

            // Send notifications and save recipients with individual tracking
            foreach ($recipients as $recipient) {
                $sentSuccessfully = $this->fcmService->sendToUser($recipient, $title, $body, $data);

                NotificationRecipient::create([
                    'notification_id' => $notification->id,
                    'user_id' => $recipient->id,
                    'sent_successfully' => $sentSuccessfully,
                    'sent_at' => $sentSuccessfully ? now() : null,
                ]);

                if ($sentSuccessfully) {
                    $sentCount++;
                }
            }

            // Update notification with actual sent count
            $notification->update(['sent_count' => $sentCount]);

            return ApiResponse::success(
                new NotificationResource($notification->load(['sender', 'targetUser', 'targetDriver', 'recipients.user'])),
                'Notification sent successfully'
            );
        });
    }

    #[OA\Post(
        path: '/admin/notifications/test',
        summary: 'Test notification (send to current user)',
        description: 'Send a test FCM notification to the currently authenticated admin user. Useful for testing the notification system.',
        tags: ['Notifications'],
        security: [['sanctum' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['title', 'body'],
                properties: [
                    new OA\Property(property: 'title', type: 'string', example: 'Test Notification', description: 'Notification title'),
                    new OA\Property(property: 'body', type: 'string', example: 'This is a test notification', description: 'Notification body text'),
                    new OA\Property(
                        property: 'data',
                        type: 'object',
                        nullable: true,
                        example: ['type' => 'test'],
                        description: 'Additional data payload'
                    ),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Test notification sent successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Test notification sent successfully'),
                    ]
                )
            ),
            new OA\Response(response: 400, description: 'User does not have an FCM token'),
            new OA\Response(response: 401, description: 'Unauthenticated'),
        ]
    )]
    public function test(\Illuminate\Http\Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user->fcm_token) {
            return ApiResponse::error('You do not have an FCM token. Please update your FCM token first.', null, 400);
        }

        $title = $request->input('title', 'Test Notification');
        $body = $request->input('body', 'This is a test notification');
        $data = $request->input('data', ['type' => 'test']);

        $sent = $this->fcmService->sendToUser($user, $title, $body, $data);

        if ($sent) {
            return ApiResponse::success(null, 'Test notification sent successfully');
        }

        return ApiResponse::error('Failed to send test notification', null, 500);
    }

    #[OA\Get(
        path: '/admin/notifications',
        summary: 'Get all notifications',
        description: 'Retrieve a paginated list of all sent notifications. Only SuperAdmins can access this endpoint. Results are ordered by creation date (latest first). Supports filtering by target_type and date range.',
        tags: ['Notifications'],
        security: [['sanctum' => []]],
        parameters: [
            new OA\Parameter(
                name: 'page',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'limit',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 15)
            ),
            new OA\Parameter(
                name: 'target_type',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['user', 'driver', 'all_users', 'all_drivers'])
            ),
            new OA\Parameter(
                name: 'date_from',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'string', format: 'date', example: '2026-01-01')
            ),
            new OA\Parameter(
                name: 'date_to',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'string', format: 'date', example: '2026-01-31')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Notifications retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Notifications retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/Notification')),
                                new OA\Property(property: 'current_page', type: 'integer', example: 1),
                                new OA\Property(property: 'per_page', type: 'integer', example: 15),
                                new OA\Property(property: 'total', type: 'integer', example: 50),
                                new OA\Property(property: 'last_page', type: 'integer', example: 4),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only super admins can access'),
        ]
    )]
    public function index(Request $request): JsonResponse
    {
        $perPage = $request->get('limit', 15);
        $query = NotificationModel::with(['sender', 'targetUser', 'targetDriver'])
            ->latest();

        $organizationId = $request->user()?->organizationScopeId();
        if ($organizationId !== null) {
            $query->forOrganizationOrPlatform($organizationId);
        }

        // Filter by target_type
        if ($request->has('target_type')) {
            $query->where('target_type', $request->target_type);
        }

        // Filter by date range
        if ($request->has('date_from')) {
            $query->whereDate('created_at', '>=', $request->date_from);
        }

        if ($request->has('date_to')) {
            $query->whereDate('created_at', '<=', $request->date_to);
        }

        $notifications = $query->paginate((int) $perPage);

        return ApiResponse::success(
            new NotificationCollection($notifications),
            'Notifications retrieved successfully'
        );
    }

    #[OA\Get(
        path: '/admin/notifications/{id}',
        summary: 'Get notification details',
        description: 'Retrieve detailed information about a specific notification including all recipients and their delivery status.',
        tags: ['Notifications'],
        security: [['sanctum' => []]],
        parameters: [
            new OA\Parameter(
                name: 'id',
                in: 'path',
                required: true,
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Notification retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Notification retrieved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Notification'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only super admins can access'),
            new OA\Response(response: 404, description: 'Notification not found'),
        ]
    )]
    public function show(Request $request, NotificationModel $notification): JsonResponse
    {
        $user = $request->user();
        $organizationId = $user?->organizationScopeId();
        if ($organizationId !== null) {
            if ($notification->organization_id === null || (int) $notification->organization_id !== (int) $organizationId) {
                return ApiResponse::forbidden();
            }
        }

        $notification->load(['sender', 'targetUser', 'targetDriver', 'recipients.user']);

        return ApiResponse::success(
            new NotificationResource($notification),
            'Notification retrieved successfully'
        );
    }

    #[OA\Get(
        path: '/notifications',
        summary: 'Get user notifications',
        description: 'Retrieve a paginated list of all notifications received by the currently authenticated user. Notifications are ordered by creation date (latest first). Supports filtering by read/unread status.',
        tags: ['Notifications'],
        security: [['sanctum' => []]],
        parameters: [
            new OA\Parameter(
                name: 'page',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'limit',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 15)
            ),
            new OA\Parameter(
                name: 'unread_only',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'boolean', example: false, description: 'Filter to show only unread notifications')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Notifications retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Notifications retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(
                                    property: 'data',
                                    type: 'array',
                                    items: new OA\Items(
                                        type: 'object',
                                        properties: [
                                            new OA\Property(property: 'id', type: 'integer', example: 1),
                                            new OA\Property(property: 'title', type: 'string', example: 'New Trip Available'),
                                            new OA\Property(property: 'body', type: 'string', example: 'You have a new trip request'),
                                            new OA\Property(property: 'data', type: 'object', nullable: true, example: ['type' => 'trip_created', 'trip_id' => '123']),
                                            new OA\Property(property: 'sent_successfully', type: 'boolean', example: true),
                                            new OA\Property(property: 'sent_at', type: 'string', format: 'date-time', nullable: true, example: '2026-01-15T10:30:00Z'),
                                            new OA\Property(property: 'read_at', type: 'string', format: 'date-time', nullable: true, example: null),
                                            new OA\Property(property: 'created_at', type: 'string', format: 'date-time', example: '2026-01-15T10:30:00Z'),
                                        ]
                                    )
                                ),
                                new OA\Property(property: 'current_page', type: 'integer', example: 1),
                                new OA\Property(property: 'per_page', type: 'integer', example: 15),
                                new OA\Property(property: 'total', type: 'integer', example: 50),
                                new OA\Property(property: 'last_page', type: 'integer', example: 4),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
        ]
    )]
    public function userNotifications(Request $request): JsonResponse
    {
        $user = $request->user();
        $perPage = $request->get('limit', 15);
        $unreadOnly = $request->boolean('unread_only', false);

        $query = NotificationRecipient::with('notification')
            ->where('user_id', $user->id)
            ->where('sent_successfully', true)
            ->latest();

        if ($unreadOnly) {
            $query->whereNull('read_at');
        }

        $notifications = $query->paginate((int) $perPage);

        return ApiResponse::success(
            [
                'data' => UserNotificationResource::collection($notifications->items()),
                'current_page' => $notifications->currentPage(),
                'per_page' => $notifications->perPage(),
                'total' => $notifications->total(),
                'last_page' => $notifications->lastPage(),
            ],
            'Notifications retrieved successfully'
        );
    }

    #[OA\Post(
        path: '/notifications/{id}/mark-as-read',
        summary: 'Mark notification as read',
        description: 'Mark a specific notification as read for the currently authenticated user. This updates the read_at timestamp for the notification recipient.',
        tags: ['Notifications'],
        security: [['sanctum' => []]],
        parameters: [
            new OA\Parameter(
                name: 'id',
                in: 'path',
                required: true,
                schema: new OA\Schema(type: 'integer', example: 1, description: 'Notification ID')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Notification marked as read',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Notification marked as read'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 404, description: 'Notification not found'),
        ]
    )]
    public function markAsRead(Request $request, int $id): JsonResponse
    {
        $user = $request->user();

        $recipient = NotificationRecipient::where('notification_id', $id)
            ->where('user_id', $user->id)
            ->first();

        if (! $recipient) {
            return ApiResponse::notFound('Notification not found');
        }

        if (! $recipient->read_at) {
            $recipient->update(['read_at' => now()]);
        }

        return ApiResponse::success(null, 'Notification marked as read');
    }

    #[OA\Post(
        path: '/notifications/mark-all-as-read',
        summary: 'Mark all notifications as read',
        description: 'Mark all unread notifications as read for the currently authenticated user.',
        tags: ['Notifications'],
        security: [['sanctum' => []]],
        responses: [
            new OA\Response(
                response: 200,
                description: 'All notifications marked as read',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'All notifications marked as read'),
                        new OA\Property(property: 'data', type: 'object', properties: [
                            new OA\Property(property: 'updated_count', type: 'integer', example: 5),
                        ]),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
        ]
    )]
    public function markAllAsRead(Request $request): JsonResponse
    {
        $user = $request->user();

        $updatedCount = NotificationRecipient::where('user_id', $user->id)
            ->whereNull('read_at')
            ->update(['read_at' => now()]);

        return ApiResponse::success(
            ['updated_count' => $updatedCount],
            'All notifications marked as read'
        );
    }
}
