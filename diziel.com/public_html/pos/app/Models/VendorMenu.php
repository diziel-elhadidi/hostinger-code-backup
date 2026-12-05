<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class VendorMenu extends Model
{
    use HasFactory, HasUlids;

    protected $fillable = [
        'vendor_id',
        'slug',
        'name',
        'logo_path',
        'primary_color',
        'background_color',
        'text_color',
        'theme_id',
        'phones',
        'address',
        'description',
        'instagram_url',
        'whatsapp_number',
        'facebook_url',
        'snapchat_url',
        'website_url',
        'show_prices',
        'currency',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'phones'      => 'array',
            'theme_id'    => 'integer',
            'show_prices' => 'boolean',
            'is_active'   => 'boolean',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function productConfigs(): HasMany
    {
        return $this->hasMany(MenuProductConfig::class, 'menu_id')->orderBy('display_order');
    }
}
