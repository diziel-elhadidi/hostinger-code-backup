<?php

namespace App\Traits;

use App\Models\Driver;
use App\Services\Driver\DriverDocumentService;
use Illuminate\Http\UploadedFile;

/**
 * Trait for processing driver documents in bulk.
 *
 * Provides a reusable method for processing and uploading multiple documents
 * during driver registration or creation.
 */
trait ProcessesDriverDocuments
{
    /**
     * Process and upload documents for a driver.
     *
     * @param  Driver  $driver  The driver to upload documents for
     * @param  array<int, array{file: UploadedFile, type: string, category?: string, document_number?: string, issue_date?: string, expiry_date?: string, issuing_authority?: string, is_required?: bool, is_sensitive?: bool, metadata?: array}>  $documents  Array of document data
     * @param  DriverDocumentService  $documentService  The document service instance
     */
    protected function processDriverDocuments(Driver $driver, array $documents, DriverDocumentService $documentService): void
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
            $documentService->createBulk($driver, $processedDocuments);
        }
    }
}
