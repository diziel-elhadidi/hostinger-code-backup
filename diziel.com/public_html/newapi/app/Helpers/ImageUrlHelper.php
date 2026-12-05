<?php

namespace App\Helpers;

use Illuminate\Support\Facades\Storage;

class ImageUrlHelper
{
    /**
     * Normalize image URL to relative path with storage prefix.
     * 
     * - If it's already a full URL, use it as is
     * - Otherwise, get URL from storage driver and strip APP_URL if local
     * - Returns relative path like "storage/users/xxx.jpg" or full URL if remote
     *
     * @param  string|null  $url  The image URL or path to normalize
     * @return string|null The normalized path or full URL
     */
    public static function normalize(?string $url): ?string
    {
        if (empty($url)) {
            return null;
        }

        // If it's already a full URL in the database, use it as is
        if (filter_var($url, FILTER_VALIDATE_URL)) {
            return $url;
        }

        // Get URL from storage driver
        $storageUrl = Storage::disk('public')->url($url);
        
        // If URL starts with APP_URL (local), strip it to return relative path
        $appUrl = config('app.url');
        if (str_starts_with($storageUrl, $appUrl)) {
            return str_replace($appUrl, '', $storageUrl);
        }

        // Otherwise, return the full storage URL (for remote storage like S3)
        return $storageUrl;
    }
}

