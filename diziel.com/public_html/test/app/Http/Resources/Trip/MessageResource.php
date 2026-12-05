<?php

namespace App\Http\Resources\Trip;

use App\Helpers\ImageUrlHelper;
use App\Http\Resources\User\UserResource;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class MessageResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $attachmentUrl = $this->attachment_url ? ImageUrlHelper::normalize($this->attachment_url) : null;

        return [
            'id' => $this->id,
            'trip_id' => $this->trip_id,
            'message' => $this->message,
            'attachment_url' => $attachmentUrl,
            'attachment_type' => $this->attachment_type,
            'is_read' => $this->is_read,
            'read_at' => $this->read_at?->toIso8601String(),
            'sender' => new UserResource($this->whenLoaded('sender')),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
