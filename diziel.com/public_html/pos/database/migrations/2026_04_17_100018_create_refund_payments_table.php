<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('refund_payments', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('refund_id')->constrained()->cascadeOnDelete();
            $table->enum('method', ['cash', 'card', 'wallet', 'voucher', 'other']);
            $table->decimal('amount', 10, 2);
            $table->string('reference')->nullable();
            $table->timestamps();

            $table->index('refund_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('refund_payments');
    }
};
