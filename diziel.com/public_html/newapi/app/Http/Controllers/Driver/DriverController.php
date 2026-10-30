<?php

namespace App\Http\Controllers\Driver;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Driver\CreateDriverRequest;
use App\Http\Requests\Driver\UpdateDriverRequest;
use App\Http\Resources\Driver\DriverCollection;
use App\Http\Resources\Driver\DriverResource;
use App\Models\Driver;
use App\Models\User;
use App\Services\Driver\DriverService;
use App\Services\User\UserService;
use App\Support\DuplicateDatabaseEntryMapper;
use App\Support\DriverInternationalDocuments;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use OpenApi\Attributes as OA;

/**
 * Controller for managing drivers.
 *
 * Handles CRUD operations for drivers. Super admins can manage all drivers,
 * while drivers can update their own profiles.
 */
class DriverController extends Controller
{
    public function __construct(
        private readonly DriverService $driverService,
        private readonly UserService $userService
    ) {}

    #[OA\Get(
        path: '/drivers',
        summary: 'Get all drivers',
        description: 'Retrieve a paginated list of all drivers. Results are ordered by creation date (latest first). Supports filtering by name (partial match), email (partial match), phone (partial match), status (exact match: pending, verified, rejected, suspended), availability_status (exact match: available, busy, offline), and license_number (partial match). Name, email, and phone filters search in both driver model and user relation. Results are paginated with configurable page size.',
        tags: ['Drivers'],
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
            new OA\Parameter(
                name: 'limit',
                in: 'query',
                description: 'Items per page',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 50)
            ),
            new OA\Parameter(
                name: 'name',
                in: 'query',
                description: 'Filter by driver name (partial match, case-insensitive). Searches in both driver model and user relation.',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'John')
            ),
            new OA\Parameter(
                name: 'email',
                in: 'query',
                description: 'Filter by driver email (partial match, case-insensitive). Searches in both driver model and user relation.',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'driver@example.com')
            ),
            new OA\Parameter(
                name: 'phone',
                in: 'query',
                description: 'Filter by driver phone (partial match). Searches in both driver model and user relation.',
                required: false,
                schema: new OA\Schema(type: 'string', example: '+1234567890')
            ),
            new OA\Parameter(
                name: 'status',
                in: 'query',
                description: 'Filter by driver status (exact match)',
                required: false,
                schema: new OA\Schema(
                    type: 'string',
                    enum: ['pending', 'verified', 'rejected', 'suspended'],
                    example: 'verified'
                )
            ),
            new OA\Parameter(
                name: 'availability_status',
                in: 'query',
                description: 'Filter by driver availability status (exact match)',
                required: false,
                schema: new OA\Schema(
                    type: 'string',
                    enum: ['available', 'busy', 'offline'],
                    example: 'available'
                )
            ),
            new OA\Parameter(
                name: 'license_number',
                in: 'query',
                description: 'Filter by driver license number (partial match, case-insensitive)',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'DL123456')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Drivers retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Drivers retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(
                                    property: 'data',
                                    type: 'array',
                                    items: new OA\Items(ref: '#/components/schemas/Driver')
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
            new OA\Response(response: 403, description: 'Forbidden - Permission required: drivers.view'),
        ]
    )]
    public function index(): JsonResponse
    {
        $perPage = request()->get('limit', request()->get('per_page', 15));
        $organizationId = request()->user()?->organizationScopeId();
        $drivers = $this->driverService->getAll((int) $perPage, $organizationId);

        return ApiResponse::success(
            new DriverCollection($drivers),
            'messages.drivers_retrieved_successfully'
        );
    }

    #[OA\Post(
        path: '/drivers',
        summary: 'Create a driver (Admin / dashboard)',
        description: 'Admin-only create driver. Use **multipart/form-data** (same as driver self-registration files). Either send `user_id` for an existing user, or send `name`, `password`, and `password_confirmation` to create a user. If `driver_type` indicates international or both (e.g. دولي، كلاهما، international, both, or text containing دولي), you must attach `passport_file` and `residence_permit_file`, or include `documents[n].type` = `passport` / `residence_permit` with files. Public self-registration remains POST /driver/register.',
        tags: ['Drivers'],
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
            description: 'multipart/form-data. Required fields: either `user_id` OR (`name` + `password` + `password_confirmation`).',
            content: [
                new OA\MediaType(
                    mediaType: 'multipart/form-data',
                    schema: new OA\Schema(
                        properties: [
                            new OA\Property(property: 'user_id', type: 'integer', nullable: true, description: 'Existing user ID. If set, name/password are not required.'),
                            new OA\Property(property: 'name', type: 'string', example: 'John Doe'),
                            new OA\Property(property: 'email', type: 'string', format: 'email', nullable: true, example: 'driver@example.com'),
                            new OA\Property(property: 'password', type: 'string', format: 'password', example: 'password123', description: 'Required when user_id is absent', minLength: 8),
                            new OA\Property(property: 'password_confirmation', type: 'string', format: 'password', example: 'password123'),
                            new OA\Property(property: 'phone', type: 'string', nullable: true),
                            new OA\Property(property: 'photo', type: 'string', format: 'binary', nullable: true, description: 'Profile image (jpeg, png, gif, webp, max 5MB)'),
                            new OA\Property(property: 'photo_url', type: 'string', format: 'url', nullable: true),
                            new OA\Property(property: 'date_of_birth', type: 'string', format: 'date', nullable: true),
                            new OA\Property(property: 'gender', type: 'string', enum: ['male', 'female', 'other'], nullable: true),
                            new OA\Property(property: 'city', type: 'string', nullable: true),
                            new OA\Property(property: 'state', type: 'string', nullable: true),
                            new OA\Property(property: 'postal_code', type: 'string', nullable: true),
                            new OA\Property(property: 'country', type: 'string', nullable: true),
                            new OA\Property(property: 'address', type: 'string', nullable: true, description: 'Driver address (text)'),
                            new OA\Property(property: 'governorate_id', type: 'integer', nullable: true),
                            new OA\Property(
                                property: 'driver_type',
                                type: 'string',
                                nullable: true,
                                description: 'نوع السائق: محلي، دولي، كلاهما، أو local / international / both. إذا وُجد دولي أو كلاهما يجب إرفاق passport_file و residence_permit_file (أو نفس الأنواع ضمن documents[]).',
                                maxLength: 50
                            ),
                            new OA\Property(property: 'passport_file', type: 'string', format: 'binary', nullable: true, description: 'Required for international/both unless documents[n].type = passport with file. Max 10MB.'),
                            new OA\Property(property: 'residence_permit_file', type: 'string', format: 'binary', nullable: true, description: 'Required for international/both unless documents[n].type = residence_permit with file — الإقامة.'),
                            new OA\Property(property: 'national_id', type: 'string', nullable: true, maxLength: 20),
                            new OA\Property(property: 'emergency_contact_name', type: 'string', nullable: true),
                            new OA\Property(property: 'emergency_contact_phone', type: 'string', nullable: true),
                            new OA\Property(property: 'status', type: 'string', nullable: true, description: 'Driver status enum value if allowed'),
                            new OA\Property(property: 'availability_status', type: 'string', nullable: true),
                            new OA\Property(property: 'license_number', type: 'string', nullable: true),
                            new OA\Property(property: 'license_class', type: 'string', nullable: true),
                            new OA\Property(property: 'license_type', type: 'string', nullable: true),
                            new OA\Property(property: 'license_degree', type: 'string', nullable: true, maxLength: 50),
                            new OA\Property(property: 'license_issue_date', type: 'string', format: 'date', nullable: true),
                            new OA\Property(property: 'license_expiry_date', type: 'string', format: 'date', nullable: true),
                            new OA\Property(property: 'license_issuing_state', type: 'string', nullable: true),
                            new OA\Property(property: 'license_issuing_country', type: 'string', nullable: true),
                            new OA\Property(property: 'criminal_record_file', type: 'string', format: 'binary', nullable: true, description: 'PDF/image/doc, max 10MB'),
                            new OA\Property(property: 'drug_test_file', type: 'string', format: 'binary', nullable: true, description: 'PDF/image/doc, max 10MB'),
                            new OA\Property(property: 'background_check_status', type: 'string', nullable: true),
                            new OA\Property(property: 'background_check_date', type: 'string', format: 'date', nullable: true),
                            new OA\Property(property: 'drug_test_status', type: 'string', nullable: true),
                            new OA\Property(property: 'drug_test_date', type: 'string', format: 'date', nullable: true),
                            new OA\Property(property: 'insurance_provider', type: 'string', nullable: true),
                            new OA\Property(property: 'insurance_policy_number', type: 'string', nullable: true),
                            new OA\Property(property: 'insurance_expiry_date', type: 'string', format: 'date', nullable: true),
                            new OA\Property(property: 'bank_name', type: 'string', nullable: true),
                            new OA\Property(property: 'bank_account_holder', type: 'string', nullable: true),
                            new OA\Property(property: 'bank_account_number_encrypted', type: 'string', nullable: true),
                            new OA\Property(property: 'bank_routing_number', type: 'string', nullable: true),
                            new OA\Property(
                                property: 'documents',
                                type: 'array',
                                description: 'Optional. Format: documents[0][file], documents[0][type], … Passport/residence can be sent here instead of top-level files.',
                                items: new OA\Items(
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'file', type: 'string', format: 'binary', description: 'Document file (PDF, JPG, PNG, DOC, DOCX, max 10MB)'),
                                        new OA\Property(property: 'type', type: 'string', enum: ['drivers_license', 'vehicle_registration', 'insurance_certificate', 'background_check', 'drug_test', 'vehicle_inspection', 'profile_photo', 'vehicle_photo', 'bank_statement', 'tax_document', 'identity_proof', 'address_proof', 'medical_certificate', 'commercial_license', 'vehicle_permit', 'passport', 'residence_permit', 'other']),
                                        new OA\Property(property: 'category', type: 'string', nullable: true),
                                        new OA\Property(property: 'document_number', type: 'string', nullable: true),
                                        new OA\Property(property: 'issue_date', type: 'string', format: 'date', nullable: true),
                                        new OA\Property(property: 'expiry_date', type: 'string', format: 'date', nullable: true),
                                        new OA\Property(property: 'issuing_authority', type: 'string', nullable: true),
                                        new OA\Property(property: 'is_required', type: 'boolean', nullable: true),
                                        new OA\Property(property: 'is_sensitive', type: 'boolean', nullable: true),
                                    ]
                                )
                            ),
                        ]
                    )
                ),
            ]
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Driver created successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Driver created successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Driver'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function store(CreateDriverRequest $request): JsonResponse
    {

        $data = $request->validated();
        $documents = $data['documents'] ?? [];
        unset($data['documents'], $data['passport_file'], $data['residence_permit_file']);
        $documents = DriverInternationalDocuments::mergeUploadedFiles($request, $documents);
        $photo = $request->file('photo');
        $criminalRecordFile = $request->file('criminal_record_file');
        $drugTestFile = $request->file('drug_test_file');
        $organizationId = $request->user()?->organizationScopeId();

        try {
            $driver = $this->driverService->create($data, $documents, $photo, $criminalRecordFile, $drugTestFile, $organizationId);
        } catch (QueryException $e) {
            $mapped = DuplicateDatabaseEntryMapper::toValidationException($e);
            if ($mapped !== null) {
                throw $mapped;
            }
            throw $e;
        }

        return ApiResponse::created(
            new DriverResource($driver),
            'messages.driver_created_successfully'
        );
    }

    #[OA\Get(
        path: '/drivers/{driver}',
        summary: 'Get a specific driver',
        tags: ['Drivers'],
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
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Driver retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Driver retrieved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Driver'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Permission required: drivers.view'),
            new OA\Response(response: 404, description: 'Driver not found'),
        ]
    )]
    public function show(Driver $driver): JsonResponse
    {
        $organizationId = request()->user()?->organizationScopeId();
        $driver = $this->driverService->getById($driver->id, $organizationId);

        return ApiResponse::success(new DriverResource($driver), 'messages.driver_retrieved_successfully');
    }

    #[OA\Post(
        path: '/drivers/{driver}',
        summary: 'Update a driver profile',
        description: 'Update a driver profile. Drivers can update their own profile, while SuperAdmins can update any driver. The operation is performed within a database transaction. Supports both JSON and multipart/form-data for file uploads (photo and documents). When status is changed to "verified", the system validates that all driver documents are verified first. If status changes to "rejected", verification fields are set. When leaving verified/rejected states, verification fields are cleared. Documents can be uploaded during update and are processed in bulk. Photo uploads replace existing photos. The operation ensures data integrity and proper state transitions.',
        tags: ['Drivers'],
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
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID to update',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: [
                'application/json' => new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'emergency_contact_name', type: 'string', nullable: true),
                        new OA\Property(property: 'emergency_contact_phone', type: 'string', nullable: true),
                        new OA\Property(property: 'license_number', type: 'string', nullable: true),
                        new OA\Property(property: 'license_issue_date', type: 'string', format: 'date', nullable: true),
                        new OA\Property(property: 'license_expiry_date', type: 'string', format: 'date', nullable: true),
                        new OA\Property(property: 'license_class', type: 'string', nullable: true),
                        new OA\Property(property: 'license_type', type: 'string', nullable: true),
                        new OA\Property(property: 'license_issuing_state', type: 'string', nullable: true),
                        new OA\Property(property: 'license_issuing_country', type: 'string', nullable: true),
                        new OA\Property(property: 'status', type: 'string', enum: ['pending', 'verified', 'rejected', 'suspended'], nullable: true),
                        new OA\Property(property: 'availability_status', type: 'string', enum: ['available', 'busy', 'offline'], nullable: true),
                        new OA\Property(property: 'rating', type: 'number', format: 'float', nullable: true),
                        new OA\Property(property: 'current_lat', type: 'number', format: 'float', nullable: true),
                        new OA\Property(property: 'current_lng', type: 'number', format: 'float', nullable: true),
                        new OA\Property(property: 'current_address', type: 'string', nullable: true),
                    ]
                ),
                'multipart/form-data' => new OA\MediaType(
                    mediaType: 'multipart/form-data',
                    schema: new OA\Schema(
                        type: 'object',
                        properties: [
                            new OA\Property(property: 'photo', type: 'string', format: 'binary', nullable: true, description: 'Driver profile photo'),
                            new OA\Property(property: 'documents', type: 'array', nullable: true, description: 'Array of documents. Format: documents[0][file], documents[0][type], etc.', items: new OA\Items(
                                type: 'object',
                                properties: [
                                    new OA\Property(property: 'file', type: 'string', format: 'binary'),
                                    new OA\Property(property: 'type', type: 'string'),
                                ]
                            )),
                        ]
                    )
                ),
            ]
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Driver updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Driver updated successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Driver'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Must be own profile or SuperAdmin'),
            new OA\Response(response: 404, description: 'Driver not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function update(UpdateDriverRequest $request, Driver $driver): JsonResponse
    {
        $data = $request->validated();
        $documents = $data['documents'] ?? [];
        unset($data['documents']);

        $photo = $request->file('photo');
        $criminalRecordFile = $request->file('criminal_record_file');
        $drugTestFile = $request->file('drug_test_file');
        $driver = $this->driverService->update($driver, $data, $request->user()?->id, $documents, $photo, $criminalRecordFile, $drugTestFile);

        return ApiResponse::success(
            new DriverResource($driver),
            'messages.driver_updated_successfully'
        );
    }

    #[OA\Delete(
        path: '/drivers/{driver}',
        summary: 'Delete a driver',
        tags: ['Drivers'],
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
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 204,
                description: 'Driver deleted successfully'
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'Driver not found'),
        ]
    )]
    public function destroy(Driver $driver): JsonResponse
    {
        $organizationId = request()->user()?->organizationScopeId();
        if ($organizationId !== null) {
            $this->driverService->getById($driver->id, $organizationId); // Verify access (throws 404 if not in org)
        }
        $this->driverService->delete($driver);

        return ApiResponse::noContent();
    }

    #[OA\Post(
        path: '/drivers/import',
        summary: 'Import drivers from Excel file',
        description: 'Import multiple drivers from an Excel file (.xlsx, .xls, or .csv). The file should contain a header row with column names in English or Arabic. Creates users automatically if they do not exist. Returns a summary of imported and failed rows.',
        tags: ['Drivers'],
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
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    type: 'object',
                    properties: [
                        new OA\Property(
                            property: 'file',
                            type: 'string',
                            format: 'binary',
                            description: 'Excel file (.xlsx, .xls, or .csv) containing driver data'
                        ),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Drivers imported successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'تم استيراد السائقين بنجاح'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'imported', type: 'integer', example: 10),
                                new OA\Property(property: 'failed', type: 'integer', example: 2),
                                new OA\Property(
                                    property: 'failures',
                                    type: 'array',
                                    items: new OA\Items(
                                        type: 'object',
                                        properties: [
                                            new OA\Property(property: 'row', type: 'integer', example: 5),
                                            new OA\Property(property: 'errors', type: 'array', items: new OA\Items(type: 'string')),
                                            new OA\Property(property: 'values', type: 'array', items: new OA\Items(type: 'string')),
                                        ]
                                    )
                                ),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function import(\Illuminate\Http\Request $request): JsonResponse
    {
        $request->validate([
            'file' => 'required|file|mimes:xlsx,xls,csv|max:10240', // 10MB max
        ]);

        try {
            $file = $request->file('file');
            
            $import = new \App\Imports\DriversImport();
            \Maatwebsite\Excel\Facades\Excel::import($import, $file);

            $imported = $import->getRowCount() ?? 0;
            $failures = $import->failures();

            $response = [
                'imported' => $imported,
                'failed' => count($failures),
                'failures' => [],
            ];

            if (count($failures) > 0) {
                foreach ($failures as $failure) {
                    $response['failures'][] = [
                        'row' => $failure->row(),
                        'errors' => $failure->errors(),
                        'values' => $failure->values(),
                    ];
                }
            }

            return ApiResponse::success(
                $response,
                trans('messages.drivers.imported_successfully', ['count' => $imported], 'ar') ?: "تم استيراد {$imported} سائق بنجاح",
                200
            );
        } catch (\Exception $e) {
            return ApiResponse::error(
                trans('messages.drivers.import_failed', ['error' => $e->getMessage()], 'ar') ?: "فشل استيراد السائقين: {$e->getMessage()}",
                ['error' => $e->getMessage()],
                500
            );
        }
    }

    #[OA\Delete(
        path: '/drivers/{driver}/block',
        operationId: 'driversBlock',
        summary: 'حظر سائق (Block driver)',
        description: <<<'MD'
