<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class PaymentGatewayConfig extends Model
{
    /** @use HasFactory<\Database\Factories\PaymentGatewayConfigFactory> */
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'gateway_name',
        'is_active',
        'is_default',
        'config',
        'webhook_secret',
        'supported_currencies',
        'supported_payment_methods',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'is_default' => 'boolean',
            'config' => 'array',
            'supported_currencies' => 'array',
            'supported_payment_methods' => 'array',
        ];
    }

    /**
     * Scope a query to only include active gateways.
     */
    public function scopeActive($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('is_active', true);
    }

    /**
     * Scope a query to get the default gateway.
     */
    public function scopeDefault($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('is_default', true);
    }
}
