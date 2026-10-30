<?php

namespace Database\Seeders;

use App\Models\Product;
use App\Models\User;
use Illuminate\Database\Seeder;

class ProductSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $superAdmin = User::where('email', 'superadmin@example.com')->first();

        $products = [
            [
                'name_ar' => 'منتج تجريبي 1',
                'name_en' => 'Sample Product 1',
                'description_ar' => 'وصف المنتج التجريبي الأول.',
                'description_en' => 'Description for sample product 1.',
                'price' => 99.99,
                'image_url' => null,
                'is_active' => true,
                'stock_quantity' => 50,
                'created_by' => $superAdmin?->id,
            ],
            [
                'name_ar' => 'منتج تجريبي 2',
                'name_en' => 'Sample Product 2',
                'description_ar' => 'وصف المنتج التجريبي الثاني.',
                'description_en' => 'Description for sample product 2.',
                'price' => 149.50,
                'image_url' => null,
                'is_active' => true,
                'stock_quantity' => 30,
                'created_by' => $superAdmin?->id,
            ],
            [
                'name_ar' => 'منتج تجريبي 3',
                'name_en' => 'Sample Product 3',
                'description_ar' => 'وصف المنتج التجريبي الثالث.',
                'description_en' => 'Description for sample product 3.',
                'price' => 199.00,
                'image_url' => null,
                'is_active' => true,
                'stock_quantity' => 100,
                'created_by' => $superAdmin?->id,
            ],
            [
                'name_ar' => 'منتج غير نشط',
                'name_en' => 'Inactive Product',
                'description_ar' => 'منتج غير متاح حالياً.',
                'description_en' => 'Product currently unavailable.',
                'price' => 49.99,
                'image_url' => null,
                'is_active' => false,
                'stock_quantity' => 0,
                'created_by' => $superAdmin?->id,
            ],
            [
                'name_ar' => 'عرض خاص',
                'name_en' => 'Special Offer',
                'description_ar' => 'منتج بعرض خاص.',
                'description_en' => 'Product with special offer.',
                'price' => 79.99,
                'image_url' => null,
                'is_active' => true,
                'stock_quantity' => 25,
                'created_by' => $superAdmin?->id,
            ],
        ];

        foreach ($products as $product) {
            Product::firstOrCreate(
                [
                    'name_en' => $product['name_en'],
                ],
                $product
            );
        }
    }
}
