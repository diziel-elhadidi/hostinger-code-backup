<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Fleet drivers: when false, B2C (consumer) trips are hidden from GET /trips/available (non-company tab).
     * Independent drivers (organization_id null) always see consumer trips regardless of this column.
     */
    public function up(): void
    {
        Schema::table('drivers', function (Blueprint $table) {
            $table->boolean('sees_consumer_trips')->default(true)->after('organization_id');
        });
    }

    public function down(): void
    {
        Schema::table('drivers', function (Blueprint $table) {
            $table->dropColumn('sees_consumer_trips');
        });
    }
};
