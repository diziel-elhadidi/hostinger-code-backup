<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_tracking_events', function (Blueprint $table) {
            $table->id();
            $table->foreignUlid('vendor_id')->index();
            $table->foreignUlid('order_id')->index();
            $table->string('status', 32);
            $table->string('public_label', 100);
            $table->text('message')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamp('created_at')->useCurrent();

            // Primary lookup: events for a specific order in chronological order
            $table->index(['order_id', 'created_at'], 'ote_order_timeline');
            // Tenant-scoped lookup
            $table->index(['vendor_id', 'order_id'], 'ote_vendor_order');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_tracking_events');
    }
};
