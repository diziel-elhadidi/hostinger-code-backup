<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('drivers', function (Blueprint $table) {
            // العنوان
            $table->text('address')->nullable()->after('user_id');
            
            // المحافظة (foreign key to governorates table)
            $table->foreignId('governorate_id')->nullable()->after('address')->constrained('governorates')->nullOnDelete();
            
            // نوع السائق
            $table->string('driver_type', 50)->nullable()->after('governorate_id');
            
            // درجة الرخصة
            $table->string('license_degree', 50)->nullable()->after('license_type');
            
            // الرقم القومي
            $table->string('national_id', 20)->nullable()->unique()->after('license_degree');
            
            // ملف الصحيفة الجنائية
            $table->string('criminal_record_file')->nullable()->after('background_check_date');
            
            // ملف فحص المخدرات
            $table->string('drug_test_file')->nullable()->after('drug_test_date');
            
            // Indexes
            $table->index('governorate_id');
            $table->index('national_id');
            $table->index('driver_type');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('drivers', function (Blueprint $table) {
            $table->dropForeign(['governorate_id']);
            $table->dropIndex(['governorate_id']);
            $table->dropIndex(['national_id']);
            $table->dropIndex(['driver_type']);
            $table->dropColumn([
                'address',
                'governorate_id',
                'driver_type',
                'license_degree',
                'national_id',
                'criminal_record_file',
                'drug_test_file',
            ]);
        });
    }
};
