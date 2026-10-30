<?php

namespace App\Http\Resources\Driver;

use App\Helpers\ImageUrlHelper;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class DriverDocumentResource extends JsonResource
{

    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'driver_id' => $this->driver_id,
            'type' => $this->type?->value,
            'category' => $this->category?->value,
            'name' => $this->name,
            'path' => $this->path,
            'disk' => $this->disk,
            'original_name' => $this->original_name,
            'size' => $this->size,
            'mime_type' => $this->mime_type,
            'document_number' => $this->document_number,
            'issue_date' => $this->issue_date?->format('Y-m-d'),
            'expiry_date' => $this->expiry_date?->format('Y-m-d'),
            'issuing_authority' => $this->issuing_authority,
            'verification_status' => $this->verification_status?->value,
            'verified_at' => $this->verified_at?->toIso8601String(),
            'verified_by' => $this->verified_by,
            'verifier' => $this->whenLoaded('verifier', fn () => [
                'id' => $this->verifier->id,
                'name' => $this->verifier->name,
                'email' => $this->verifier->email,
            ]),
            'rejection_reason' => $this->when($this->isRejected(), $this->rejection_reason),
            'is_required' => $this->is_required,
            'is_sensitive' => $this->is_sensitive,
            'metadata' => $this->metadata,
            // Return relative file path with storage prefix for image previews (e.g., "storage/drivers/documents/xxx.pdf")
            // Frontend will handle constructing full URL using VITE_BACKEND_URL
            'file_path' => ImageUrlHelper::normalize($this->path),
            'download_url' => $this->when($request->user(), fn () => route('v1.drivers.documents.download', [
                'driver' => $this->driver_id,
                'document' => $this->id,
            ])),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
            'deleted_at' => $this->deleted_at?->toIso8601String(),
        ];
    }
}
