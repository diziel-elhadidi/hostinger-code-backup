<?php

namespace Database\Factories;

use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripRating;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\TripRating>
 */
class TripRatingFactory extends Factory
{
    /**
     * The name of the factory's corresponding model.
     *
     * @var class-string<\Illuminate\Database\Eloquent\Model>
     */
    protected $model = TripRating::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        // Default: user rating driver (most common case)
        // Note: trip_id, rated_by_user_id, and rated_driver_id should be provided via state methods
        // or when calling the factory with specific values
        return [
            'trip_id' => Trip::factory(),
            'rated_by_user_id' => User::factory(),
            'rated_driver_id' => Driver::factory(), // Default to user rating driver
            'rated_user_id' => null,
            'overall_rating' => $this->faker->randomFloat(2, 1, 5),
            'punctuality_rating' => $this->faker->optional(0.7)->randomFloat(2, 1, 5),
            'service_rating' => $this->faker->optional(0.7)->randomFloat(2, 1, 5),
            'cleanliness_rating' => $this->faker->optional(0.7)->randomFloat(2, 1, 5),
            'communication_rating' => $this->faker->optional(0.7)->randomFloat(2, 1, 5),
            'safety_rating' => $this->faker->optional(0.7)->randomFloat(2, 1, 5),
            'courtesy_rating' => $this->faker->optional(0.7)->randomFloat(2, 1, 5),
            'review_text' => $this->faker->optional(0.6)->paragraph(2),
        ];
    }

    /**
     * Indicate that the rating is from a user rating a driver.
     */
    public function userRatingDriver(?Trip $trip = null, ?User $user = null, ?Driver $driver = null): static
    {
        return $this->state(function (array $attributes) use ($trip, $user, $driver) {
            $trip = $trip ?? Trip::factory()->create(['status' => 'completed']);
            $user = $user ?? User::factory()->create(['type' => 'user']);
            $driver = $driver ?? Driver::factory()->create();

            return [
                'trip_id' => $trip->id,
                'rated_by_user_id' => $user->id,
                'rated_driver_id' => $driver->id,
                'rated_user_id' => null,
            ];
        });
    }

    /**
     * Indicate that the rating is from a driver rating a user.
     */
    public function driverRatingUser(?Trip $trip = null, ?Driver $driver = null, ?User $user = null): static
    {
        return $this->state(function (array $attributes) use ($trip, $driver, $user) {
            $trip = $trip ?? Trip::factory()->create(['status' => 'completed']);
            $driver = $driver ?? Driver::factory()->create();
            $user = $user ?? User::factory()->create(['type' => 'user']);

            return [
                'trip_id' => $trip->id,
                'rated_by_user_id' => $driver->user_id,
                'rated_driver_id' => null,
                'rated_user_id' => $user->id,
            ];
        });
    }

    /**
     * Set a high overall rating (4.0 to 5.0).
     */
    public function highRating(): static
    {
        return $this->state(function (array $attributes) {
            $overall = $this->faker->randomFloat(2, 4.0, 5.0);
            return [
                'overall_rating' => $overall,
                'punctuality_rating' => $this->faker->optional(0.8)->randomFloat(2, 4.0, 5.0),
                'service_rating' => $this->faker->optional(0.8)->randomFloat(2, 4.0, 5.0),
                'cleanliness_rating' => $this->faker->optional(0.8)->randomFloat(2, 4.0, 5.0),
                'communication_rating' => $this->faker->optional(0.8)->randomFloat(2, 4.0, 5.0),
                'safety_rating' => $this->faker->optional(0.8)->randomFloat(2, 4.0, 5.0),
                'courtesy_rating' => $this->faker->optional(0.8)->randomFloat(2, 4.0, 5.0),
                'review_text' => $this->faker->optional(0.7)->randomElement([
                    'Excellent service! Very professional driver.',
                    'Great experience, would definitely use again.',
                    'Driver was punctual and courteous.',
                    'Outstanding service, highly recommended!',
                    'Very satisfied with the trip.',
                ]),
            ];
        });
    }

    /**
     * Set a medium overall rating (2.5 to 4.0).
     */
    public function mediumRating(): static
    {
        return $this->state(function (array $attributes) {
            $overall = $this->faker->randomFloat(2, 2.5, 4.0);
            return [
                'overall_rating' => $overall,
                'punctuality_rating' => $this->faker->optional(0.7)->randomFloat(2, 2.5, 4.0),
                'service_rating' => $this->faker->optional(0.7)->randomFloat(2, 2.5, 4.0),
                'cleanliness_rating' => $this->faker->optional(0.7)->randomFloat(2, 2.5, 4.0),
                'communication_rating' => $this->faker->optional(0.7)->randomFloat(2, 2.5, 4.0),
                'safety_rating' => $this->faker->optional(0.7)->randomFloat(2, 2.5, 4.0),
                'courtesy_rating' => $this->faker->optional(0.7)->randomFloat(2, 2.5, 4.0),
                'review_text' => $this->faker->optional(0.6)->randomElement([
                    'Decent service, could be better.',
                    'Average experience.',
                    'Driver was okay, but room for improvement.',
                    'Trip was fine, nothing special.',
                ]),
            ];
        });
    }

    /**
     * Set a low overall rating (1.0 to 2.5).
     */
    public function lowRating(): static
    {
        return $this->state(function (array $attributes) {
            $overall = $this->faker->randomFloat(2, 1.0, 2.5);
            return [
                'overall_rating' => $overall,
                'punctuality_rating' => $this->faker->optional(0.6)->randomFloat(2, 1.0, 2.5),
                'service_rating' => $this->faker->optional(0.6)->randomFloat(2, 1.0, 2.5),
                'cleanliness_rating' => $this->faker->optional(0.6)->randomFloat(2, 1.0, 2.5),
                'communication_rating' => $this->faker->optional(0.6)->randomFloat(2, 1.0, 2.5),
                'safety_rating' => $this->faker->optional(0.6)->randomFloat(2, 1.0, 2.5),
                'courtesy_rating' => $this->faker->optional(0.6)->randomFloat(2, 1.0, 2.5),
                'review_text' => $this->faker->optional(0.7)->randomElement([
                    'Driver was late and unprofessional.',
                    'Poor service, would not recommend.',
                    'Vehicle was not clean.',
                    'Disappointing experience.',
                ]),
            ];
        });
    }

    /**
     * Set all aspect ratings (comprehensive rating).
     */
    public function withAllAspects(): static
    {
        return $this->state(function (array $attributes) {
            $baseRating = $attributes['overall_rating'] ?? $this->faker->randomFloat(2, 1, 5);
            $variation = 0.5; // Allow some variation in aspect ratings

            return [
                'punctuality_rating' => max(1, min(5, $baseRating + $this->faker->randomFloat(2, -$variation, $variation))),
                'service_rating' => max(1, min(5, $baseRating + $this->faker->randomFloat(2, -$variation, $variation))),
                'cleanliness_rating' => max(1, min(5, $baseRating + $this->faker->randomFloat(2, -$variation, $variation))),
                'communication_rating' => max(1, min(5, $baseRating + $this->faker->randomFloat(2, -$variation, $variation))),
                'safety_rating' => max(1, min(5, $baseRating + $this->faker->randomFloat(2, -$variation, $variation))),
                'courtesy_rating' => max(1, min(5, $baseRating + $this->faker->randomFloat(2, -$variation, $variation))),
            ];
        });
    }

    /**
     * Set a specific overall rating value.
     */
    public function withOverallRating(float $rating): static
    {
        return $this->state(fn (array $attributes) => [
            'overall_rating' => $rating,
        ]);
    }

    /**
     * Set a specific review text.
     */
    public function withReviewText(?string $text): static
    {
        return $this->state(fn (array $attributes) => [
            'review_text' => $text,
        ]);
    }
}

