<?php

namespace App\Services\Driver;

use App\Enums\UserType;
use App\Models\Driver;
use App\Models\User;
use App\Services\User\UserService;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class DriverService
{
    use AppliesFilters;
    use HandlesPagination;

    public function __construct(
        private readonly DriverDocumentService $documentService,
        private readonly UserService $userService
    ) {}

    /**
     * Get all drivers with pagination.
     *
     * @param  int|null  $organizationId  When set (TenantAdmin), filter drivers by organization
     */
    public function getAll(?int $perPage = null, ?int $organizationId = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = Driver::query()
            ->with(['user' => fn($q) => $q->withTrashed(), 'verifier', 'documents.verifier', 'governorate']);

        if ($organizationId !== null) {
            $query->forOrganization($organizationId);
        }

        // Apply filters if needed (can be extended later)
        $this->applyFilters($query);

        // Apply sorting
        $query->latest();

        return $query->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Apply filters to the query.
     *
     * @param  \Illuminate\Database\Eloquent\Builder  $query
     */
    private function applyFilters($query): void
    {
        // Filter by name (checks both driver model and user relation)
        $this->applyLikeFilterOnModelOrRelation($query, 'name', 'user');

        // Filter by email (checks both driver model and user relation)
        $this->applyLikeFilterOnModelOrRelation($query, 'email', 'user');

        // Filter by phone (checks both driver model and user relation)
        $this->applyLikeFilterOnModelOrRelation($query, 'phone', 'user');

        // Filter by status (exact match)
        $this->applyExactFilter($query, 'status');

        // Filter by availability_status (exact match)
        $this->applyExactFilter($query, 'availability_status');

        // Filter by license_number (partial match)
        $this->applyLikeFilter($query, 'license_number');
    }

    /**
     * Get a single driver by ID.
     *
     * @param  int|null  $organizationId  When set (TenantAdmin), ensure driver belongs to organization
     */
    public function getById(int $id, ?int $organizationId = null): Driver
    {
        $query = Driver::query()
            ->with(['user' => fn($q) => $q->withTrashed(), 'verifier', 'documents.verifier', 'governorate']);

        if ($organizationId !== null) {
            $query->forOrganizationOrPlatform($organizationId);
        }

        return $query->findOrFail($id);
    }

    /**
     * Create a new driver with optional user creation and document processing.
     *
     * @param  array<string, mixed>  $data
     * @param  array<int, array{file: UploadedFile, type: string, category?: string, document_number?: string, issue_date?: string, expiry_date?: string, issuing_authority?: string, is_required?: bool, is_sensitive?: bool, metadata?: array}>|null  $documents  Optional documents to upload
     * @param  UploadedFile|null  $photo  Optional photo file
     * @param  UploadedFile|null  $criminalRecordFile  Optional criminal record file
     * @param  UploadedFile|null  $drugTestFile  Optional drug test file
     * @param  int|null  $organizationId  When set (TenantAdmin), assign driver to organization
     */
    public function create(array $data, ?array $documents = null, ?UploadedFile $photo = null, ?UploadedFile $criminalRecordFile = null, ?UploadedFile $drugTestFile = null, ?int $organizationId = null): Driver
    {
        return DB::transaction(function () use ($data, $documents, $photo, $criminalRecordFile, $drugTestFile, $organizationId) {
            // If user fields are provided (name and password), create user first
            // Email is now optional
            if (isset($data['name']) && isset($data['password'])) {
                $user = $this->createUser($data, $photo, $organizationId);
                $data['user_id'] = $user->id;
            }

            // Extract documents if provided
            $documents = $documents ?? ($data['documents'] ?? []);
            unset($data['documents']);

            // Handle file uploads
            if ($criminalRecordFile) {
                $data['criminal_record_file'] = $this->storeFile($criminalRecordFile, 'drivers/criminal_records');
            }
            if ($drugTestFile) {
                $data['drug_test_file'] = $this->storeFile($drugTestFile, 'drivers/drug_tests');
            }

            // Extract only driver-specific fields
            $driverData = $this->extractDriverData($data);
            if ($organizationId !== null) {
                $driverData['organization_id'] = $organizationId;
            }

            $driver = Driver::query()->create($driverData);

            // Process documents if provided
            if (! empty($documents)) {
                $this->processDocuments($driver, $documents);
            }

            return $driver->load(['user' => fn($q) => $q->withTrashed(), 'verifier', 'documents.verifier', 'governorate']);
        });
    }

    /**
     * Update an existing driver.
     *
     * Updates driver data within a database transaction for consistency.
     *
     * @param  array<string, mixed>  $data
     * @param  array<int, array{file: UploadedFile, type: string, category?: string, document_number?: string, issue_date?: string, expiry_date?: string, issuing_authority?: string, is_required?: bool, is_sensitive?: bool, metadata?: array}>|null  $documents  Optional documents to upload
     * @param  UploadedFile|null  $photo  Optional photo file
     * @param  UploadedFile|null  $criminalRecordFile  Optional criminal record file
     * @param  UploadedFile|null  $drugTestFile  Optional drug test file
     */
    public function update(Driver $driver, array $data, ?int $userId = null, ?array $documents = null, ?UploadedFile $photo = null, ?UploadedFile $criminalRecordFile = null, ?UploadedFile $drugTestFile = null): Driver
    {
        return DB::transaction(function () use ($driver, $data, $userId, $documents, $photo, $criminalRecordFile, $drugTestFile) {
            $actor = Auth::user();
            if ($actor?->isDriver() && (int) $actor->driver?->id === (int) $driver->id) {
                unset($data['sees_consumer_trips']);
            }

            // Extract documents if provided
            $documents = $documents ?? ($data['documents'] ?? []);
            unset($data['documents']);

            // Handle user update if user exists and user fields are provided
            if ($driver->user && (isset($data['name']) || isset($data['email']) || isset($data['phone']) || isset($data['date_of_birth']) || isset($data['gender']) || isset($data['city']) || isset($data['state']) || isset($data['postal_code']) || isset($data['country']) || $photo || isset($data['remove_photo']))) {
                $userData = $this->extractUserData($data);
                $this->userService->update($driver->user, $userData, $photo);
            }

            // Handle file uploads - delete old files if new ones are uploaded
            if ($criminalRecordFile) {
                // Delete old file if exists
                if ($driver->criminal_record_file) {
                    Storage::disk('public')->delete($driver->criminal_record_file);
                }
                $data['criminal_record_file'] = $this->storeFile($criminalRecordFile, 'drivers/criminal_records');
            }
            if ($drugTestFile) {
                // Delete old file if exists
                if ($driver->drug_test_file) {
                    Storage::disk('public')->delete($driver->drug_test_file);
                }
                $data['drug_test_file'] = $this->storeFile($drugTestFile, 'drivers/drug_tests');
            }

            // Handle status changes for verification states
            if (isset($data['status'])) {
                $newStatus = $data['status'];
                $currentStatus = $driver->status?->value;

                // If status is changing to verified, validate that all documents are verified first
                if ($newStatus === 'verified' && $newStatus !== $currentStatus) {
                    $this->validateAllDocumentsVerified($driver);
                    $data['verified_at'] = now();
                    if ($userId !== null) {
                        $data['verified_by'] = $userId;
                    }
                }
                // If status is changing to rejected, set verified_at and verified_by
                elseif ($newStatus === 'rejected' && $newStatus !== $currentStatus) {
                    $data['verified_at'] = now();
                    if ($userId !== null) {
                        $data['verified_by'] = $userId;
                    }
                }
                // If status is changing from verified/rejected to something else, clear verification fields
                elseif (in_array($currentStatus, ['verified', 'rejected'], true) && ! in_array($newStatus, ['verified', 'rejected'], true)) {
                    $data['verified_at'] = null;
                    $data['verified_by'] = null;
                    // Clear verification notes when leaving verified/rejected states
                    if (! isset($data['verification_notes'])) {
                        $data['verification_notes'] = null;
                    }
                }
            }

            // Extract only driver-specific fields for update
            $driverData = $this->extractDriverData($data);
            $driver->update($driverData);

            // Process documents if provided
            if (! empty($documents)) {
                $this->processDocuments($driver, $documents);
            }

            return $driver->fresh(['user' => fn($q) => $q->withTrashed(), 'verifier', 'documents.verifier', 'governorate']);
        });
    }

    /**
     * Delete a driver.
     */
    public function delete(Driver $driver): bool
    {
        return DB::transaction(function () use ($driver) {
            return $driver->delete();
        });
    }

    /**
     * Create a user for the driver.
     *
     * @param  array<string, mixed>  $data
     * @param  UploadedFile|null  $photo  Optional photo file
     */
    private function createUser(array $data, ?UploadedFile $photo = null, ?int $organizationId = null): User
    {
        $userData = [
            'name' => $data['name'],
            'email' => $data['email'] ?? null,
            'password' => $data['password'],
            'type' => UserType::Driver,
            'phone' => $data['phone'] ?? null,
            'date_of_birth' => $data['date_of_birth'] ?? null,
            'gender' => $data['gender'] ?? null,
            'address' => $data['address'] ?? null,
            'city' => $data['city'] ?? null,
            'state' => $data['state'] ?? null,
            'postal_code' => $data['postal_code'] ?? null,
            'country' => $data['country'] ?? null,
        ];

        return $this->userService->create($userData, $photo, $organizationId);
    }

    /**
     * Extract user fields from data array.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function extractUserData(array $data): array
    {
        $userFields = [
            'name', 'email', 'password', 'password_confirmation',
            'phone', 'date_of_birth', 'gender',
            'address', 'city', 'state', 'postal_code', 'country',
            'remove_photo',
        ];

        $userData = [];
        foreach ($userFields as $field) {
            if (isset($data[$field])) {
                $userData[$field] = $data[$field];
            }
        }

        return $userData;
    }

    /**
     * Validate that all driver documents are verified before allowing driver verification.
     * 
     * For each document type, at least one document must be verified.
     * This handles cases where there are duplicate documents of the same type.
     *
     * @throws \Illuminate\Http\Exceptions\HttpResponseException
     */
    private function validateAllDocumentsVerified(Driver $driver): void
    {
        // Load documents if not already loaded
        $driver->loadMissing('documents');

        // If driver has no documents, allow verification
        if ($driver->documents->isEmpty()) {
            return;
        }

        // Group documents by type
        $documentsByType = $driver->documents->groupBy(function ($document) {
            $type = $document->type;
            return is_object($type) ? $type->value : $type;
        });

        // Check each document type - at least one document of each type must be verified
        $unverifiedTypes = [];
        $unverifiedDocuments = collect();

        foreach ($documentsByType as $type => $documents) {
            // Check if at least one document of this type is verified
            $hasVerified = $documents->contains(function ($document) {
                return $document->verification_status?->value === 'verified';
            });

            // If no document of this type is verified, add all documents of this type to unverified list
            if (! $hasVerified) {
                $unverifiedTypes[] = $type;
                $unverifiedDocuments = $unverifiedDocuments->merge($documents);
            }
        }

        // If there are document types without any verified documents, throw an exception
        if (! empty($unverifiedTypes)) {
            $documentTypes = implode(', ', $unverifiedTypes);

            throw new \Illuminate\Http\Exceptions\HttpResponseException(
                response()->json([
                    'success' => false,
                    'message' => trans('messages.driver_verification_requires_all_documents_verified', [
                        'documents' => $documentTypes,
                    ]),
                    'data' => [
                        'unverified_documents' => $unverifiedDocuments->map(function ($doc) {
                            return [
                                'id' => $doc->id,
                                'type' => is_object($doc->type) ? $doc->type->value : $doc->type,
                                'verification_status' => is_object($doc->verification_status)
                                    ? $doc->verification_status->value
                                    : $doc->verification_status,
                            ];
                        })->unique('id')->values(),
                    ],
                ], 422)
            );
        }
    }

    /**
     * Extract only driver-specific fields from data array.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function extractDriverData(array $data): array
    {
        // Note: 'address' is now a driver field, not a user field
        $userFields = [
            'name', 'email', 'password', 'password_confirmation',
            'phone', 'photo_url', 'date_of_birth', 'gender',
            'city', 'state', 'postal_code', 'country',
        ];

        return array_filter($data, function ($key) use ($userFields) {
            return ! in_array($key, $userFields, true);
        }, ARRAY_FILTER_USE_KEY);
    }

    /**
     * Process and upload documents for a driver.
     *
     * @param  Driver  $driver  The driver to upload documents for
     * @param  array<int, array{file: UploadedFile, type: string, category?: string, document_number?: string, issue_date?: string, expiry_date?: string, issuing_authority?: string, is_required?: bool, is_sensitive?: bool, metadata?: array}>  $documents  Array of document data
     */
    private function processDocuments(Driver $driver, array $documents): void
    {
        if (empty($documents)) {
            return;
        }

        // Process documents array - each item should have 'file' and other metadata
        $processedDocuments = [];

        foreach ($documents as $document) {
            if (isset($document['file']) && $document['file'] instanceof UploadedFile) {
                $processedDocuments[] = [
                    'file' => $document['file'],
                    'type' => $document['type'] ?? 'other',
                    'category' => $document['category'] ?? null,
                    'document_number' => $document['document_number'] ?? null,
                    'issue_date' => $document['issue_date'] ?? null,
                    'expiry_date' => $document['expiry_date'] ?? null,
                    'issuing_authority' => $document['issuing_authority'] ?? null,
                    'is_required' => $document['is_required'] ?? false,
                    'is_sensitive' => $document['is_sensitive'] ?? false,
                    'metadata' => $document['metadata'] ?? null,
                ];
            }
        }

        if (! empty($processedDocuments)) {
            $this->documentService->createBulk($driver, $processedDocuments);
        }
    }

    /**
     * Store a file and return its path.
     *
     * @param  UploadedFile  $file  The file to store
     * @param  string  $directory  The directory to store the file in
     * @return string  The path to the stored file
     */
    private function storeFile(UploadedFile $file, string $directory): string
    {
        return $file->store($directory, 'public');
    }
}
