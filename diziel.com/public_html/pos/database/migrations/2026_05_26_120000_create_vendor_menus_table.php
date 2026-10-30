<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vendor_menus', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('vendor_id')->constrained()->cascadeOnDelete();

            // Public, shareable identifier (replaces Firestore `slugIndex`).
            $table->string('slug')->unique();
            $table->string('name')->default('');

            // Logo stored on the `public` disk (path only); URL is derived in the resource.
            $table->string('logo_path')->nullable();

            // Theme / branding (mirrors the Flutter MenuSettings entity).
            $table->string('primary_color', 9)->default('#0C2461');
            $table->string('background_color', 9)->default('#FFFFFF');
            $table->string('text_color', 9)->default('#1A1A1A');
            $table->unsignedSmallInteger('theme_id')->default(1);

            // Contact / social.
            $table->json('phones')->nullable();
            $table->string('address')->nullable();
            $table->text('description')->nullable();
            $table->string('instagram_url')->nullable();
            $table->string('whatsapp_number')->nullable();
            $table->string('facebook_url')->nullable();
            $table->string('snapchat_url')->nullable();
            $table->string('website_url')->nullable();

            $table->boolean('show_prices')->default(true);
            $table->string('currency', 8)->default('EGP');
            $table->boolean('is_active')->default(true);

            $table->timestamps();

            // One menu per vendor (matches Firestore `menus/{vendorId}`).
            $table->unique('vendor_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_menus');
    }
};
