<?php

namespace Database\Factories;

use App\Enums\Vehicle\Status;
use App\Enums\Vehicle\VerificationStatus;
use App\Models\Driver;
use App\Models\VehicleType;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Vehicle>
 */
class VehicleFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $makes = ['Toyota', 'Honda', 'Ford', 'Chevrolet', 'Nissan', 'BMW', 'Mercedes-Benz', 'Audi', 'Volkswagen', 'Hyundai'];
        $models = ['Camry', 'Accord', 'F-150', 'Silverado', 'Altima', '3 Series', 'C-Class', 'A4', 'Jetta', 'Elantra'];
        $fuelTypes = ['gasoline', 'diesel', 'electric', 'hybrid', 'plug-in hybrid'];
        $transmissions = ['automatic', 'manual', 'cvt'];

        return [
            'driver_id' => Driver::factory(),
            'make' => $this->faker->randomElement($makes),
            'model' => $this->faker->randomElement($models),
            'year' => $this->faker->numberBetween(2015, date('Y')),
            'color' => $this->faker->randomElement(['Red', 'Blue', 'Black', 'White', 'Silver', 'Gray', 'Green', 'Yellow', 'Orange', 'Brown']),
            'license_plate' => $this->faker->unique()->regexify('[A-Z]{3}-[0-9]{4}'),
            'vin' => $this->faker->unique()->regexify('[A-HJ-NPR-Z0-9]{17}'),
            'vehicle_type_id' => VehicleType::inRandomOrder()->first()?->id ?? VehicleType::factory(),
            'fuel_type' => $this->faker->randomElement($fuelTypes),
            'transmission' => $this->faker->randomElement($transmissions),
            'doors' => $this->faker->randomElement([2, 4, 5]),
            'seats' => $this->faker->numberBetween(2, 8),
            'is_primary' => false,
            'status' => $this->faker->randomElement(Status::cases())->value,
            'verification_status' => $this->faker->randomElement(VerificationStatus::cases())->value,
            'verification_date' => $this->faker->optional()->dateTimeBetween('-1 year', 'now'),
            'verified_by' => null,
            'verification_notes' => $this->faker->optional()->sentence(),
            'registration_number' => $this->faker->optional()->regexify('[A-Z0-9]{10}'),
            'registration_expiry' => $this->faker->optional()->dateTimeBetween('+1 month', '+2 years')?->format('Y-m-d'),
            'registration_state' => $this->faker->optional()->state(),
            'insurance_provider' => $this->faker->optional()->company(),
            'insurance_policy_number' => $this->faker->optional()->regexify('POL[0-9]{8}'),
            'insurance_expiry' => $this->faker->optional()->dateTimeBetween('+1 month', '+1 year')?->format('Y-m-d'),
            'inspection_date' => $this->faker->optional()->dateTimeBetween('-1 year', 'now')?->format('Y-m-d'),
            'inspection_expiry' => $this->faker->optional()->dateTimeBetween('+1 month', '+1 year')?->format('Y-m-d'),
            'inspection_certificate' => $this->faker->optional()->regexify('INSP[0-9]{8}'),
            'mileage' => $this->faker->optional()->numberBetween(0, 200000),
            'condition_rating' => $this->faker->optional()->randomFloat(2, 3.0, 5.0),
            'last_maintenance_date' => $this->faker->optional()->dateTimeBetween('-6 months', 'now')?->format('Y-m-d'),
            'next_maintenance_due' => $this->faker->optional()->dateTimeBetween('+1 month', '+6 months')?->format('Y-m-d'),
            'photos' => $this->faker->optional()->randomElements([
                'https://example.com/photo1.jpg',
                'https://example.com/photo2.jpg',
                'https://example.com/photo3.jpg',
            ], $this->faker->numberBetween(1, 3)),
            'features' => $this->faker->optional()->randomElements([
                'GPS Navigation',
                'Bluetooth',
                'Backup Camera',
                'Sunroof',
                'Leather Seats',
                'Heated Seats',
            ], $this->faker->numberBetween(0, 4)),
            'notes' => $this->faker->optional()->sentence(),
        ];
    }

    /**
     * Indicate that the vehicle is primary.
     */
    public function primary(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_primary' => true,
        ]);
    }

    /**
     * Indicate that the vehicle is active.
     */
    public function active(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Active->value,
        ]);
    }

    /**
     * Indicate that the vehicle is verified.
     */
    public function verified(): static
    {
        return $this->state(fn (array $attributes) => [
            'verification_status' => VerificationStatus::Verified->value,
            'verification_date' => now(),
        ]);
    }
}
