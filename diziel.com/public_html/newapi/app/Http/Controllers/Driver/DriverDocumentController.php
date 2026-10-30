<?php

namespace App\Http\Controllers\Driver;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Driver\StoreDriverDocumentRequest;
use App\Http\Requests\Driver\UpdateDriverDocumentRequest;
use App\Http\Requests\Driver\VerifyDriverDocumentRequest;
use App\Http\Resources\Driver\DriverDocumentResource;
use App\Models\Driver;
use App\Models\DriverDocument;
use App\Services\Driver\DriverDocumentService;
use App\Traits\ChecksDriverOwnership;
use Illuminate\Http\JsonResponse;
use OpenApi\Attributes as OA;

/**
 * Controller for managing driver documents.
 *
 * Handles CRUD operations for driver documents including upload, update, delete,
 * verification, and download. Drivers can manage their own documents, while
 * super admins can manage any driver's documents.
 */
class DriverDocumentController extends Controller
{
    use ChecksDriverOwnership;

    public function __construct(
        private readonly DriverDocumentService $documentService
    ) {}

    /**
     * Ensure document belongs to the specified driver.
     *
     * @param  Driver  $driver  The driver to check against
     * @param  DriverDocument  $document  The document to verify
     *
     * @throws \Symfony\Component\HttpKernel\Exception\NotFoundHttpException If document doesn't belong to driver
     */
    private function ensureDocumentBelongsToDriver(Driver $driver, DriverDocument $document): void
    {
        if ($document->driver_id !== $driver->id) {
            throw new \Symfony\Component\HttpKernel\Exception\NotFoundHttpException('messages.not_found');
        }
    }

