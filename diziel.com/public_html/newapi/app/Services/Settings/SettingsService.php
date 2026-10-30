<?php

namespace App\Services\Settings;

use App\Models\Setting;

class SettingsService
{
    /**
     * Get a setting value by key.
     */
    public function get(string $key, mixed $default = null): mixed
    {
        return Setting::get($key, $default);
    }

    /**
     * Set a setting value by key.
     */
    public function set(string $key, mixed $value, string $type = 'string', ?string $description = null): Setting
    {
        return Setting::set($key, $value, $type, $description);
    }

    /**
     * Get platform fee percentage.
     */
    public function getPlatformFeePercentage(): float
    {
        return (float) $this->get('platform_fee_percentage', config('payment.platform_fee_percentage', 15));
    }

    /**
     * Set platform fee percentage.
     */
    public function setPlatformFeePercentage(float $percentage): Setting
    {
        return $this->set(
            'platform_fee_percentage',
            (string) $percentage,
            'number',
            'Platform commission percentage (e.g., 15 for 15%)'
        );
    }

    /**
     * Get all settings.
     */
    public function getAll(): \Illuminate\Database\Eloquent\Collection
    {
        return Setting::orderBy('key')->get();
    }

    /**
     * Get maximum driver debt limit.
     */
    public function getMaxDriverDebtLimit(): float
    {
        return (float) $this->get('max_driver_debt_limit', 0); // Default: 0 (no limit)
    }

    /**
     * Set maximum driver debt limit.
     */
    public function setMaxDriverDebtLimit(float $limit): Setting
    {
        return $this->set(
            'max_driver_debt_limit',
            (string) $limit,
            'number',
            'Maximum allowed debt limit for drivers (in currency). If driver debt exceeds this limit, they cannot accept new trips. Set to 0 to disable limit.'
        );
    }

    /**
     * Update multiple settings.
     */
    public function updateMultiple(array $settings): void
    {
        foreach ($settings as $key => $value) {
            if (is_array($value)) {
                $this->set(
                    $key,
                    $value['value'] ?? $value,
                    $value['type'] ?? 'string',
                    $value['description'] ?? null
                );
            } else {
                $this->set($key, $value);
            }
        }
    }
}
