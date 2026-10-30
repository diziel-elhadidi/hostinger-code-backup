<?php

namespace App\Events\Trip;

use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\User;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class TripOfferRejected
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    /**
     * Create a new event instance.
     */
    public function __construct(
        public Trip $trip,
        public TripOffer $offer,
        public User $user,
        public ?string $reason = null
    ) {}
}

