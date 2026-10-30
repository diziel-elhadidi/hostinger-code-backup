<?php

namespace App\Services\Driver;

use App\Enums\Document\Category;
use App\Enums\Document\Type;
use App\Enums\Document\VerificationStatus;
use App\Models\Driver;
use App\Models\DriverDocument;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class DriverDocumentService
{
    /**
     * Default disk for storing driver documents.
     */
    private const DEFAULT_DISK = 'local';

    /**
     * Base path for driver documents.
     */
    private const BASE_PATH = 'drivers/documents';

    /**
     * Maximum file size in bytes (10MB).
     */
    private const MAX_FILE_SIZE = 10485760;

    /**
     * Allowed mime types.
     */
    private const ALLOWED_MIME_TYPES = [
        'image/jpeg',
        'image/png',
        'image/jpg',
        'image/webp',
        'image/heic',
        'image/heif',
        'application/pdf',
        'application/x-pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];

    /**
     * Fallback when servers report generic octet-stream but the extension is known.
     *
     * @var list<string>
     */
    private const ALLOWED_EXTENSIONS = [
        'pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'doc', 'docx',
    ];

    /**
     * Get all documents for a driver with pagination.
     */
    public function getByDriver(Driver $driver, ?int $perPage = null): LengthAwarePaginator
    {
        return DriverDocument::query()
            ->where('driver_id', $driver->id)
            ->with(['verifier:id,name,email'])
            ->latest()
            ->paginate($perPage ?? 15);
    }

    /**
     * Get a single document by ID.
     */
    public function getById(int $id): DriverDocument
    {
        return DriverDocument::query()
            ->with([
                'driver:id,user_id,status',
                'verifier:id,name,email',
            ])
            ->findOrFail($id);
    }

    /**
     * Upload multiple documents in bulk.
     *
     * @param  array<int, array{file: UploadedFile, type: string, category?: string, document_number?: string, issue_date?: string, expiry_date?: string, issuing_authority?: string, is_required?: bool, is_sensitive?: bool, metadata?: array}>  $documents
     * @return array<int, DriverDocument>
     */
    public function createBulk(Driver $driver, array $documents): array
    {
        return DB::transaction(function () use ($driver, $documents) {
            $createdDocuments = [];

            foreach ($documents as $documentData) {
                $file = $documentData['file'];
                $data = array_filter($documentData, fn ($key) => $key !== 'file', ARRAY_FILTER_USE_KEY);

                $createdDocuments[] = $this->create($driver, $file, $data);
            }

            return $createdDocuments;
        });
    }

    /**
     * Upload and create a new document.
     *
     * @param  array<string, mixed>  $data
     */
    public function create(Driver $driver, UploadedFile $file, array $data): DriverDocument
    {
        return DB::transaction(function () use ($driver, $file, $data) {
            // Validate file
            $this->validateFile($file);

            // Convert type string to enum
            $type = isset($data['type']) ? Type::from($data['type']) : Type::Other;

            // Generate file path
            $path = $this->storeFile($driver, $file, $type);

            // Get category
            $category = isset($data['category'])
                ? Category::from($data['category'])
                : $this->getCategoryFromType($type);

            // Create document record
            $document = DriverDocument::create([
                'driver_id' => $driver->id,
                'type' => $type,
                'category' => $category,
                'name' => $this->generateFileName($file, $type),
                'path' => $path,
                'disk' => self::DEFAULT_DISK,
                'original_name' => $file->getClientOriginalName(),
                'size' => $file->getSize(),
                'mime_type' => $file->getMimeType(),
                'document_number' => $data['document_number'] ?? null,
                'issue_date' => $data['issue_date'] ?? null,
                'expiry_date' => $data['expiry_date'] ?? null,
                'issuing_authority' => $data['issuing_authority'] ?? null,
                'verification_status' => VerificationStatus::Pending,
                'is_required' => $data['is_required'] ?? false,
                'is_sensitive' => $data['is_sensitive'] ?? false,
                'metadata' => $data['metadata'] ?? null,
            ]);

            return $document->load(['verifier:id,name,email']);
        });
    }

    /**
     * Update an existing document.
     *
     * @param  array<string, mixed>  $data
     */
    public function update(DriverDocument $document, array $data, ?UploadedFile $file = null): DriverDocument
    {
        return DB::transaction(function () use ($document, $data, $file) {
            // Convert type string to enum if provided
            if (isset($data['type'])) {
                $data['type'] = Type::from($data['type']);
                // Auto-update category if type changed and category not explicitly set
                if (! isset($data['category'])) {
                    $data['category'] = $this->getCategoryFromType($data['type']);
                }
            }

            // Convert category string to enum if provided
            if (isset($data['category'])) {
                $data['category'] = Category::from($data['category']);
            }

            // If new file is provided, replace the old one
            if ($file) {
                $this->validateFile($file);
                $this->deleteFile($document);
                $type = $data['type'] ?? $document->type;
                $data['path'] = $this->storeFile($document->driver, $file, $type);
                $data['name'] = $this->generateFileName($file, $type);
                $data['original_name'] = $file->getClientOriginalName();
                $data['size'] = $file->getSize();
                $data['mime_type'] = $file->getMimeType();
            }

            $document->update($data);

            return $document->fresh([
                'driver:id,user_id,status',
                'verifier:id,name,email',
            ]);
        });
    }

    /**
     * Verify a document.
     */
    public function verify(DriverDocument $document, int $verifiedBy, ?string $rejectionReason = null): DriverDocument
    {
        return DB::transaction(function () use ($document, $verifiedBy, $rejectionReason) {
            $status = $rejectionReason
                ? VerificationStatus::Rejected
                : VerificationStatus::Verified;

            $updateData = [
                'verification_status' => $status,
                'verified_at' => now(),
                'verified_by' => $verifiedBy,
            ];

            // Only set rejection_reason if document is being rejected
            if ($rejectionReason) {
                $updateData['rejection_reason'] = $rejectionReason;
            } else {
                // Clear rejection reason if verifying
                $updateData['rejection_reason'] = null;
            }

            $document->update($updateData);

            return $document->fresh(['verifier:id,name,email']);
        });
    }

    /**
     * Delete a document and its file.
     */
    public function delete(DriverDocument $document): bool
    {
        return DB::transaction(function () use ($document) {
            $this->deleteFile($document);

            return $document->delete();
        });
    }

    /**
     * Get document file download response.
     */
    public function download(DriverDocument $document)
    {
        if (! Storage::disk($document->disk)->exists($document->path)) {
            throw new \Symfony\Component\HttpKernel\Exception\NotFoundHttpException(trans('messages.document_file_not_found'));
        }

        return Storage::disk($document->disk)->download(
            $document->path,
            $document->original_name
        );
    }

    /**
     * Store file and return the path.
     */
    private function storeFile(Driver $driver, UploadedFile $file, ?Type $type = null): string
    {
        $folder = self::BASE_PATH.'/'.$driver->id;
        $extension = $file->getClientOriginalExtension() ?: $this->getExtensionFromMimeType($file->getMimeType());
        $fileName = Str::uuid().'.'.$extension;

        $path = $file->storeAs($folder, $fileName, self::DEFAULT_DISK);

        if (! $path) {
            throw new \RuntimeException(trans('messages.document_file_store_failed'));
        }

        return $path;
    }

    /**
     * Get file extension from mime type as fallback.
     */
    private function getExtensionFromMimeType(string $mimeType): string
    {
        return match ($mimeType) {
            'image/jpeg', 'image/jpg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            'image/heic', 'image/heif' => 'heic',
            'application/pdf', 'application/x-pdf' => 'pdf',
            'application/msword' => 'doc',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
            default => 'bin',
        };
    }

    /**
     * Delete file from storage.
     */
    private function deleteFile(DriverDocument $document): void
    {
        if (Storage::disk($document->disk)->exists($document->path)) {
            Storage::disk($document->disk)->delete($document->path);
        }
    }

    /**
     * Validate uploaded file.
     */
    private function validateFile(UploadedFile $file): void
    {
        if (! $file->isValid()) {
            throw ValidationException::withMessages([
                'file' => [trans('validation.uploaded', ['attribute' => trans('validation.attributes.file')])],
            ]);
        }

        if ($file->getSize() > self::MAX_FILE_SIZE) {
            throw ValidationException::withMessages([
                'file' => [trans('validation.document_file_size_exceeded', ['max' => '10MB'])],
            ]);
        }

        if (! $this->isPermittedDocumentFile($file)) {
            throw ValidationException::withMessages([
                'file' => [trans('validation.document_file_type_not_allowed')],
            ]);
        }
    }

    private function isPermittedDocumentFile(UploadedFile $file): bool
    {
        $candidates = array_unique(array_filter(array_map(
            static fn (string $m): string => strtolower($m),
            array_filter([
                $file->getMimeType(),
                $file->getClientMimeType(),
            ])
        )));

        foreach ($candidates as $mime) {
            if (in_array($mime, self::ALLOWED_MIME_TYPES, true)) {
                return true;
            }
        }

        $ext = strtolower((string) $file->getClientOriginalExtension());
        if ($ext === 'jpeg') {
            $ext = 'jpg';
        }

        return in_array($ext, self::ALLOWED_EXTENSIONS, true);
    }

    /**
     * Generate file name based on type.
     */
    private function generateFileName(UploadedFile $file, ?Type $type = null): string
    {
        $baseName = $type ? $type->value : 'document';
        $extension = $file->getClientOriginalExtension();

        return $baseName.'_'.now()->format('Y-m-d_His').'.'.$extension;
    }

    /**
     * Get category from document type.
     */
    private function getCategoryFromType(Type $type): Category
    {
        return match ($type) {
            Type::DriversLicense,
            Type::CommercialLicense => Category::License,
            Type::VehicleRegistration,
            Type::VehicleInspection,
            Type::VehiclePermit,
            Type::VehiclePhoto => Category::Vehicle,
            Type::InsuranceCertificate => Category::Insurance,
            Type::BackgroundCheck,
            Type::DrugTest => Category::Legal,
            Type::ProfilePhoto => Category::Photo,
            Type::BankStatement,
            Type::TaxDocument => Category::Financial,
            Type::IdentityProof,
            Type::Passport,
            Type::ResidencePermit => Category::Identity,
            Type::AddressProof => Category::Identity,
            Type::MedicalCertificate => Category::Medical,
            default => Category::Other,
        };
    }
}
