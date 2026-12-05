<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->foreignUlid('posted_by')->nullable()->after('created_by')
                ->constrained('users')->nullOnDelete();
            $table->foreignUlid('received_by')->nullable()->after('posted_by')
                ->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->dropForeign(['posted_by']);
            $table->dropForeign(['received_by']);
            $table->dropColumn(['posted_by', 'received_by']);
        });
    }
};
