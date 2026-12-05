<?php

namespace App\Http\Controllers\Trip;

use App\Events\Trip\MessageSent;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Trip\StoreMessageRequest;
use App\Http\Resources\Trip\MessageCollection;
use App\Http\Resources\Trip\MessageResource;
use App\Models\Trip;
use App\Models\TripMessage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Trip Messages', description: 'Trip chat messages endpoints')]
class MessageController extends Controller
{
    /**
     * Default disk for storing message attachments.
     */
    private const DEFAULT_DISK = 'public';

    /**
     * Base path for message attachments.
     */
    private const BASE_PATH = 'trips/messages';

    #[OA\Get(
        path: '/trips/{trip}/messages',
        summary: 'Get messages for a trip',
        description: 'Retrieve a paginated list of messages for a specific trip. Only the trip owner, accepted driver, or super admin can view messages. Results are ordered by creation date (oldest first).',
        tags: ['Trip Messages'],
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
                name: 'page',
                in: 'query',
                description: 'Page number for pagination (default: 1)',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)
            ),
            new OA\Parameter(
                name: 'per_page',
                in: 'query',
                description: 'Number of items per page (default: 50)',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 50, minimum: 1, maximum: 100)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Messages retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Messages retrieved successfully'),
                        new OA\Property(property: 'data', type: 'object'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only trip owner, accepted driver, or admin can view messages'),
            new OA\Response(response: 404, description: 'Trip not found'),
        ]
    )]
    public function index(Request $request, Trip $trip): JsonResponse
    {
        $user = $request->user();

        // Check authorization
        if (! $this->canAccessTrip($trip, $user)) {
            return ApiResponse::forbidden(__('messages.not_authorized_view_messages'));
        }

        $perPage = min($request->get('per_page', 50), 100);
        $messages = TripMessage::where('trip_id', $trip->id)
            ->with(['sender'])
            ->oldest() // Oldest first for chat
            ->paginate($perPage);

        return ApiResponse::success(
            MessageCollection::make($messages),
            __('messages.messages_retrieved_successfully')
        );
    }

    #[OA\Post(
        path: '/trips/{trip}/messages',
        summary: 'Send a message',
        description: 'Send a new message in a trip chat. Only the trip owner or accepted driver can send messages. Supports optional file attachments (images, PDFs, documents). Maximum file size is 10MB.',
        tags: ['Trip Messages'],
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
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    required: ['message'],
                    properties: [
                        new OA\Property(property: 'message', type: 'string', example: 'Hello, when will you arrive?', description: 'Message text (max 5000 characters)'),
                        new OA\Property(property: 'attachment', type: 'string', format: 'binary', description: 'Optional file attachment (max 10MB). Supported types: jpg, jpeg, png, gif, pdf, doc, docx'),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Message sent successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Message sent successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/TripMessage'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only trip owner or accepted driver can send messages'),
            new OA\Response(response: 404, description: 'Trip not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function store(StoreMessageRequest $request, Trip $trip): JsonResponse
    {
        $user = $request->user();

        $message = DB::transaction(function () use ($request, $trip, $user) {
            $data = [
                'trip_id' => $trip->id,
                'sender_id' => $user->id,
                'message' => $request->validated()['message'],
            ];

            // Handle attachment if present
            if ($request->hasFile('attachment')) {
                $attachment = $request->file('attachment');
                $data['attachment_url'] = $this->storeAttachment($trip, $attachment);
                $data['attachment_type'] = $this->getAttachmentType($attachment->getMimeType());
            }

            $message = TripMessage::create($data);
            $message->load(['sender', 'trip']);

            // Dispatch MessageSent event
            Event::dispatch(new MessageSent($message, $trip, $user));

            return $message;
        });

        return ApiResponse::created(
            new MessageResource($message),
            __('messages.message_sent_successfully')
        );
    }

    #[OA\Post(
        path: '/trips/{trip}/messages/mark-read',
        summary: 'Mark messages as read',
        description: 'Mark all unread messages for a trip as read. Only the trip owner or accepted driver can mark messages as read. Messages are marked as read for the authenticated user (excluding their own messages).',
        tags: ['Trip Messages'],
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
                description: 'Messages marked as read successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Messages marked as read successfully'),
                        new OA\Property(property: 'data', type: 'object', properties: [
                            new OA\Property(property: 'marked_count', type: 'integer', example: 5),
                        ]),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only trip owner or accepted driver can mark messages as read'),
            new OA\Response(response: 404, description: 'Trip not found'),
        ]
    )]
    public function markAsRead(Request $request, Trip $trip): JsonResponse
    {
        $user = $request->user();

        // Check authorization
        if (! $this->canAccessTrip($trip, $user)) {
            return ApiResponse::forbidden(__('messages.not_authorized_mark_messages_read'));
        }

        // Mark all unread messages as read (excluding sender's own messages)
        $markedCount = TripMessage::where('trip_id', $trip->id)
            ->where('sender_id', '!=', $user->id)
            ->unread()
            ->update([
                'is_read' => true,
                'read_at' => now(),
            ]);

        return ApiResponse::success(
            ['marked_count' => $markedCount],
            __('messages.messages_marked_read_successfully')
        );
    }

    #[OA\Get(
        path: '/trips/{trip}/messages/unread-count',
        summary: 'Get unread messages count',
        description: 'Get the count of unread messages for a trip. Only the trip owner or accepted driver can get unread count. Returns count of messages sent by the other party (excluding own messages).',
        tags: ['Trip Messages'],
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
                description: 'Unread count retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Unread count retrieved successfully'),
                        new OA\Property(property: 'data', type: 'object', properties: [
                            new OA\Property(property: 'unread_count', type: 'integer', example: 3),
                        ]),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only trip owner or accepted driver can get unread count'),
            new OA\Response(response: 404, description: 'Trip not found'),
        ]
    )]
    public function unreadCount(Request $request, Trip $trip): JsonResponse
    {
        $user = $request->user();

        // Check authorization
        if (! $this->canAccessTrip($trip, $user)) {
            return ApiResponse::forbidden(__('messages.not_authorized_view_messages'));
        }

        // Count unread messages (excluding sender's own messages)
        $unreadCount = TripMessage::where('trip_id', $trip->id)
            ->where('sender_id', '!=', $user->id)
            ->unread()
            ->count();

        return ApiResponse::success(
            ['unread_count' => $unreadCount],
            __('messages.unread_count_retrieved_successfully')
        );
    }

    /**
     * Check if user can access trip messages.
     */
    private function canAccessTrip(Trip $trip, ?\App\Models\User $user): bool
    {
        if (! $user) {
            return false;
        }

        // SuperAdmins can access all trips
        if ($user->isSuperAdmin()) {
            return true;
        }

        // Trip owner can access
        if ($trip->user_id === $user->id) {
            return true;
        }

        // Accepted driver can access
        if ($user->isDriver() && $trip->accepted_driver_id === $user->driver?->id) {
            return true;
        }

        return false;
    }

    /**
     * Store attachment and return the URL path.
     */
    private function storeAttachment(Trip $trip, \Illuminate\Http\UploadedFile $file): string
    {
        $folder = self::BASE_PATH.'/'.$trip->id;
        $extension = $file->getClientOriginalExtension() ?: $this->getExtensionFromMimeType($file->getMimeType());
        $fileName = Str::uuid().'.'.$extension;

        // Ensure the directory exists
        if (! Storage::disk(self::DEFAULT_DISK)->exists($folder)) {
            Storage::disk(self::DEFAULT_DISK)->makeDirectory($folder);
        }

        $path = $file->storeAs($folder, $fileName, self::DEFAULT_DISK);

        if (! $path) {
            throw new \RuntimeException(__('messages.attachment_upload_failed'));
        }

        return $path;
    }

    /**
     * Get attachment type from mime type.
     */
    private function getAttachmentType(string $mimeType): string
    {
        return match ($mimeType) {
            'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp' => 'image',
            'application/pdf' => 'pdf',
            'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'document',
            default => 'file',
        };
    }

    /**
     * Get file extension from mime type as fallback.
     */
    private function getExtensionFromMimeType(string $mimeType): string
    {
        return match ($mimeType) {
            'image/jpeg', 'image/jpg' => 'jpg',
            'image/png' => 'png',
            'image/gif' => 'gif',
            'image/webp' => 'webp',
            'application/pdf' => 'pdf',
            'application/msword' => 'doc',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
            default => 'bin',
        };
    }
}
