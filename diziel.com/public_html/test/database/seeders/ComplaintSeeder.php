<?php

namespace Database\Seeders;

use App\Models\Complaint;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Database\Seeder;

class ComplaintSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Get existing users, drivers, and trips
        $users = User::where('type', 'user')->orWhere('type', 'driver')->get();
        $drivers = Driver::all();
        $trips = Trip::all();
        $superAdmins = User::where('type', 'superAdmin')->get();

        // Ensure we have at least some data
        if ($users->isEmpty()) {
            $users = User::factory()->count(10)->create(['type' => 'user']);
        }

        if ($drivers->isEmpty()) {
            $drivers = Driver::factory()->count(5)->verified()->create();
        }

        if ($trips->isEmpty()) {
            $trips = Trip::factory()->count(10)->create();
        }

        if ($superAdmins->isEmpty()) {
            $superAdmins = collect([User::factory()->create(['type' => 'superAdmin'])]);
        }

        // Create general complaints (not about a specific entity)
        Complaint::factory()->count(5)->general()->pending()->create([
            'user_id' => fn () => $users->random()->id,
        ]);

        Complaint::factory()->count(3)->general()->resolved()->create([
            'user_id' => fn () => $users->random()->id,
            'resolved_by' => fn () => $superAdmins->random()->id,
        ]);

        // Create complaints about trips
        if ($trips->isNotEmpty()) {
            Complaint::factory()->count(8)->aboutTrip()->pending()->create([
                'user_id' => fn () => $users->random()->id,
            ]);

            Complaint::factory()->count(5)->aboutTrip()->resolved()->create([
                'user_id' => fn () => $users->random()->id,
                'resolved_by' => fn () => $superAdmins->random()->id,
            ]);
        }

        // Create complaints about drivers
        if ($drivers->isNotEmpty()) {
            Complaint::factory()->count(6)->aboutDriver()->pending()->create([
                'user_id' => fn () => $users->random()->id,
            ]);

            Complaint::factory()->count(4)->aboutDriver()->resolved()->create([
                'user_id' => fn () => $users->random()->id,
                'resolved_by' => fn () => $superAdmins->random()->id,
            ]);
        }

        // Create complaints about users (from drivers or other users)
        Complaint::factory()->count(4)->aboutUser()->pending()->create([
            'user_id' => fn () => $users->random()->id,
        ]);

        Complaint::factory()->count(3)->aboutUser()->resolved()->create([
            'user_id' => fn () => $users->random()->id,
            'resolved_by' => fn () => $superAdmins->random()->id,
        ]);

        // Create some specific scenario complaints
        $this->createSpecificComplaints($users, $trips, $drivers, $superAdmins);
    }

    /**
     * Create specific complaint scenarios for testing.
     */
    private function createSpecificComplaints($users, $trips, $drivers, $superAdmins): void
    {
        // Complaint about late driver
        if ($trips->isNotEmpty()) {
            Complaint::factory()->create([
                'user_id' => $users->random()->id,
                'complaintable_type' => Trip::class,
                'complaintable_id' => $trips->random()->id,
                'subject' => 'Driver arrived 30 minutes late',
                'description' => 'The driver was supposed to arrive at 2:00 PM but arrived at 2:30 PM. This caused me to miss an important appointment.',
                'status' => 'pending',
            ]);
        }

        // Complaint about rude driver
        if ($drivers->isNotEmpty()) {
            Complaint::factory()->create([
                'user_id' => $users->random()->id,
                'complaintable_type' => Driver::class,
                'complaintable_id' => $drivers->random()->id,
                'subject' => 'Driver was rude and unprofessional',
                'description' => 'The driver used inappropriate language and was very unprofessional during the trip. This made me feel uncomfortable.',
                'status' => 'pending',
            ]);
        }

        // Resolved complaint with detailed resolution notes
        if ($trips->isNotEmpty()) {
            Complaint::factory()->create([
                'user_id' => $users->random()->id,
                'complaintable_type' => Trip::class,
                'complaintable_id' => $trips->random()->id,
                'subject' => 'Payment issue resolved',
                'description' => 'I was charged twice for the same trip. Need refund.',
                'status' => 'resolved',
                'resolved_at' => now()->subDays(2),
                'resolved_by' => $superAdmins->random()->id,
                'resolution_notes' => 'Refund processed successfully. User notified via email. Issue resolved within 24 hours.',
            ]);
        }

        // General complaint about app functionality
        Complaint::factory()->create([
            'user_id' => $users->random()->id,
            'complaintable_type' => null,
            'complaintable_id' => null,
            'subject' => 'App crashes when booking a trip',
            'description' => 'Every time I try to book a trip, the app crashes. This happens on both iOS and Android devices. Please fix this issue.',
            'status' => 'pending',
        ]);

        // Complaint from a driver about a user
        if ($users->isNotEmpty()) {
            $driverUser = $users->where('type', 'driver')->first() ?? $users->random();
            Complaint::factory()->create([
                'user_id' => $driverUser->id,
                'complaintable_type' => User::class,
                'complaintable_id' => $users->where('id', '!=', $driverUser->id)->random()->id,
                'subject' => 'User was disrespectful',
                'description' => 'The user was very disrespectful during the trip and refused to pay the full amount.',
                'status' => 'pending',
            ]);
        }
    }
}