Blocks a driver by soft-deleting their user account.
The `blocked_by` field records who performed the block.

If the platform SuperAdmin (`organization_id = null`) blocks the driver,
the organization will NOT be able to unblock them — only a SuperAdmin can.
MD
        ,
        tags: ['Drivers'],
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
                name: 'Accept-Language',
                in: 'header',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Driver blocked successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Driver blocked successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Driver'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Driver not found'),
            new OA\Response(response: 422, description: 'Driver is already blocked'),
        ]
    )]
    public function block(Driver $driver): JsonResponse
    {
        $organizationId = request()->user()?->organizationScopeId();
        if ($organizationId !== null) {
            $this->driverService->getById($driver->id, $organizationId);
        }

        $user = $driver->user;
        if (! $user) {
            return ApiResponse::error(trans('messages.user_not_found'), null, 404);
        }

        $this->userService->delete($user);

        $driver->refresh();
        $driver->load(['user' => fn($q) => $q->withTrashed(), 'documents', 'vehicles', 'verifier:id,name,email', 'organization', 'governorate']);

        return ApiResponse::success(new DriverResource($driver), 'messages.driver_blocked_successfully');
    }

    #[OA\Post(
        path: '/drivers/{driver}/unblock',
        operationId: 'driversUnblock',
        summary: 'إلغاء حظر سائق (Unblock driver)',
        description: <<<'MD'
