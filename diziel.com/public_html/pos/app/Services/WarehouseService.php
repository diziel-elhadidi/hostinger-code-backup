<?php

namespace App\Services;

use App\Models\Warehouse;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class WarehouseService
{
    public function list(array $filters, User $user): LengthAwarePaginator
    {
        return Warehouse::with('branch:id,name')
            ->where('vendor_id', $user->vendor_id)
            ->when($filters['branch_id'] ?? null, fn ($q, $v) => $q->where('branch_id', $v))
            ->when(isset($filters['is_active']), fn ($q) => $q->where('is_active', $filters['is_active']))
            ->when($filters['search'] ?? null, fn ($q, $s) =>
                $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('code', 'like', "%{$s}%"))
            )
            ->orderBy('name')
            ->paginate($filters['per_page'] ?? 50);
    }

    public function create(array $data, User $user): Warehouse
    {
        return DB::transaction(function () use ($data, $user) {
            if ($data['is_default'] ?? false) {
                $this->clearDefault($user->vendor_id, $data['branch_id']);
            }

            $warehouse = Warehouse::create(array_merge($data, [
                'vendor_id' => $user->vendor_id,
            ]));

            // If this is the first warehouse for the branch, force it default
            $count = Warehouse::where('vendor_id', $user->vendor_id)
                ->where('branch_id', $data['branch_id'])
                ->count();

            if ($count === 1) {
                $warehouse->update(['is_default' => true]);
            }

            return $warehouse->load('branch:id,name');
        });
    }

    public function update(Warehouse $warehouse, array $data): Warehouse
    {
        return DB::transaction(function () use ($warehouse, $data) {
            if (($data['is_default'] ?? false) && ! $warehouse->is_default) {
                $this->clearDefault($warehouse->vendor_id, $warehouse->branch_id);
            }

            $warehouse->update($data);
            return $warehouse->fresh('branch:id,name');
        });
    }

    public function setDefault(Warehouse $warehouse): Warehouse
    {
        return DB::transaction(function () use ($warehouse) {
            $this->clearDefault($warehouse->vendor_id, $warehouse->branch_id);
            $warehouse->update(['is_default' => true]);
            return $warehouse->fresh();
        });
    }

    public function delete(Warehouse $warehouse): void
    {
        if ($warehouse->is_default) {
            throw ValidationException::withMessages([
                'warehouse' => ['Cannot delete the default warehouse. Set another as default first.'],
            ]);
        }

        $hasMovements = $warehouse->stockMovements()->exists();
        if ($hasMovements) {
            throw ValidationException::withMessages([
                'warehouse' => ['Cannot delete a warehouse that has stock movements.'],
            ]);
        }

        $warehouse->delete();
    }

    private function clearDefault(string $vendorId, string $branchId): void
    {
        Warehouse::where('vendor_id', $vendorId)
            ->where('branch_id', $branchId)
            ->where('is_default', true)
            ->update(['is_default' => false]);
    }
}
