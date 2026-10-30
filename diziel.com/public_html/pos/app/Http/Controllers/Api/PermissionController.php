<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\PermissionCatalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Returns the vendor-facing permission catalogue, grouped by module.
 *
 * The frontend role editor uses this response as its single source of truth
 * for what to display — no permission keys are hardcoded in the React layer.
 */
class PermissionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $modules = [];
        foreach (PermissionCatalog::modules() as $key => $module) {
            $modules[] = [
                'key'         => $key,
                'label'       => $module['label']       ?? ucfirst($key),
                'description' => $module['description'] ?? null,
                'icon'        => $module['icon']        ?? null,
                'order'       => $module['order']       ?? 0,
                'permissions' => collect($module['permissions'] ?? [])
                    ->map(fn ($meta, $name) => [
                        'name'        => $name,
                        'label'       => $meta['label']       ?? $name,
                        'description' => $meta['description'] ?? null,
                    ])
                    ->values()
                    ->all(),
            ];
        }

        return response()->json([
            'data'    => [
                'modules' => $modules,
                'aliases' => collect(PermissionCatalog::aliases())
                    ->map(fn ($meta, $name) => [
                        'name'        => $name,
                        'expands_to'  => $meta['expands_to'] ?? [],
                        'description' => $meta['description'] ?? null,
                    ])
                    ->values()
                    ->all(),
            ],
            'message' => 'Success.',
        ]);
    }
}
