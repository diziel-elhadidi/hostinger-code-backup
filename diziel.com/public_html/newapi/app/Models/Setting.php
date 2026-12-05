<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Setting extends Model
{
    /** @use HasFactory<\Database\Factories\SettingFactory> */
    use HasFactory;
    use \App\Traits\BelongsToOrganization;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'key',
        'value',
        'type',
        'description',
    ];

    /**
     * Get a setting value by key.
     *
     * @param  int|null  $organizationId  Platform settings when null, tenant settings when set
     */
    public static function get(string $key, mixed $default = null, ?int $organizationId = null): mixed
    {
        $query = static::where('key', $key);

        if ($organizationId === null) {
            $query->whereNull('organization_id');
        } else {
            $query->where('organization_id', $organizationId);
        }

        $setting = $query->first();

        if (! $setting) {
            return $default;
        }

        return static::castValue($setting->value, $setting->type);
    }

    /**
     * Set a setting value by key.
     *
     * @param  int|null  $organizationId  Platform settings when null, tenant settings when set
     */
    public static function set(string $key, mixed $value, string $type = 'string', ?string $description = null, ?int $organizationId = null): Setting
    {
        $attributes = [
            'organization_id' => $organizationId,
            'key' => $key,
        ];

        $values = [
            'value' => is_string($value) ? $value : json_encode($value),
            'type' => $type,
            'description' => $description,
        ];

        $setting = static::updateOrCreate($attributes, $values);

        return $setting;
    }

    /**
     * Cast value based on type.
     */
    protected static function castValue(mixed $value, string $type): mixed
    {
        if ($value === null) {
            return null;
        }

        return match ($type) {
            'number', 'integer' => (float) $value,
            'boolean' => filter_var($value, FILTER_VALIDATE_BOOLEAN),
            'json' => json_decode($value, true),
            default => $value,
        };
    }
}
