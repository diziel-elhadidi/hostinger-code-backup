<?php

namespace Database\Factories;

use App\Models\Ad;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Ad>
 */
class AdFactory extends Factory
{
    /**
     * The name of the factory's corresponding model.
     *
     * @var class-string<\Illuminate\Database\Eloquent\Model>
     */
    protected $model = Ad::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $validFrom = $this->faker->dateTimeBetween('-1 month', '+1 month');
        $validUntil = $this->faker->dateTimeBetween($validFrom, '+3 months');

        return [
            'title_ar' => $this->faker->sentence(3),
            'title_en' => $this->faker->sentence(3),
            'description_ar' => $this->faker->optional(0.8)->paragraph(2),
            'description_en' => $this->faker->optional(0.8)->paragraph(2),
            'link' => $this->faker->optional(0.7)->url(),
            'image_url' => null, // Will be set manually or via seeder
            'is_active' => $this->faker->boolean(80), // 80% chance of being active
            'valid_from' => $validFrom,
            'valid_until' => $validUntil,
            'order' => $this->faker->numberBetween(0, 100),
            'created_by' => User::factory(),
        ];
    }

    /**
     * Indicate that the ad is active.
     */
    public function active(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_active' => true,
            'valid_from' => now()->subDays(7),
            'valid_until' => now()->addMonths(3),
        ]);
    }

    /**
     * Indicate that the ad is inactive.
     */
    public function inactive(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_active' => false,
        ]);
    }

    /**
     * Indicate that the ad is expired.
     */
    public function expired(): static
    {
        return $this->state(fn (array $attributes) => [
            'valid_until' => $this->faker->dateTimeBetween('-1 month', '-1 day'),
        ]);
    }

    /**
     * Indicate that the ad is scheduled for the future.
     */
    public function scheduled(): static
    {
        return $this->state(fn (array $attributes) => [
            'valid_from' => $this->faker->dateTimeBetween('+1 day', '+1 month'),
            'valid_until' => $this->faker->dateTimeBetween('+2 months', '+4 months'),
        ]);
    }

    /**
     * Set a specific order value.
     */
    public function order(int $order): static
    {
        return $this->state(fn (array $attributes) => [
            'order' => $order,
        ]);
    }

    /**
     * Set a link for the ad.
     */
    public function withLink(?string $link = null): static
    {
        return $this->state(fn (array $attributes) => [
            'link' => $link ?? $this->faker->url(),
        ]);
    }

    /**
     * Set multilingual titles.
     */
    public function withTitles(string $titleEn, string $titleAr): static
    {
        return $this->state(fn (array $attributes) => [
            'title_en' => $titleEn,
            'title_ar' => $titleAr,
        ]);
    }

    /**
     * Set multilingual descriptions.
     */
    public function withDescriptions(string $descriptionEn, string $descriptionAr): static
    {
        return $this->state(fn (array $attributes) => [
            'description_en' => $descriptionEn,
            'description_ar' => $descriptionAr,
        ]);
    }
}
