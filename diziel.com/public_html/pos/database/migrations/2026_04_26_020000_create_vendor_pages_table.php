<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vendor_pages', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->ulid('vendor_id');
            $table->string('page_key', 50);
            $table->json('layout_json');
            $table->timestamps();

            $table->foreign('vendor_id')->references('id')->on('vendors')->cascadeOnDelete();
            $table->unique(['vendor_id', 'page_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_pages');
    }
};
