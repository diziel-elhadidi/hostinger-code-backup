<?php

namespace Database\Factories;

use App\Enums\Document\Category;
use App\Enums\Document\Type;
use App\Enums\Document\VerificationStatus;
use App\Models\Driver;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\DriverDocument>
 */
class DriverDocumentFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $type = $this->faker->randomElement(Type::cases());

        return [
            'driver_id' => Driver::factory(),
            'type' => $type,
            'category' => $this->getCategoryFromType($type),
            'name' => $type->value.'_'.now()->format('Y-m-d_His').'.pdf',
            'path' => 'drivers/documents/1/'.$this->faker->uuid().'.pdf',
            'disk' => 'local',
            'original_name' => $this->faker->word().'.pdf',
            'size' => $this->faker->numberBetween(1000, 5000000), // 1KB to 5MB
            'mime_type' => 'application/pdf',
            'document_number' => $this->faker->optional()->numerify('DL#########'),
            'issue_date' => $this->faker->optional()->dateTimeBetween('-5 years', 'now')?->format('Y-m-d'),
            'expiry_date' => $this->faker->optional()->dateTimeBetween('now', '+5 years')?->format('Y-m-d'),
            'issuing_authority' => $this->faker->optional()->company(),
            'verification_status' => $this->faker->randomElement(VerificationStatus::cases()),
            'verified_at' => $this->faker->optional()->dateTime(),
            'verified_by' => $this->faker->optional()->randomElement([null, fn () => User::factory()->create()->id]),
            'rejection_reason' => null,
            'is_required' => $this->faker->boolean(30),
            'is_sensitive' => $this->faker->boolean(20),
            'metadata' => $this->faker->optional()->randomElement([null, ['notes' => $this->faker->sentence()]]),
        ];
    }

    /**
     * Get category from document type.
     */
    private function getCategoryFromType(Type $type): Category
    {
        return match ($type) {
            Type::DriversLicense,
            Type::CommercialLicense => Category::License,
            Type::VehicleRegistration,
            Type::VehicleInspection,
            Type::VehiclePermit,
            Type::VehiclePhoto => Category::Vehicle,
            Type::InsuranceCertificate => Category::Insurance,
            Type::BackgroundCheck,
            Type::DrugTest => Category::Legal,
            Type::ProfilePhoto => Category::Photo,
            Type::BankStatement,
            Type::TaxDocument => Category::Financial,
            Type::IdentityProof => Category::Identity,
            Type::AddressProof => Category::Identity,
            Type::MedicalCertificate => Category::Medical,
            default => Category::Other,
        };
    }

    /**
     * Indicate that the document is verified.
     */
    public function verified(?User $verifier = null): static
    {
        return $this->state(fn (array $attributes) => [
            'verification_status' => VerificationStatus::Verified,
            'verified_at' => now(),
            'verified_by' => $verifier?->id ?? User::factory(),
            'rejection_reason' => null,
        ]);
    }

    /**
     * Indicate that the document is rejected.
     */
    public function rejected(?User $verifier = null, ?string $reason = null): static
    {
        return $this->state(fn (array $attributes) => [
            'verification_status' => VerificationStatus::Rejected,
            'verified_at' => now(),
            'verified_by' => $verifier?->id ?? User::factory(),
            'rejection_reason' => $reason ?? $this->faker->sentence(),
        ]);
    }

    /**
     * Indicate that the document is pending verification.
     */
    public function pending(): static
    {
        return $this->state(fn (array $attributes) => [
            'verification_status' => VerificationStatus::Pending,
            'verified_at' => null,
            'verified_by' => null,
            'rejection_reason' => null,
        ]);
    }

    /**
     * Indicate that the document is required.
     */
    public function required(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_required' => true,
        ]);
    }

    /**
     * Indicate that the document is sensitive.
     */
    public function sensitive(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_sensitive' => true,
        ]);
    }

    /**
     * Indicate that the document is expired.
     */
    public function expired(): static
    {
        return $this->state(fn (array $attributes) => [
            'expiry_date' => now()->subYear(),
        ]);
    }
}
