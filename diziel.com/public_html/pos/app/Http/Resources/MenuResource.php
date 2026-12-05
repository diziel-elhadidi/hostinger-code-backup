<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class MenuResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id'               => $this->id,
            'vendor_id'        => $this->vendor_id,
            'slug'             => $this->slug,
            'name'             => $this->name,
            'logo_path'        => $this->logo_path,
            'logo_url'         => $this->resolveLogoUrl(),
            'primary_color'    => $this->primary_color,
            'background_color' => $this->background_color,
            'text_color'       => $this->text_color,
            'theme_id'         => $this->theme_id,
            'phones'           => $this->phones ?? [],
            'address'          => $this->address,
            'description'      => $this->description,
            'instagram_url'    => $this->instagram_url,
            'whatsapp_number'  => $this->whatsapp_number,
            'facebook_url'     => $this->facebook_url,
            'snapchat_url'     => $this->snapchat_url,
            'website_url'      => $this->website_url,
            'show_prices'      => $this->show_prices,
            'currency'         => $this->currency,
            'is_active'        => $this->is_active,
            'updated_at'       => $this->updated_at?->toDateTimeString(),
        ];
    }

    private function resolveLogoUrl(): ?string
    {
        $path = $this->logo_path;
        if (! is_string($path) || $path === '') {
            return null;
        }

        // Imported logos may be absolute (e.g. Firebase Storage) URLs — pass through.
        if (str_starts_with($path, 'http://') || str_starts_with($path, 'https://')) {
            return $path;
        }

        return Storage::disk('public')->url($path).'?v='.$this->updated_at?->timestamp;
    }
}
