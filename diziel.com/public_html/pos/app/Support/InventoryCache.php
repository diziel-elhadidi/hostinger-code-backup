<?php

namespace App\Support;

use Closure;
use Illuminate\Cache\TaggableStore;
use Illuminate\Contracts\Cache\Repository as CacheRepository;
use Illuminate\Support\Facades\Cache;

class InventoryCache
{
    public function rememberVendor(string $scope, string $vendorId, array $filters, int $ttlSeconds, Closure $callback): mixed
    {
        $key = $this->scopedKey($scope, $vendorId, $filters);
        return $this->storeForVendor($vendorId)->remember($key, now()->addSeconds($ttlSeconds), $callback);
    }

    public function flushVendor(string $vendorId): void
    {
        $this->storeForVendor($vendorId)->flush();
    }

    public function invalidateWarehouse(string $vendorId, ?string $warehouseId): void
    {
        $this->bumpScopeVersion($vendorId, 'inventory');
        $this->bumpScopeVersion($vendorId, 'reports');
        $this->bumpScopeVersion($vendorId, 'movements');

        if ($warehouseId) {
            $this->bumpScopeVersion($vendorId, "warehouse:{$warehouseId}");
        }
    }

    public function invalidateMovements(string $vendorId): void
    {
        $this->bumpScopeVersion($vendorId, 'inventory');
        $this->bumpScopeVersion($vendorId, 'movements');
        $this->bumpScopeVersion($vendorId, 'reports');
    }

    private function scopedKey(string $scope, string $vendorId, array $filters): string
    {
        ksort($filters);
        $inventoryVersion = $this->scopeVersion($vendorId, 'inventory');
        $reportVersion = $this->scopeVersion($vendorId, 'reports');
        $movementVersion = $this->scopeVersion($vendorId, 'movements');
        $warehouseVersion = isset($filters['warehouse_id']) && $filters['warehouse_id']
            ? $this->scopeVersion($vendorId, "warehouse:{$filters['warehouse_id']}")
            : 1;

        return implode(':', [
            $scope,
            "vendor:{$vendorId}",
            "iv{$inventoryVersion}",
            "rv{$reportVersion}",
            "mv{$movementVersion}",
            "wv{$warehouseVersion}",
            md5(json_encode($filters)),
        ]);
    }

    private function scopeVersion(string $vendorId, string $scope): int
    {
        $key = $this->versionKey($vendorId, $scope);
        return (int) $this->storeForVendor($vendorId)->rememberForever($key, fn () => 1);
    }

    private function bumpScopeVersion(string $vendorId, string $scope): void
    {
        $store = $this->storeForVendor($vendorId);
        $key = $this->versionKey($vendorId, $scope);
        $current = (int) $store->rememberForever($key, fn () => 1);
        $store->forever($key, $current + 1);
    }

    private function versionKey(string $vendorId, string $scope): string
    {
        return "inventory.version:vendor:{$vendorId}:{$scope}";
    }

    private function storeForVendor(string $vendorId): CacheRepository
    {
        $store = Cache::getStore();
        if ($store instanceof TaggableStore) {
            return Cache::tags(['inventory', "vendor:{$vendorId}"]);
        }

        return Cache::store();
    }
}
