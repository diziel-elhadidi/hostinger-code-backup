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
        Schema::create('organizations', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('phone', 20)->unique();
            $table->string('email')->nullable();
            $table->string('password');
            $table->string('id_card_image')->nullable();
            $table->string('utility_receipt')->nullable();
            $table->string('commercial_register')->nullable();
            $table->string('tax_card')->nullable(); // شركه، مؤسسة، مصنع only
            $table->text('address')->nullable();
            $table->foreignId('governorate_id')->nullable()->constrained('governorates')->nullOnDelete();
            $table->string('type', 50); // company, contractor, factory, owner, establishment, warehouse, agent
            $table->string('status', 20)->default('active');
            $table->timestamps();

            $table->index('type');
            $table->index('status');
            $table->index('governorate_id');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('organizations');
    }
};
