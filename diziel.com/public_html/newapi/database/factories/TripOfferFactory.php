<?php

namespace Database\Factories;

use App\Enums\TripOffer\Status;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\Vehicle;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\TripOffer>
 */
class TripOfferFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'trip_id' => Trip::factory(),
            'driver_id' => Driver::factory(),
            'vehicle_id' => Vehicle::factory(),
            'offered_price' => $this->faker->randomFloat(2, 10, 500),
            'notes' => $this->faker->optional()->sentence(),
            'status' => Status::Pending->value,
            'accepted_at' => null,
            'rejected_at' => null,
        ];
    }

    /**
     * Indicate that the offer is pending.
     */
    public function pending(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Pending->value,
        ]);
    }

    /**
     * Indicate that the offer is accepted.
     */
    public function accepted(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Accepted->value,
            'accepted_at' => now(),
        ]);
    }

    /**
     * Indicate that the offer is rejected.
     */
    public function rejected(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Rejected->value,
            'rejected_at' => now(),
        ]);
    }

    /**
     * Indicate that the offer is withdrawn.
     */
    public function withdrawn(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Withdrawn->value,
        ]);
    }
}

