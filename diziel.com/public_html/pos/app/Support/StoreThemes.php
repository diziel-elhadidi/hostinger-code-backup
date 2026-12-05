<?php

namespace App\Support;

use Illuminate\Support\Facades\File;

class StoreThemes
{
    public static function normalize(?string $id): string
    {
        $themeId = trim((string) $id);
        if ($themeId === '') {
            return 'default';
        }

        if ($themeId === 'default' || $themeId === 'uomo') {
            return $themeId;
        }

        if (preg_match('/^uomo-home-(\d+)$/', $themeId, $m) === 1) {
            return 'uomo-home-'.$m[1];
        }

        // Support legacy/URL-like values from imports or old saves.
        if (preg_match('/^uomo\/home-(\d+)\/?$/', $themeId, $m) === 1) {
            return 'uomo-home-'.$m[1];
        }

        if (preg_match('/^home-(\d+)$/', $themeId, $m) === 1) {
            return 'uomo-home-'.$m[1];
        }

        return $themeId;
    }

    /**
     * @return array<int, array{id:string,name:string,description:string,tags:array<int,string>}>
     */
    public static function all(): array
    {
        $base = self::defaultThemes();
        $uomoHomeThemes = self::discoverUomoHomeThemes();

        // Always include base themes first; append discovered uomo-home variants.
        if ($uomoHomeThemes !== []) {
            return array_merge($base, $uomoHomeThemes);
        }

        $themes = config('storefront_themes.themes', []);
        if (! is_array($themes)) {
            return $base;
        }

        $normalized = [];
        foreach ($themes as $theme) {
            if (! is_array($theme)) {
                continue;
            }
            $id = isset($theme['id']) ? trim((string) $theme['id']) : '';
            if ($id === '') {
                continue;
            }
            $name = isset($theme['name']) ? trim((string) $theme['name']) : ucfirst($id);
            $description = isset($theme['description']) ? trim((string) $theme['description']) : '';
            $tags = [];
            if (isset($theme['tags']) && is_array($theme['tags'])) {
                foreach ($theme['tags'] as $tag) {
                    $label = trim((string) $tag);
                    if ($label !== '') {
                        $tags[] = $label;
                    }
                }
            }

            $normalized[] = [
                'id' => $id,
                'name' => $name !== '' ? $name : ucfirst($id),
                'description' => $description,
                'tags' => $tags,
            ];
        }

        return $normalized !== [] ? $normalized : $base;
    }

    /**
     * @return array<int, string>
     */
    public static function ids(): array
    {
        return array_values(array_map(static fn (array $theme): string => $theme['id'], self::all()));
    }

    public static function sanitize(?string $id): string
    {
        $themeId = self::normalize($id);

        if ($themeId === '' || $themeId === 'default') {
            return 'default';
        }

        // Base themes are always valid regardless of discovery state.
        if ($themeId === 'uomo') {
            return 'uomo';
        }

        // Allow Uomo variant IDs even when discovery list is unavailable.
        if (preg_match('/^uomo-home-\d+$/', $themeId) === 1) {
            return $themeId;
        }

        $ids = self::ids();
        return in_array($themeId, $ids, true) ? $themeId : 'default';
    }

    /**
     * @return array<int, array{id:string,name:string,description:string,tags:array<int,string>}>
     */
    private static function defaultThemes(): array
    {
        return [
            [
                'id' => 'default',
                'name' => 'Default',
                'description' => 'Clean, modern layout with a prominent sticky header, rounded cards, and animated product grid.',
                'tags' => ['Modern', 'Rounded', 'Animated'],
            ],
            [
                'id' => 'uomo',
                'name' => 'Uomo',
                'description' => 'Editorial luxury layout with a centered brand header, uppercase navigation, and a fashion-forward footer.',
                'tags' => ['Editorial', 'Luxury', 'Fashion'],
            ],
        ];
    }

    /**
     * @return array<int, array{id:string,name:string,description:string,tags:array<int,string>}>
     */
    private static function discoverUomoHomeThemes(): array
    {
        $uomoPath = base_path('uomo');
        if (! File::isDirectory($uomoPath)) {
            return [];
        }

        $directories = File::directories($uomoPath);
        $themeNumbers = [];

        foreach ($directories as $dir) {
            $name = basename($dir);
            if (! preg_match('/^home-(\d+)$/', $name, $m)) {
                continue;
            }
            $themeNumbers[] = (int) $m[1];
        }

        sort($themeNumbers, SORT_NUMERIC);
        if ($themeNumbers === []) {
            return [];
        }

        $themes = [];
        foreach ($themeNumbers as $n) {
            $themes[] = [
                'id' => "uomo-home-{$n}",
                'name' => "Uomo Home {$n}",
                'description' => "Imported from uomo/home-{$n}",
                'tags' => ['Uomo', 'Folder'],
            ];
        }

        return $themes;
    }
}