Restores a blocked driver's user account.

**Block hierarchy:** If the driver was blocked by the platform SuperAdmin
(`organization_id = null`), only a SuperAdmin can unblock.
Organization staff cannot unblock drivers blocked by the platform.
MD
        ,
        tags: ['Drivers'],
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
                name: 'Accept-Language',
                in: 'header',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Driver unblocked successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Driver unblocked successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Driver'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Cannot unblock driver blocked by SuperAdmin'),
            new OA\Response(response: 404, description: 'Driver not found'),
            new OA\Response(response: 422, description: 'Driver is not blocked'),
        ]
    )]
    public function unblock(Driver $driver): JsonResponse
    {
        $organizationId = request()->user()?->organizationScopeId();
        if ($organizationId !== null) {
            $this->driverService->getById($driver->id, $organizationId);
        }

        $user = User::withTrashed()->find($driver->user_id);
        if (! $user) {
            return ApiResponse::error(trans('messages.user_not_found'), null, 404);
        }

        $this->userService->restore($user);

        $driver->refresh();
        $driver->load(['user' => fn($q) => $q->withTrashed(), 'documents', 'vehicles', 'verifier:id,name,email', 'organization', 'governorate']);

        return ApiResponse::success(new DriverResource($driver), 'messages.driver_unblocked_successfully');
    }
}
