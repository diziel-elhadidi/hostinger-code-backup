<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('suppliers', function (Blueprint $table) {
            $table->string('tax_no')->nullable()->after('address');
            $table->decimal('opening_balance', 10, 2)->default(0)->after('tax_no');
            $table->text('notes')->nullable()->after('opening_balance');
        });
    }

    public function down(): void
    {
        Schema::table('suppliers', function (Blueprint $table) {
            $table->dropColumn(['tax_no', 'opening_balance', 'notes']);
        });
    }
};
