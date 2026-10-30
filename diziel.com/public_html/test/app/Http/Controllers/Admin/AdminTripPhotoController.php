<?php

namespace App\Http\Controllers\Admin;

use App\Helpers\ApiResponse;
use App\Helpers\ImageUrlHelper;
use App\Http\Controllers\Controller;
use App\Models\Trip;
use App\Models\TripPhoto;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Admin Trip Photos', description: 'Admin endpoints for managing trip photos')]
class AdminTripPhotoController extends Controller
{
    #[OA\Post(
        path: '/admin/trips/{trip}/photos',
        summary: 'Upload a photo for a trip (Admin)',
        description: 'Upload a photo for a trip. Only SuperAdmins can upload photos. Photo types: policy_before (mandatory - before loading), policy_after (mandatory - after signature), additional_1 to additional_6 (optional).',
        tags: ['Admin Trip Photos'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar).',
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
                    required: ['photo', 'photo_type'],
                    properties: [
                        new OA\Property(property: 'photo', type: 'string', format: 'binary', description: 'Photo file (image)'),
                        new OA\Property(property: 'photo_type', type: 'string', enum: ['policy_before', 'policy_after', 'additional_1', 'additional_2', 'additional_3', 'additional_4', 'additional_5', 'additional_6'], description: 'Type of photo'),
                        new OA\Property(property: 'description', type: 'string', nullable: true, description: 'Optional description'),
                        new OA\Property(property: 'segment_id', type: 'integer', nullable: true, description: 'Segment ID - required for split trips, must be omitted for single trips'),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Photo uploaded successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Photo uploaded successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'id', type: 'integer', example: 1),
                                new OA\Property(property: 'trip_id', type: 'integer', example: 1),
                                new OA\Property(property: 'photo_type', type: 'string', example: 'policy_before'),
                                new OA\Property(property: 'photo_url', type: 'string', example: 'storage/trips/1/photo.jpg'),
                                new OA\Property(property: 'segment_id', type: 'integer', nullable: true, example: 5, description: 'Segment ID - present when photo belongs to a segment (split trips)'),
                                new OA\Property(property: 'uploaded_at', type: 'string', format: 'date-time'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only SuperAdmins can upload photos'),
            new OA\Response(response: 404, description: 'Trip not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function store(Request $request, Trip $trip): JsonResponse
    {
        // Validate request
        $validated = $request->validate([
            'photo' => 'required|image|mimes:jpeg,jpg,png|max:10240', // Max 10MB
            'photo_type' => ['required', 'string', 'in:' . implode(',', TripPhoto::getValidTypes())],
            'description' => 'nullable|string|max:1000',
            'segment_id' => ['nullable', 'integer', 'exists:trip_segments,id'],
        ]);

        $segmentId = $validated['segment_id'] ?? null;

        // Split trip: segment_id required and must belong to trip
        if ($trip->isSplit()) {
            if (! $segmentId) {
                return ApiResponse::error('Segment ID is required for split trip photos.', null, 422);
            }
            $segment = $trip->segments()->find($segmentId);
            if (! $segment) {
                return ApiResponse::error('Segment does not belong to this trip.', null, 422);
            }
        } else {
            if ($segmentId) {
                return ApiResponse::error('segment_id is only for split trips.', null, 422);
            }
        }

        // Check if photo type already exists for this trip/segment (replace existing)
        $photoQuery = $trip->photos()->where('photo_type', $validated['photo_type']);
        if ($segmentId) {
            $photoQuery->where('segment_id', $segmentId);
        } else {
            $photoQuery->whereNull('segment_id');
        }
        $existingPhoto = $photoQuery->first();

        // Store photo
        $photoPath = $this->storePhoto($request->file('photo'), $trip->id, $validated['photo_type']);

        if ($existingPhoto) {
            $this->deletePhotoFile($existingPhoto->photo_path);
            $existingPhoto->update([
                'photo_path' => $photoPath,
                'description' => $validated['description'] ?? null,
                'uploaded_at' => now(),
            ]);
            $photo = $existingPhoto;
        } else {
            $photo = TripPhoto::create([
                'trip_id' => $trip->id,
                'segment_id' => $segmentId,
                'photo_type' => $validated['photo_type'],
                'photo_path' => $photoPath,
                'description' => $validated['description'] ?? null,
                'uploaded_at' => now(),
            ]);
        }

        $data = [
            'id' => $photo->id,
            'trip_id' => $photo->trip_id,
            'photo_type' => $photo->photo_type,
            'photo_url' => ImageUrlHelper::normalize($photo->photo_path),
            'uploaded_at' => $photo->uploaded_at->toIso8601String(),
        ];
        if ($photo->segment_id) {
            $data['segment_id'] = $photo->segment_id;
        }

        return ApiResponse::created($data, 'messages.photo_uploaded_successfully');
    }

    #[OA\Get(
        path: '/admin/trips/{trip}/photos',
        summary: 'Get all photos for a trip (Admin)',
        description: 'Get all photos for a trip. Only SuperAdmins can access this endpoint.',
        tags: ['Admin Trip Photos'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar).',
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
                name: 'segment_id',
                in: 'query',
                required: false,
                description: 'Filter by segment ID (for split trips)',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Photos retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Photos retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'array',
                            items: new OA\Items(
                                type: 'object',
                                properties: [
                                    new OA\Property(property: 'id', type: 'integer', example: 1),
                                    new OA\Property(property: 'photo_type', type: 'string', example: 'policy_before'),
                                    new OA\Property(property: 'photo_url', type: 'string', example: 'storage/trips/1/photo.jpg'),
                                    new OA\Property(property: 'description', type: 'string', nullable: true),
                                    new OA\Property(property: 'segment_id', type: 'integer', nullable: true),
                                    new OA\Property(property: 'uploaded_at', type: 'string', format: 'date-time'),
                                ]
                            )
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Trip not found'),
        ]
    )]
    public function index(Request $request, Trip $trip): JsonResponse
    {
        $query = $trip->photos();

        if ($request->filled('segment_id')) {
            $query->where('segment_id', $request->segment_id);
        }

        $photos = $query->orderBy('uploaded_at', 'desc')->get();

        $photosData = $photos->map(function ($photo) {
            $data = [
                'id' => $photo->id,
                'photo_type' => $photo->photo_type,
                'photo_url' => ImageUrlHelper::normalize($photo->photo_path),
                'description' => $photo->description,
                'uploaded_at' => $photo->uploaded_at->toIso8601String(),
            ];
            if ($photo->segment_id) {
                $data['segment_id'] = $photo->segment_id;
            }

            return $data;
        });

        return ApiResponse::success($photosData, 'messages.photos_retrieved_successfully');
    }

    #[OA\Delete(
        path: '/admin/trips/{trip}/photos/{photo}',
        summary: 'Delete a trip photo (Admin)',
        description: 'Delete a trip photo. Only SuperAdmins can delete photos. All photo types can be deleted by admins.',
        tags: ['Admin Trip Photos'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar).',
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
                name: 'photo',
                in: 'path',
                required: true,
                description: 'Photo ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Photo deleted successfully'
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Only SuperAdmins can delete photos'),
            new OA\Response(response: 404, description: 'Trip or photo not found'),
        ]
    )]
    public function destroy(Request $request, Trip $trip, TripPhoto $photo): JsonResponse
    {
        // Verify photo belongs to trip
        if ($photo->trip_id !== $trip->id) {
            return ApiResponse::error('messages.photo_not_belong_trip', null, 404);
        }

        // Delete photo file
        $this->deletePhotoFile($photo->photo_path);

        // Delete photo record
        $photo->delete();

        return ApiResponse::success(null, 'messages.photo_deleted_successfully');
    }

    /**
     * Store photo file and return the path.
     */
    private function storePhoto(\Illuminate\Http\UploadedFile $file, int $tripId, string $photoType): string
    {
        $extension = $file->getClientOriginalExtension() ?: 'jpg';
        $fileName = Str::uuid() . '_' . $photoType . '.' . $extension;
        $basePath = "trips/{$tripId}";

        if (!Storage::disk('public')->exists($basePath)) {
            Storage::disk('public')->makeDirectory($basePath, 0755, true);
        }

        $path = $file->storeAs($basePath, $fileName, 'public');

        if (!$path) {
            throw new \RuntimeException(__('messages.photo_upload_failed'));
        }

        return $path;
    }

    /**
     * Delete photo file from storage.
     * Supports both relative path (trips/54/xxx.jpg) and legacy full URL.
     */
    private function deletePhotoFile(string $photoPath): void
    {
        $relativePath = $photoPath;
        if (filter_var($photoPath, FILTER_VALIDATE_URL)) {
            $baseUrl = rtrim(Storage::disk('public')->url(''), '/');
            $relativePath = ltrim(str_replace($baseUrl, '', $photoPath), '/');
        }
        if ($relativePath && Storage::disk('public')->exists($relativePath)) {
            Storage::disk('public')->delete($relativePath);
        }
    }
}
