<?php

namespace App\Http\Resources\Rating;

use App\Http\Resources\User\UserResource;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TripRatingResource extends JsonResource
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
            'trip_id' => $this->trip_id,
            'trip' => $this->whenLoaded('trip'),
            'rated_by_user_id' => $this->rated_by_user_id,
            'rated_by' => new UserResource($this->whenLoaded('ratedBy')),
            'rated_driver_id' => $this->rated_driver_id,
            'rated_driver' => $this->whenLoaded('ratedDriver'),
            'rated_user_id' => $this->rated_user_id,
            'rated_user' => new UserResource($this->whenLoaded('ratedUser')),
            'overall_rating' => (float) $this->overall_rating,
            'punctuality_rating' => $this->punctuality_rating ? (float) $this->punctuality_rating : null,
            'service_rating' => $this->service_rating ? (float) $this->service_rating : null,
            'cleanliness_rating' => $this->cleanliness_rating ? (float) $this->cleanliness_rating : null,
            'communication_rating' => $this->communication_rating ? (float) $this->communication_rating : null,
            'safety_rating' => $this->safety_rating ? (float) $this->safety_rating : null,
            'courtesy_rating' => $this->courtesy_rating ? (float) $this->courtesy_rating : null,
            'review_text' => $this->review_text,
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}

