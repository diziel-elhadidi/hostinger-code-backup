<?php

namespace Database\Seeders;

use App\Models\PlatformFinanceCategory;
use Illuminate\Database\Seeder;

class PlatformFinanceCategorySeeder extends Seeder
{
    public function run(): void
    {
        $categories = [
            // Revenue
            ['type' => 'revenue', 'slug' => 'subscriptions', 'name' => 'Subscriptions', 'description' => 'Recurring SaaS subscription fees', 'color' => 'emerald', 'sort_order' => 10],
            ['type' => 'revenue', 'slug' => 'setup_fees', 'name' => 'Setup & onboarding', 'description' => 'One-time setup or onboarding charges', 'color' => 'teal', 'sort_order' => 20],
            ['type' => 'revenue', 'slug' => 'consulting', 'name' => 'Consulting & services', 'description' => 'Professional services revenue', 'color' => 'cyan', 'sort_order' => 30],
            ['type' => 'revenue', 'slug' => 'addons', 'name' => 'Add-ons & upgrades', 'description' => 'Extra modules, storage, or feature upgrades', 'color' => 'sky', 'sort_order' => 40],
            ['type' => 'revenue', 'slug' => 'other_revenue', 'name' => 'Other revenue', 'description' => 'Miscellaneous platform income', 'color' => 'slate', 'sort_order' => 99],

            // Expenses
            ['type' => 'expense', 'slug' => 'marketing', 'name' => 'Marketing & ads', 'description' => 'Ads, campaigns, sponsorships', 'color' => 'violet', 'sort_order' => 10],
            ['type' => 'expense', 'slug' => 'servers_hosting', 'name' => 'Servers & hosting', 'description' => 'Cloud, VPS, CDN, domain costs', 'color' => 'orange', 'sort_order' => 20],
            ['type' => 'expense', 'slug' => 'software_tools', 'name' => 'Software & tools', 'description' => 'SaaS tools, licenses, APIs', 'color' => 'amber', 'sort_order' => 30],
            ['type' => 'expense', 'slug' => 'salaries', 'name' => 'Salaries & contractors', 'description' => 'Team payroll and contractor payments', 'color' => 'rose', 'sort_order' => 40],
            ['type' => 'expense', 'slug' => 'payment_fees', 'name' => 'Payment processing fees', 'description' => 'Stripe, gateway, and bank fees', 'color' => 'red', 'sort_order' => 50],
            ['type' => 'expense', 'slug' => 'office', 'name' => 'Office & operations', 'description' => 'Rent, utilities, equipment', 'color' => 'stone', 'sort_order' => 60],
            ['type' => 'expense', 'slug' => 'other_expense', 'name' => 'Other expenses', 'description' => 'Miscellaneous platform costs', 'color' => 'slate', 'sort_order' => 99],
        ];

        foreach ($categories as $row) {
            PlatformFinanceCategory::query()->updateOrCreate(
                ['type' => $row['type'], 'slug' => $row['slug']],
                [
                    'name'        => $row['name'],
                    'description' => $row['description'],
                    'color'       => $row['color'],
                    'sort_order'  => $row['sort_order'],
                    'is_system'   => true,
                    'is_active'   => true,
                ]
            );
        }
    }
}
