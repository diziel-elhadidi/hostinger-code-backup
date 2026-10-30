<?php

namespace Database\Factories;

use App\Enums\Complaint\Status;
use App\Models\Complaint;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Complaint>
 */
class ComplaintFactory extends Factory
{
    /**
     * The name of the factory's corresponding model.
     *
     * @var class-string<\Illuminate\Database\Eloquent\Model>
     */
    protected $model = Complaint::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'complaintable_type' => null,
            'complaintable_id' => null,
            'subject' => $this->faker->sentence(4),
            'description' => $this->faker->paragraph(3),
            'status' => Status::Pending->value,
            'resolved_at' => null,
            'resolved_by' => null,
            'resolution_notes' => null,
        ];
    }

    /**
     * Indicate that the complaint is pending.
     */
    public function pending(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Pending->value,
            'resolved_at' => null,
            'resolved_by' => null,
            'resolution_notes' => null,
        ]);
    }

    /**
     * Indicate that the complaint is resolved.
     */
    public function resolved(): static
    {
        return $this->state(function (array $attributes) {
            $resolvedAt = $this->faker->dateTimeBetween('-1 month', 'now');
            $resolver = User::where('type', 'superAdmin')->inRandomOrder()->first()
                ?? User::factory()->create(['type' => 'superAdmin']);

            return [
                'status' => Status::Resolved->value,
                'resolved_at' => $resolvedAt,
                'resolved_by' => $resolver->id,
                'resolution_notes' => $this->faker->optional(0.8)->paragraph(2),
            ];
        });
    }

    /**
     * Set the complaint to be about a trip.
     */
    public function aboutTrip(?Trip $trip = null): static
    {
        return $this->state(function (array $attributes) use ($trip) {
            $trip = $trip ?? Trip::inRandomOrder()->first() ?? Trip::factory()->create();

            return [
                'complaintable_type' => Trip::class,
                'complaintable_id' => $trip->id,
                'subject' => $this->faker->randomElement([
                    'Issue with trip #' . $trip->id,
                    'Driver was late for trip',
                    'Trip cancellation issue',
                    'Payment problem with trip',
                    'Route deviation during trip',
                ]),
            ];
        });
    }

    /**
     * Set the complaint to be about a driver.
     */
    public function aboutDriver(?Driver $driver = null): static
    {
        return $this->state(function (array $attributes) use ($driver) {
            $driver = $driver ?? Driver::inRandomOrder()->first() ?? Driver::factory()->create();

            return [
                'complaintable_type' => Driver::class,
                'complaintable_id' => $driver->id,
                'subject' => $this->faker->randomElement([
                    'Issue with driver #' . $driver->id,
                    'Driver behavior complaint',
                    'Driver professionalism issue',
                    'Driver communication problem',
                    'Driver safety concern',
                ]),
            ];
        });
    }

    /**
     * Set the complaint to be about a user.
     */
    public function aboutUser(?User $user = null): static
    {
        return $this->state(function (array $attributes) use ($user) {
            $user = $user ?? User::inRandomOrder()->first() ?? User::factory()->create();

            return [
                'complaintable_type' => User::class,
                'complaintable_id' => $user->id,
                'subject' => $this->faker->randomElement([
                    'Issue with user #' . $user->id,
                    'User behavior complaint',
                    'User account issue',
                    'User payment problem',
                ]),
            ];
        });
    }

    /**
     * Set the complaint to be general (not about a specific entity).
     */
    public function general(): static
    {
        return $this->state(fn (array $attributes) => [
            'complaintable_type' => null,
            'complaintable_id' => null,
            'subject' => $this->faker->randomElement([
                'General service complaint',
                'App functionality issue',
                'Billing inquiry',
                'Customer service feedback',
                'Platform improvement suggestion',
            ]),
        ]);
    }

    /**
     * Set a specific subject for the complaint.
     */
    public function withSubject(string $subject): static
    {
        return $this->state(fn (array $attributes) => [
            'subject' => $subject,
        ]);
    }

    /**
     * Set a specific description for the complaint.
     */
    public function withDescription(string $description): static
    {
        return $this->state(fn (array $attributes) => [
            'description' => $description,
        ]);
    }

    /**
     * Set resolution notes for a resolved complaint.
     */
    public function withResolutionNotes(string $notes): static
    {
        return $this->state(fn (array $attributes) => [
            'resolution_notes' => $notes,
        ]);
    }
}

