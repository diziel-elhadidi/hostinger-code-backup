<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $table->enum('subscription_status', ['active', 'trial', 'past_due', 'cancelled', 'suspended'])
                ->default('active')
                ->after('plan');

            $table->timestamp('plan_expires_at')->nullable()->after('subscription_status');
            $table->timestamp('trial_ends_at')->nullable()->after('plan_expires_at');

            $table->unsignedSmallInteger('max_branches')->nullable()->after('trial_ends_at');
            $table->unsignedSmallInteger('max_users')->nullable()->after('max_branches');
            $table->unsignedInteger('max_products')->nullable()->after('max_users');

            $table->string('billing_email')->nullable()->after('max_products');
            $table->text('notes')->nullable()->after('billing_email');
        });
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $table->dropColumn([
                'subscription_status',
                'plan_expires_at',
                'trial_ends_at',
                'max_branches',
                'max_users',
                'max_products',
                'billing_email',
                'notes',
            ]);
        });
    }
};
