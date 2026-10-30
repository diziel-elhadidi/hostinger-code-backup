<?php

namespace App\Http\Controllers\Complaint;

use App\Exceptions\Complaint\ComplaintNotFoundException;
use App\Exceptions\Complaint\ComplaintStateException;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Complaint\ResolveComplaintRequest;
use App\Http\Requests\Complaint\StoreComplaintRequest;
use App\Http\Requests\Complaint\UpdateComplaintRequest;
use App\Http\Resources\Complaint\ComplaintCollection;
use App\Http\Resources\Complaint\ComplaintResource;
use App\Models\Complaint;
use App\Services\Complaint\ComplaintService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

class ComplaintController extends Controller
{
    public function __construct(
        private readonly ComplaintService $complaintService
    ) {}

    #[OA\Get(
        path: '/complaints',
        summary: 'List complaints (filtered by user role)',
        description: 'Retrieve a paginated list of complaints filtered based on the authenticated user\'s role. Results are ordered by creation date (latest first). Regular users and drivers see only their own complaints (filtered by user_id). Organization dashboard users see complaints scoped to their organization (same rules as statistics). SuperAdmins see all complaints and can apply filters: status (pending, resolved), user_id, complaintable_type (Trip, Driver, User), and subject (partial match). Each item includes `can_resolve`, `tied_organization_id`, and `platform_resolve_available_at` for UI.',
        tags: ['Complaints'],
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
                description: 'Filter by complaint status (exact match). Only available for SuperAdmins. Valid values: pending, resolved.',
                required: false,
                schema: new OA\Schema(
                    type: 'string',
                    enum: ['pending', 'resolved'],
                    example: 'pending'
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
                name: 'complaintable_type',
                in: 'query',
                description: 'Filter by complaintable type (exact match). Only available for SuperAdmins. Valid values: Trip, Driver, User.',
                required: false,
                schema: new OA\Schema(
                    type: 'string',
                    enum: ['Trip', 'Driver', 'User'],
                    example: 'Trip'
                )
            ),
            new OA\Parameter(
                name: 'subject',
                in: 'query',
                description: 'Filter by subject (partial match, case-insensitive). Only available for SuperAdmins. Uses LIKE search, so partial subjects will match.',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'Service issue', maxLength: 255)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Complaints retrieved successfully. Returns paginated collection with complaints filtered by user role.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Complaints retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            description: 'Paginated response containing complaints array and pagination metadata',
                            properties: [
                                new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/Complaint')),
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
        $complaints = $this->complaintService->getComplaintsForUser($request->user());

        return ApiResponse::success(new ComplaintCollection($complaints), 'messages.complaints_retrieved_successfully');
    }

