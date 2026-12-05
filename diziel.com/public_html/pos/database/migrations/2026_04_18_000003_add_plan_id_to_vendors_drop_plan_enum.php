<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        $this->ensureCatalogPlansExist();

        Schema::table('vendors', function (Blueprint $table) {
            $table->foreignUlid('plan_id')->nullable()->after('slug')->constrained('plans')->nullOnDelete();
        });

        foreach (DB::table('vendors')->select('id', 'plan')->get() as $row) {
            $slug = $row->plan ?? 'free';
            $planId = DB::table('plans')->where('slug', $slug)->value('id');
            if ($planId) {
                DB::table('vendors')->where('id', $row->id)->update(['plan_id' => $planId]);
            }
        }

        Schema::table('vendors', function (Blueprint $table) {
            $table->dropColumn('plan');
        });
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $table->enum('plan', ['free', 'pro', 'enterprise'])->default('free')->after('slug');
        });

        foreach (DB::table('vendors')->select('id', 'plan_id')->get() as $row) {
            $slug = 'free';
            if ($row->plan_id) {
                $slug = DB::table('plans')->where('id', $row->plan_id)->value('slug') ?? 'free';
            }
            DB::table('vendors')->where('id', $row->id)->update(['plan' => $slug]);
        }

        Schema::table('vendors', function (Blueprint $table) {
            $table->dropForeign(['plan_id']);
            $table->dropColumn('plan_id');
        });
    }

    private function ensureCatalogPlansExist(): void
    {
        $now = now();

        $definitions = [
            [
                'name' => 'Free',
                'slug' => 'free',
                'price' => 0,
                'max_products' => 50,
                'max_users' => 2,
                'max_branches' => 1,
            ],
            [
                'name' => 'Pro',
                'slug' => 'pro',
                'price' => 49.00,
                'max_products' => 500,
                'max_users' => 20,
                'max_branches' => 5,
            ],
            [
                'name' => 'Enterprise',
                'slug' => 'enterprise',
                'price' => 199.00,
                'max_products' => null,
                'max_users' => null,
                'max_branches' => null,
            ],
        ];

        foreach ($definitions as $def) {
            if (DB::table('plans')->where('slug', $def['slug'])->exists()) {
                continue;
            }

            DB::table('plans')->insert([
                'id'             => (string) Str::ulid(),
                'name'           => $def['name'],
                'slug'           => $def['slug'],
                'price'          => $def['price'],
                'max_products'   => $def['max_products'],
                'max_users'      => $def['max_users'],
                'max_branches'   => $def['max_branches'],
                'description'    => null,
                'is_active'      => true,
                'created_at'     => $now,
                'updated_at'     => $now,
            ]);
        }
    }
};
