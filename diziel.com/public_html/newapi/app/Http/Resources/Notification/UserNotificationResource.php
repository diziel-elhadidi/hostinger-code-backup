<?php

namespace App\Http\Resources\Notification;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class UserNotificationResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $notification = $this->notification;

        return [
            'id' => $notification->id,
            'title' => $notification->title,
            'body' => $notification->body,
            'data' => $notification->data,
            'sent_successfully' => $this->sent_successfully,
            'sent_at' => $this->sent_at?->toISOString(),
            'read_at' => $this->read_at?->toISOString(),
            'is_read' => $this->read_at !== null,
            'created_at' => $notification->created_at->toISOString(),
        ];
    }
}
