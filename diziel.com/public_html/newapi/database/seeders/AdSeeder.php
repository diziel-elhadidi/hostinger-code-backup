<?php

namespace Database\Seeders;

use App\Models\Ad;
use App\Models\User;
use Illuminate\Database\Seeder;

class AdSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $superAdmin = User::where('email', 'superadmin@example.com')->first();

        // Create some sample ads
        $ads = [
            [
                'title_ar' => 'عروض خاصة على الرحلات',
                'title_en' => 'Special Offers on Trips',
                'description_ar' => 'احصل على خصومات حصرية على جميع الرحلات. استمتع بتجربة سفر مريحة وآمنة.',
                'description_en' => 'Get exclusive discounts on all trips. Enjoy a comfortable and safe travel experience.',
                'link' => 'https://example.com/special-offers',
                'image_url' => null,
                'is_active' => true,
                'valid_from' => now()->subDays(7),
                'valid_until' => now()->addMonths(3),
                'order' => 1,
                'created_by' => $superAdmin?->id,
            ],
            [
                'title_ar' => 'تطبيق جديد - حمل الآن',
                'title_en' => 'New App - Download Now',
                'description_ar' => 'قم بتنزيل تطبيقنا الجديد واحصل على مزايا إضافية ورحلات أسرع.',
                'description_en' => 'Download our new app and get additional features and faster trips.',
                'link' => 'https://example.com/download-app',
                'image_url' => null,
                'is_active' => true,
                'valid_from' => now()->subDays(3),
                'valid_until' => now()->addMonths(6),
                'order' => 2,
                'created_by' => $superAdmin?->id,
            ],
            [
                'title_ar' => 'برنامج الولاء',
                'title_en' => 'Loyalty Program',
                'description_ar' => 'انضم إلى برنامج الولاء الخاص بنا واكسب نقاط على كل رحلة.',
                'description_en' => 'Join our loyalty program and earn points on every trip.',
                'link' => 'https://example.com/loyalty',
                'image_url' => null,
                'is_active' => true,
                'valid_from' => now(),
                'valid_until' => now()->addMonths(12),
                'order' => 3,
                'created_by' => $superAdmin?->id,
            ],
            [
                'title_ar' => 'رحلات مريحة وآمنة',
                'title_en' => 'Comfortable and Safe Rides',
                'description_ar' => 'نوفر لك أفضل تجربة سفر مع سائقين محترفين ومركبات حديثة.',
                'description_en' => 'We provide you with the best travel experience with professional drivers and modern vehicles.',
                'link' => null,
                'image_url' => null,
                'is_active' => true,
                'valid_from' => now()->subDays(14),
                'valid_until' => now()->addMonths(2),
                'order' => 4,
                'created_by' => $superAdmin?->id,
            ],
            [
                'title_ar' => 'عرض محدود',
                'title_en' => 'Limited Time Offer',
                'description_ar' => 'استفد من عرضنا المحدود واحصل على خصم 20% على رحلتك الأولى.',
                'description_en' => 'Take advantage of our limited offer and get 20% off on your first trip.',
                'link' => 'https://example.com/limited-offer',
                'image_url' => null,
                'is_active' => false, // Inactive ad
                'valid_from' => now()->subDays(30),
                'valid_until' => now()->subDays(1),
                'order' => 5,
                'created_by' => $superAdmin?->id,
            ],
        ];

        foreach ($ads as $ad) {
            Ad::firstOrCreate(
                [
                    'title_en' => $ad['title_en'],
                    'title_ar' => $ad['title_ar'],
                ],
                $ad
            );
        }

        // Create additional random ads using factory
        Ad::factory(10)->active()->create([
            'created_by' => $superAdmin?->id,
        ]);

        // Create some inactive ads
        Ad::factory(3)->inactive()->create([
            'created_by' => $superAdmin?->id,
        ]);

        // Create some expired ads
        Ad::factory(2)->expired()->create([
            'created_by' => $superAdmin?->id,
        ]);

        // Create some scheduled ads (future)
        Ad::factory(2)->scheduled()->create([
            'created_by' => $superAdmin?->id,
        ]);
    }
}
