<?php

namespace Database\Factories;

use App\Models\VehicleType;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\VehicleType>
 */
class VehicleTypeFactory extends Factory
{
    /**
     * The name of the factory's corresponding model.
     *
     * @var class-string<\Illuminate\Database\Eloquent\Model>
     */
    protected $model = VehicleType::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        // Since VehicleTypeSeeder already creates all standard vehicle types,
        // this factory should avoid creating duplicates.
        // When factories need vehicle types, they should use existing ones.
        // This factory definition is only used when explicitly creating a VehicleType.

        $types = [
            ['name' => 'Sedan', 'name_ar' => 'سيارات سيدان'],
            ['name' => 'SUV', 'name_ar' => 'سيارات الدفع الرباعي'],
            ['name' => 'Truck', 'name_ar' => 'شاحنة'],
            ['name' => 'Van', 'name_ar' => 'فان'],
            ['name' => 'Motorcycle', 'name_ar' => 'دراجة نارية'],
            ['name' => 'Coupe', 'name_ar' => 'كوبيه'],
            ['name' => 'Hatchback', 'name_ar' => 'هاتشباك'],
            ['name' => 'Convertible', 'name_ar' => 'كابريوليه'],
        ];

        $type = $this->faker->randomElement($types);

        // Return attributes that match existing seeded types
        // Note: When this factory is used directly, it may create duplicates.
        // Other factories should use VehicleType::inRandomOrder()->first() instead.
        return [
            'name' => $type['name'],
            'name_ar' => $type['name_ar'],
            'status' => 'active',
            'order' => $this->faker->numberBetween(1, 100),
        ];
    }

    /**
     * Indicate that the vehicle type is inactive.
     */
    public function inactive(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => 'inactive',
        ]);
    }
}
