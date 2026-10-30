<?php

namespace Database\Seeders;

use App\Enums\Document\Type;
use App\Enums\Document\VerificationStatus;
use App\Models\Driver;
use App\Models\DriverDocument;
use App\Models\User;
use Illuminate\Database\Seeder;

class DriverDocumentSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $drivers = Driver::all();
        $superAdmin = User::where('type', \App\Enums\UserType::SuperAdmin)->first();

        if ($drivers->isEmpty()) {
            $this->command->warn('No drivers found. Please run DriverSeeder first.');

            return;
        }

        foreach ($drivers as $driver) {
            // Create required documents for each driver
            $requiredDocuments = [
                Type::DriversLicense,
                Type::VehicleRegistration,
                Type::InsuranceCertificate,
            ];

            foreach ($requiredDocuments as $type) {
                $verificationStatus = fake()->randomElement([
                    VerificationStatus::Verified,
                    VerificationStatus::Pending,
                    VerificationStatus::Rejected,
                ]);

                DriverDocument::factory()
                    ->create([
                        'driver_id' => $driver->id,
                        'type' => $type,
                        'is_required' => true,
                        'verification_status' => $verificationStatus,
                        'verified_by' => $verificationStatus === VerificationStatus::Verified && fake()->boolean(70)
                            ? ($superAdmin?->id ?? null)
                            : null,
                        'verified_at' => $verificationStatus === VerificationStatus::Verified && fake()->boolean(70)
                            ? now()->subDays(fake()->numberBetween(1, 30))
                            : null,
                    ]);
            }

            // Create additional optional documents for some drivers
            if (fake()->boolean(60)) {
                $optionalTypes = [
                    Type::BackgroundCheck,
                    Type::DrugTest,
                    Type::IdentityProof,
                    Type::AddressProof,
                    Type::MedicalCertificate,
                ];

                $selectedTypes = fake()->randomElements($optionalTypes, fake()->numberBetween(1, 3));

                foreach ($selectedTypes as $type) {
                    DriverDocument::factory()
                        ->create([
                            'driver_id' => $driver->id,
                            'type' => $type,
                            'is_required' => false,
                            'verification_status' => fake()->randomElement(VerificationStatus::cases()),
                        ]);
                }
            }

            // Create some expired documents for testing
            if (fake()->boolean(20)) {
                DriverDocument::factory()
                    ->expired()
                    ->create([
                        'driver_id' => $driver->id,
                        'type' => fake()->randomElement([Type::DriversLicense, Type::VehicleRegistration]),
                        'is_required' => true,
                    ]);
            }
        }

        $this->command->info('Driver documents seeded successfully.');
    }
}
