<?php

namespace Database\Factories;

use App\Enums\Trip\Status;
use App\Models\User;
use App\Models\VehicleType;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Trip>
 */
class TripFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'trip_title' => $this->faker->optional()->sentence(3),
            'status' => Status::Pending->value,
            'pickup_address' => $this->faker->address(),
            'pickup_lat' => $this->faker->latitude(),
            'pickup_lng' => $this->faker->longitude(),
            'pickup_date' => $this->faker->optional()->dateTimeBetween('+1 hour', '+1 week'),
            'destination_address' => $this->faker->address(),
            'destination_lat' => $this->faker->latitude(),
            'destination_lng' => $this->faker->longitude(),
            'destination_date' => $this->faker->optional()->dateTimeBetween('+2 hours', '+1 week'),
            'vehicle_type_id' => VehicleType::inRandomOrder()->first()?->id ?? VehicleType::factory(),
            'base_price' => $this->faker->randomFloat(2, 10, 500),
            'scheduled_at' => $this->faker->dateTimeBetween('+1 day', '+1 month'),
            'description' => $this->faker->optional()->sentence(),
            'notes' => $this->faker->optional()->paragraph(),
            'weight' => $this->faker->optional()->randomElement(['10 kg', '25 kg', '50 kg', '100 kg', '200 kg']),
            'material' => $this->faker->optional()->randomElement(['Documents', 'Fragile items', 'Furniture', 'Electronics', 'Clothing']),
            'accepted_driver_id' => null,
            'accepted_vehicle_id' => null,
            'accepted_at' => null,
            'started_at' => null,
            'completed_at' => null,
            'cancelled_at' => null,
            'cancelled_by' => null,
            'cancellation_reason' => null,
        ];
    }

    /**
     * Indicate that the trip is pending.
     */
    public function pending(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Pending->value,
        ]);
    }

    /**
     * Indicate that the trip is accepted.
     */
    public function accepted(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Accepted->value,
            'accepted_at' => now(),
        ]);
    }

    /**
     * Indicate that the trip is started.
     */
    public function started(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Started->value,
            'started_at' => now(),
        ]);
    }

    /**
     * Indicate that the trip is completed.
     */
    public function completed(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Completed->value,
            'completed_at' => now(),
        ]);
    }

    /**
     * Indicate that the trip is cancelled.
     */
    public function cancelled(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Cancelled->value,
            'cancelled_at' => now(),
            'cancelled_by' => User::factory()->create()->id,
            'cancellation_reason' => $this->faker->sentence(),
        ]);
    }

    /**
     * Indicate that the trip has all optional fields filled.
     */
    public function withAllFields(): static
    {
        return $this->state(fn (array $attributes) => [
            'trip_title' => $this->faker->sentence(3),
            'description' => $this->faker->paragraph(),
            'notes' => $this->faker->paragraph(),
            'weight' => $this->faker->randomElement(['10 kg', '25 kg', '50 kg', '100 kg', '200 kg']),
            'material' => $this->faker->randomElement(['Documents', 'Fragile items', 'Furniture', 'Electronics', 'Clothing']),
            'pickup_date' => $this->faker->dateTimeBetween('+1 hour', '+1 week'),
            'destination_date' => $this->faker->dateTimeBetween('+2 hours', '+1 week'),
        ]);
    }
}
