<?php

namespace Database\Factories;

use App\Enums\Driver\AvailabilityStatus;
use App\Enums\Driver\BackgroundCheckStatus;
use App\Enums\Driver\DrugTestStatus;
use App\Enums\Driver\Status;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Driver>
 */
class DriverFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'sees_consumer_trips' => true,
            'user_id' => User::factory()->driver(),
            'emergency_contact_name' => $this->faker->name(),
            'emergency_contact_phone' => $this->faker->phoneNumber(),
            'status' => $this->faker->randomElement(Status::cases())->value,
            'availability_status' => $this->faker->randomElement(AvailabilityStatus::cases())->value,
            'verified_at' => $this->faker->optional()->dateTimeBetween('-1 year', 'now'),
            'verified_by' => null,
            'verification_notes' => $this->faker->optional()->sentence(),
            'license_number' => $this->faker->unique()->numerify('DL#######'),
            'license_class' => $this->faker->randomElement(['A', 'B', 'C', 'D']),
            'license_type' => $this->faker->randomElement(['Commercial', 'Private', 'Motorcycle']),
            'license_issue_date' => $this->faker->dateTimeBetween('-10 years', '-1 year')->format('Y-m-d'),
            'license_expiry_date' => $this->faker->dateTimeBetween('+1 year', '+5 years')->format('Y-m-d'),
            'license_issuing_state' => $this->faker->state(),
            'license_issuing_country' => 'US',
            'rating' => $this->faker->randomFloat(2, 3.0, 5.0),
            'total_rides' => $this->faker->numberBetween(0, 1000),
            'completed_rides' => fn (array $attributes) => $this->faker->numberBetween(0, $attributes['total_rides']),
            'cancelled_rides' => fn (array $attributes) => $attributes['total_rides'] - $attributes['completed_rides'],
            'total_earnings' => $this->faker->randomFloat(2, 0, 50000),
            'current_lat' => $this->faker->latitude(),
            'current_lng' => $this->faker->longitude(),
            'current_address' => $this->faker->address(),
            'location_updated_at' => $this->faker->dateTimeBetween('-1 day', 'now'),
            'joined_at' => $this->faker->dateTimeBetween('-2 years', 'now')->format('Y-m-d'),
            'last_active_at' => $this->faker->dateTimeBetween('-1 day', 'now'),
            'background_check_status' => $this->faker->randomElement(BackgroundCheckStatus::cases())->value,
            'background_check_date' => $this->faker->optional(0.7)->dateTimeBetween('-1 year', 'now')?->format('Y-m-d'),
            'drug_test_status' => $this->faker->randomElement(DrugTestStatus::cases())->value,
            'drug_test_date' => $this->faker->optional(0.7)->dateTimeBetween('-1 year', 'now')?->format('Y-m-d'),
            'insurance_provider' => $this->faker->company(),
            'insurance_policy_number' => $this->faker->unique()->numerify('POL#######'),
            'insurance_expiry_date' => $this->faker->dateTimeBetween('+1 month', '+1 year')->format('Y-m-d'),
            'bank_name' => $this->faker->company(),
            'bank_account_holder' => $this->faker->name(),
            'bank_account_number_encrypted' => $this->faker->numerify('##########'),
            'bank_routing_number' => $this->faker->numerify('#########'),
        ];
    }

    /**
     * Indicate that the driver is verified (active and ready to work).
     */
    public function verified(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Verified->value,
            'verified_at' => now(),
            'verified_by' => User::factory()->create()->id,
            'availability_status' => AvailabilityStatus::Available->value,
        ]);
    }
}