    #[OA\Post(
        path: '/complaints',
        summary: 'Create a new complaint',
        description: 'Create a new complaint. Only regular users and drivers can create complaints. The complaint can be about a Trip, Driver, User, or general (no complaintable entity). The operation is performed within a database transaction to ensure data integrity. The complaint is created with status "pending".',
        tags: ['Complaints'],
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
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['subject', 'description'],
                properties: [
                    new OA\Property(property: 'subject', type: 'string', example: 'Service Issue', description: 'Complaint subject/title', maxLength: 255),
                    new OA\Property(property: 'description', type: 'string', example: 'I experienced an issue with the service...', description: 'Detailed complaint description', maxLength: 2000),
                    new OA\Property(property: 'complaintable_type', type: 'string', nullable: true, enum: ['Trip', 'Driver', 'User'], example: 'Trip', description: 'Type of entity the complaint is about. Leave null for general complaints.'),
                    new OA\Property(property: 'complaintable_id', type: 'integer', nullable: true, example: 1, description: 'ID of the entity the complaint is about. Required if complaintable_type is provided.'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Complaint created successfully. Returns the created complaint with status "pending" and all relationships loaded.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Complaint created successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Complaint'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Only regular users and drivers can create complaints. SuperAdmins cannot create complaints.'),
            new OA\Response(response: 422, description: 'Validation error - Check required fields and value constraints'),
        ]
    )]
    public function store(StoreComplaintRequest $request): JsonResponse
    {
        $complaint = $this->complaintService->create([
            ...$request->validated(),
            'user_id' => $request->user()->id,
        ]);

        return ApiResponse::created(new ComplaintResource($complaint), 'messages.complaint_created_successfully');
    }

    #[OA\Get(
        path: '/complaints/{complaint}',
        summary: 'Get complaint details',
        description: 'Retrieve detailed information about a specific complaint. Users and drivers can see their own complaints, and admins can see all complaints.',
        tags: ['Complaints'],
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
                name: 'complaint',
                in: 'path',
                required: true,
                description: 'Complaint ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Complaint retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Complaint retrieved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Complaint'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Complaint not found'),
        ]
    )]
    public function show(Request $request, Complaint $complaint): JsonResponse
    {
        $user = $request->user();

        if (! $this->complaintService->canUserViewComplaint($complaint, $user)) {
            return ApiResponse::forbidden('messages.not_authorized_view_complaint');
        }

        $complaint = $this->complaintService->getById($complaint->id);

        return ApiResponse::success(new ComplaintResource($complaint), 'messages.complaint_retrieved_successfully');
    }

    #[OA\Put(
        path: '/complaints/{complaint}',
        summary: 'Update complaint',
        description: 'Update complaint details. Only the complaint creator can update a complaint, and only if it is in pending status.',
        tags: ['Complaints'],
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
                name: 'complaint',
                in: 'path',
                required: true,
                description: 'Complaint ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'subject', type: 'string', nullable: true, example: 'Updated Subject', maxLength: 255),
                    new OA\Property(property: 'description', type: 'string', nullable: true, example: 'Updated description...', maxLength: 2000),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Complaint updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Complaint updated successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Complaint'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Must be complaint creator and complaint must be pending'),
            new OA\Response(response: 404, description: 'Complaint not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function update(UpdateComplaintRequest $request, Complaint $complaint): JsonResponse
    {
        $complaint = $this->complaintService->update($complaint, $request->validated());

        return ApiResponse::success(new ComplaintResource($complaint), 'messages.complaint_updated_successfully');
    }

    #[OA\Delete(
        path: '/complaints/{complaint}',
        summary: 'Delete a complaint',
        description: 'Delete a complaint. Only the complaint creator can delete a complaint, and only if it is in pending status.',
        tags: ['Complaints'],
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
                name: 'complaint',
                in: 'path',
                required: true,
                description: 'Complaint ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 204,
                description: 'Complaint deleted successfully'
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Must be complaint creator'),
            new OA\Response(response: 404, description: 'Complaint not found'),
            new OA\Response(response: 422, description: 'Only pending complaints can be deleted'),
        ]
    )]
    public function destroy(Request $request, Complaint $complaint): JsonResponse
    {
        $user = $request->user();

        // Only creator can delete, and only if pending
        if ($complaint->user_id !== $user->id || ! $complaint->isPending()) {
            return ApiResponse::forbidden('messages.not_authorized_delete_complaint');
        }

        $this->complaintService->delete($complaint);

        return ApiResponse::noContent();
    }

    #[OA\Post(
        path: '/admin/complaints/{complaint}/resolve',
        summary: 'Resolve a complaint',
        description: 'Resolve a complaint. **Organization staff** (same org as the complained-about Trip/Driver/User, with `complaints.resolve`) may resolve anytime while pending. **SuperAdmin (Diziel):** if `tied_organization_id` is set, SuperAdmin may resolve immediately; if it is null (not tied to a fleet), SuperAdmin must wait until `created_at` + 24 hours. Response includes `can_resolve` and `platform_resolve_available_at` for UI.',
        tags: ['Complaints'],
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
                name: 'complaint',
                in: 'path',
                required: true,
                description: 'Complaint ID to resolve',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: false,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'resolution_notes', type: 'string', nullable: true, maxLength: 1000, example: 'Issue has been addressed and resolved.', description: 'Optional notes about the resolution. Recommended for transparency and record-keeping.'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Complaint resolved successfully. Complaint status is now "resolved" with resolved_at timestamp and resolution_notes (if provided) set.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Complaint resolved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Complaint'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin or organization staff with complaints.resolve on same org as complaint target'),
            new OA\Response(response: 404, description: 'Complaint not found - The specified complaint ID does not exist'),
            new OA\Response(response: 422, description: 'Complaint cannot be resolved - Complaint must be in "pending" status. Resolved complaints cannot be resolved again.'),
        ]
    )]
    public function resolve(ResolveComplaintRequest $request, Complaint $complaint): JsonResponse
    {
        try {
            $complaint = $this->complaintService->resolve(
                $complaint,
                $request->user(),
                $request->validated()['resolution_notes'] ?? null
            );

            return ApiResponse::success(new ComplaintResource($complaint), 'messages.complaint_resolved_successfully');
        } catch (ComplaintStateException $e) {
            return ApiResponse::error($e->getMessage(), null, 422);
        } catch (ComplaintNotFoundException $e) {
            return ApiResponse::error('messages.complaint_not_found', null, 404);
        }
    }
}