    #[OA\Get(
        path: '/drivers/{driver}/documents',
        summary: 'Get all documents for a driver',
        description: 'Retrieve a paginated list of all documents for a specific driver. Supports filtering and pagination.',
        tags: ['Driver Documents'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'page',
                in: 'query',
                description: 'Page number',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'per_page',
                in: 'query',
                description: 'Items per page',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 15)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Documents retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Documents retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(
                                    property: 'data',
                                    type: 'array',
                                    items: new OA\Items(ref: '#/components/schemas/DriverDocument')
                                ),
                                new OA\Property(property: 'current_page', type: 'integer'),
                                new OA\Property(property: 'per_page', type: 'integer'),
                                new OA\Property(property: 'total', type: 'integer'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Driver not found'),
        ]
    )]
    /**
     * Get all documents for a driver.
     *
     * @param  Driver  $driver  The driver whose documents to retrieve
     * @return JsonResponse Paginated list of driver documents
     */
    public function index(Driver $driver): JsonResponse
    {
        if ($response = $this->authorizeDriverAccess($driver)) {
            return $response;
        }

        $perPage = (int) request()->input('per_page', 15);
        $documents = $this->documentService->getByDriver($driver, $perPage);

        return ApiResponse::success(DriverDocumentResource::collection($documents), 'messages.documents_retrieved_successfully');
    }

    #[OA\Post(
        path: '/drivers/{driver}/documents',
        summary: 'Upload a new document',
        description: 'Upload a new document for a driver. The operation is performed within a database transaction. The document type is required, and category will be auto-assigned based on type if not provided (e.g., drivers_license maps to license category). File must be PDF, JPG, PNG, DOC, or DOCX and not exceed 10MB. The file is stored with a UUID-based filename in the driver\'s document folder. The document is created with verification_status "pending". Document metadata (document_number, issue_date, expiry_date, issuing_authority) can be provided for better tracking. The is_required and is_sensitive flags help categorize document importance and access control.',
        tags: ['Driver Documents'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID for whom to upload the document',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    required: ['file', 'type'],
                    properties: [
                        new OA\Property(property: 'file', type: 'string', format: 'binary', description: 'Document file (PDF, JPG, PNG, DOC, DOCX, max 10MB)'),
                        new OA\Property(property: 'type', type: 'string', enum: ['drivers_license', 'vehicle_registration', 'insurance_certificate', 'background_check', 'drug_test', 'vehicle_inspection', 'profile_photo', 'vehicle_photo', 'bank_statement', 'tax_document', 'identity_proof', 'address_proof', 'medical_certificate', 'commercial_license', 'vehicle_permit', 'passport', 'residence_permit', 'other'], description: 'Document type (required). Category will be auto-assigned based on type if not provided.'),
                        new OA\Property(property: 'category', type: 'string', enum: ['identity', 'license', 'vehicle', 'insurance', 'financial', 'legal', 'medical', 'photo', 'other'], nullable: true, description: 'Document category (optional, auto-assigned from type if not provided)'),
                        new OA\Property(property: 'document_number', type: 'string', nullable: true, maxLength: 100),
                        new OA\Property(property: 'issue_date', type: 'string', format: 'date', nullable: true),
                        new OA\Property(property: 'expiry_date', type: 'string', format: 'date', nullable: true),
                        new OA\Property(property: 'issuing_authority', type: 'string', nullable: true, maxLength: 100),
                        new OA\Property(property: 'is_required', type: 'boolean', nullable: true),
                        new OA\Property(property: 'is_sensitive', type: 'boolean', nullable: true),
                        new OA\Property(property: 'metadata', type: 'object', nullable: true),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Document uploaded successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Document uploaded successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/DriverDocument'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Driver not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function store(StoreDriverDocumentRequest $request, Driver $driver): JsonResponse
    {
        $document = $this->documentService->create(
            $driver,
            $request->file('file'),
            $request->validated()
        );

        return ApiResponse::created(new DriverDocumentResource($document), 'messages.document_uploaded_successfully');
    }

    #[OA\Get(
        path: '/drivers/{driver}/documents/{document}',
        summary: 'Get a specific document',
        description: 'Retrieve detailed information about a specific driver document including verification status and metadata.',
        tags: ['Driver Documents'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'document',
                in: 'path',
                required: true,
                description: 'Document ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Document retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Document retrieved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/DriverDocument'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Document not found'),
        ]
    )]
    /**
     * Get a specific driver document.
     *
     * @param  Driver  $driver  The driver who owns the document
     * @param  DriverDocument  $document  The document to retrieve
     * @return JsonResponse The document resource
     */
    public function show(Driver $driver, DriverDocument $document): JsonResponse
    {
        $this->ensureDocumentBelongsToDriver($driver, $document);

        if ($response = $this->authorizeDriverAccess($driver)) {
            return $response;
        }

        $document = $this->documentService->getById($document->id);

        return ApiResponse::success(new DriverDocumentResource($document), 'messages.document_retrieved_successfully');
    }

    #[OA\Put(
        path: '/drivers/{driver}/documents/{document}',
        summary: 'Update a document',
        description: 'Update document metadata or replace the document file. If a new file is uploaded, the old file will be deleted. Category will be auto-updated if type is changed.',
        tags: ['Driver Documents'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'document',
                in: 'path',
                required: true,
                description: 'Document ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    properties: [
                        new OA\Property(property: 'file', type: 'string', format: 'binary', nullable: true),
                        new OA\Property(property: 'type', type: 'string', enum: ['drivers_license', 'vehicle_registration', 'insurance_certificate', 'background_check', 'drug_test', 'vehicle_inspection', 'profile_photo', 'vehicle_photo', 'bank_statement', 'tax_document', 'identity_proof', 'address_proof', 'medical_certificate', 'commercial_license', 'vehicle_permit', 'passport', 'residence_permit', 'other'], nullable: true),
                        new OA\Property(property: 'category', type: 'string', enum: ['identity', 'license', 'vehicle', 'insurance', 'financial', 'legal', 'medical', 'photo', 'other'], nullable: true),
                        new OA\Property(property: 'document_number', type: 'string', nullable: true),
                        new OA\Property(property: 'issue_date', type: 'string', format: 'date', nullable: true),
                        new OA\Property(property: 'expiry_date', type: 'string', format: 'date', nullable: true),
                        new OA\Property(property: 'issuing_authority', type: 'string', nullable: true),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Document updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Document updated successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/DriverDocument'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Document not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function update(UpdateDriverDocumentRequest $request, Driver $driver, DriverDocument $document): JsonResponse
    {
        $this->ensureDocumentBelongsToDriver($driver, $document);

        $document = $this->documentService->update(
            $document,
            $request->validated(),
            $request->file('file')
        );

        return ApiResponse::success(new DriverDocumentResource($document), 'messages.document_updated_successfully');
    }

    #[OA\Delete(
        path: '/drivers/{driver}/documents/{document}',
        summary: 'Delete a document',
        description: 'Permanently delete a document and its associated file from storage. This action cannot be undone.',
        tags: ['Driver Documents'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'document',
                in: 'path',
                required: true,
                description: 'Document ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 204,
                description: 'Document deleted successfully'
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Document not found'),
        ]
    )]
    /**
     * Delete a driver document.
     *
     * @param  Driver  $driver  The driver who owns the document
     * @param  DriverDocument  $document  The document to delete
     * @return JsonResponse No content response
     */
    public function destroy(Driver $driver, DriverDocument $document): JsonResponse
    {
        $this->ensureDocumentBelongsToDriver($driver, $document);

        if ($response = $this->authorizeDriverAccess($driver)) {
            return $response;
        }

        $this->documentService->delete($document);

        return ApiResponse::noContent();
    }

    #[OA\Post(
        path: '/drivers/{driver}/documents/{document}/verify',
        summary: 'Verify or reject a document',
        description: 'Verify or reject a document. Platform SuperAdmins may verify any document. Organization dashboard users may verify when they have the drivers.verify permission and the driver belongs to their organization. The operation is performed within a database transaction. If rejection_reason is provided, the document verification_status is set to "rejected" and the rejection_reason is stored. Otherwise, the document is verified (verification_status set to "verified"). The verified_at timestamp and verified_by (admin user ID) are automatically set. When verifying, any existing rejection_reason is cleared. When rejecting, the rejection_reason is stored. This affects driver verification eligibility: drivers cannot be verified until all their documents are verified.',
        tags: ['Driver Documents'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID who owns the document',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'document',
                in: 'path',
                required: true,
                description: 'Document ID to verify or reject',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'rejection_reason', type: 'string', nullable: true, maxLength: 1000, description: 'Reason for rejection. If provided, document will be rejected. If omitted, document will be verified. Required when rejecting, optional when verifying.', example: 'Document is expired or unclear'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Document verification updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Document verified successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/DriverDocument'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin or organization staff with drivers.verify (same organization) required'),
            new OA\Response(response: 404, description: 'Document not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function verify(VerifyDriverDocumentRequest $request, Driver $driver, DriverDocument $document): JsonResponse
    {
        $this->ensureDocumentBelongsToDriver($driver, $document);

        $document = $this->documentService->verify(
            $document,
            $request->user()->id,
            $request->input('rejection_reason')
        );

        return ApiResponse::success(new DriverDocumentResource($document), 'messages.document_verification_updated_successfully');
    }

    #[OA\Get(
        path: '/drivers/{driver}/documents/{document}/download',
        summary: 'Download a document file',
        description: 'Download the actual document file. Drivers can download their own documents, or users with drivers.view permission can download any driver document.',
        tags: ['Driver Documents'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'document',
                in: 'path',
                required: true,
                description: 'Document ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'File download',
                content: new OA\MediaType(
                    mediaType: 'application/octet-stream'
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Document or file not found'),
        ]
    )]
    /**
     * Download a driver document file.
     *
     * @param  Driver  $driver  The driver who owns the document
     * @param  DriverDocument  $document  The document to download
     * @return \Symfony\Component\HttpFoundation\StreamedResponse|JsonResponse The file download response
     */
    public function download(Driver $driver, DriverDocument $document)
    {
        $this->ensureDocumentBelongsToDriver($driver, $document);

        if ($response = $this->authorizeDriverAccess($driver)) {
            return $response;
        }

        return $this->documentService->download($document);
    }
}
