<?php

namespace Database\Seeders;

use App\Enums\UserType;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class SuperAdminSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Check if super admin already exists
        $existingSuperAdmin = User::where('type', UserType::SuperAdmin)->first();

        if ($existingSuperAdmin) {
            $this->command->info('Super Admin already exists with email: ' . $existingSuperAdmin->email);
            return;
        }

        // Create Super Admin
        $superAdmin = User::create([
            'name' => 'Super Admin',
            'email' => 'superadmin@diziel.com',
            'password' => Hash::make('SuperAdmin@2025'),
            'type' => UserType::SuperAdmin,
            'phone' => '+201234567890',
            'email_verified_at' => now(),
        ]);

        $this->command->info('Super Admin created successfully!');
        $this->command->info('Email: ' . $superAdmin->email);
        $this->command->info('Password: SuperAdmin@2025');
    }
}
