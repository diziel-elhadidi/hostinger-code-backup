<?php

namespace App\Http\Resources\Notification;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class NotificationResource extends JsonResource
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
            'title' => $this->title,
            'body' => $this->body,
            'target_type' => $this->target_type,
            'target_user' => $this->whenLoaded('targetUser', fn () => [
                'id' => $this->targetUser->id,
                'name' => $this->targetUser->name,
                'email' => $this->targetUser->email,
                'phone' => $this->targetUser->phone,
            ]),
            'target_driver' => $this->whenLoaded('targetDriver', fn () => [
                'id' => $this->targetDriver->id,
                'user' => [
                    'id' => $this->targetDriver->user->id,
                    'name' => $this->targetDriver->user->name,
                    'email' => $this->targetDriver->user->email ?? null,
                    'phone' => $this->targetDriver->user->phone,
                ],
            ]),
            'sent_count' => $this->sent_count,
            'total_count' => $this->total_count,
            'data' => $this->data,
            'sender' => $this->whenLoaded('sender', fn () => [
                'id' => $this->sender->id,
                'name' => $this->sender->name,
                'email' => $this->sender->email,
            ]),
            'recipients' => $this->whenLoaded('recipients', fn () => $this->recipients->map(fn ($recipient) => [
                'id' => $recipient->id,
                'user' => [
                    'id' => $recipient->user->id,
                    'name' => $recipient->user->name,
                    'email' => $recipient->user->email,
                ],
                'sent_successfully' => $recipient->sent_successfully,
                'error_message' => $recipient->error_message,
                'sent_at' => $recipient->sent_at?->toISOString(),
            ])),
            'sent_at' => $this->sent_at?->toISOString(),
            'created_at' => $this->created_at->toISOString(),
            'updated_at' => $this->updated_at->toISOString(),
        ];
    }
}
