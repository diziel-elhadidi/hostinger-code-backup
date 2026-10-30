<?php

namespace Database\Seeders;

use App\Models\Country;
use App\Models\Governorate;
use Illuminate\Database\Seeder;

class GovernorateSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $egyptId = Country::query()->where('code', 'EG')->value('id');

        $governorates = [
            ['name_ar' => 'القاهرة', 'name_en' => 'Cairo', 'code' => 'CA', 'sort_order' => 1],
            ['name_ar' => 'الجيزة', 'name_en' => 'Giza', 'code' => 'GZ', 'sort_order' => 2],
            ['name_ar' => 'الإسكندرية', 'name_en' => 'Alexandria', 'code' => 'ALX', 'sort_order' => 3],
            ['name_ar' => 'الدقهلية', 'name_en' => 'Dakahlia', 'code' => 'DK', 'sort_order' => 4],
            ['name_ar' => 'البحر الأحمر', 'name_en' => 'Red Sea', 'code' => 'RS', 'sort_order' => 5],
            ['name_ar' => 'البحيرة', 'name_en' => 'Beheira', 'code' => 'BH', 'sort_order' => 6],
            ['name_ar' => 'الفيوم', 'name_en' => 'Fayoum', 'code' => 'FYM', 'sort_order' => 7],
            ['name_ar' => 'الغربية', 'name_en' => 'Gharbia', 'code' => 'GH', 'sort_order' => 8],
            ['name_ar' => 'الإسماعيلية', 'name_en' => 'Ismailia', 'code' => 'IS', 'sort_order' => 9],
            ['name_ar' => 'المنوفية', 'name_en' => 'Monufia', 'code' => 'MNF', 'sort_order' => 10],
            ['name_ar' => 'المنيا', 'name_en' => 'Minya', 'code' => 'MIN', 'sort_order' => 11],
            ['name_ar' => 'القليوبية', 'name_en' => 'Qalyubia', 'code' => 'KB', 'sort_order' => 12],
            ['name_ar' => 'الأقصر', 'name_en' => 'Luxor', 'code' => 'LX', 'sort_order' => 13],
            ['name_ar' => 'السويس', 'name_en' => 'Suez', 'code' => 'SUZ', 'sort_order' => 14],
            ['name_ar' => 'أسيوط', 'name_en' => 'Asyut', 'code' => 'AST', 'sort_order' => 15],
            ['name_ar' => 'أسوان', 'name_en' => 'Aswan', 'code' => 'ASN', 'sort_order' => 16],
            ['name_ar' => 'بني سويف', 'name_en' => 'Beni Suef', 'code' => 'BNS', 'sort_order' => 17],
            ['name_ar' => 'بورسعيد', 'name_en' => 'Port Said', 'code' => 'PTS', 'sort_order' => 18],
            ['name_ar' => 'دمياط', 'name_en' => 'Damietta', 'code' => 'DT', 'sort_order' => 19],
            ['name_ar' => 'الشرقية', 'name_en' => 'Sharqia', 'code' => 'SHR', 'sort_order' => 20],
            ['name_ar' => 'سوهاج', 'name_en' => 'Sohag', 'code' => 'SHG', 'sort_order' => 21],
            ['name_ar' => 'قنا', 'name_en' => 'Qena', 'code' => 'QN', 'sort_order' => 22],
            ['name_ar' => 'كفر الشيخ', 'name_en' => 'Kafr el-Sheikh', 'code' => 'KFS', 'sort_order' => 23],
            ['name_ar' => 'مطروح', 'name_en' => 'Matruh', 'code' => 'MT', 'sort_order' => 24],
            ['name_ar' => 'شمال سيناء', 'name_en' => 'North Sinai', 'code' => 'NS', 'sort_order' => 25],
            ['name_ar' => 'جنوب سيناء', 'name_en' => 'South Sinai', 'code' => 'SS', 'sort_order' => 26],
            ['name_ar' => 'الوادي الجديد', 'name_en' => 'New Valley', 'code' => 'NV', 'sort_order' => 27],
        ];

        foreach ($governorates as $governorate) {
            $payload = $governorate;
            if ($egyptId !== null) {
                $payload['country_id'] = $egyptId;
            }
            Governorate::updateOrCreate(
                ['code' => $governorate['code']],
                $payload
            );
        }

        if ($egyptId !== null) {
            Governorate::query()->whereNull('country_id')->update(['country_id' => $egyptId]);
        }
    }
}
