<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->unsignedSmallInteger('exclusive_duration_minutes')
                ->nullable()
                ->after('exclusive_until');
        });

        DB::table('trips')
            ->whereNotNull('exclusive_until')
            ->orderBy('id')
            ->chunkById(500, function ($rows) {
                foreach ($rows as $row) {
                    $created = Carbon::parse($row->created_at);
                    $until = Carbon::parse($row->exclusive_until);
                    $mins = (int) $created->diffInMinutes($until);
                    DB::table('trips')->where('id', $row->id)->update([
                        'exclusive_duration_minutes' => $mins > 0 ? $mins : null,
                    ]);
                }
            });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->dropColumn('exclusive_duration_minutes');
        });
    }
};
