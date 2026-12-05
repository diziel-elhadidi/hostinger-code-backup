<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Branch\StoreBranchRequest;
use App\Http\Requests\Branch\UpdateBranchRequest;
use App\Models\Branch;
use App\Models\Device;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class BranchController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $query = Branch::query()->where('vendor_id', $vendorId);

        $includeInactive = $request->boolean('include_inactive')
            && $request->user()->hasPermission('branches.manage');

        if (! $includeInactive) {
            $query->where('is_active', true);
        }

        $branches = $query->orderByDesc('is_main')->orderBy('name')->get();

        return response()->json([
            'data'    => $branches->map(fn (Branch $b) => $this->formatBranch($b)),
            'message' => 'Success.',
        ]);
    }

    public function store(StoreBranchRequest $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $isFirst = ! Branch::where('vendor_id', $vendorId)->exists();

        $data = $request->validated();
        $address = $data['location'] ?? null;

        $isMain = $isFirst || ($data['is_main'] ?? false);

        $branch = Branch::create([
            'vendor_id' => $vendorId,
            'name'      => $data['name'],
            'address'   => $address,
            'is_main'   => $isMain,
            'is_active' => $data['is_active'] ?? true,
        ]);

        if ($isMain) {
            $this->clearOtherMainFlags($vendorId, $branch->id);
        }

        return response()->json(['data' => $this->formatBranch($branch->fresh()), 'message' => 'Branch created.'], 201);
    }

    public function update(UpdateBranchRequest $request, string $branch): JsonResponse
    {
        $b = $this->branchForVendor($request, $branch);

        $data = $request->validated();

        if (array_key_exists('location', $data)) {
            $b->address = $data['location'];
        }
        if (array_key_exists('name', $data)) {
            $b->name = $data['name'];
        }
        if (array_key_exists('is_active', $data)) {
            $b->is_active = $data['is_active'];
        }
        if (($data['is_main'] ?? false) === true) {
            $b->is_main = true;
            $this->clearOtherMainFlags($b->vendor_id, $b->id);
        }

        $b->save();

        return response()->json(['data' => $this->formatBranch($b->fresh()), 'message' => 'Branch updated.']);
    }

    public function destroy(Request $request, string $branch): JsonResponse
    {
        $b = $this->branchForVendor($request, $branch);

        $branchCount = Branch::where('vendor_id', $b->vendor_id)->count();
        if ($branchCount <= 1) {
            return response()->json(['message' => 'Cannot delete the only branch for this account.', 'code' => 'only_branch'], 422);
        }

        if (Device::where('branch_id', $b->id)->exists()) {
            return response()->json(['message' => 'Move or delete devices assigned to this branch first.', 'code' => 'has_devices'], 422);
        }

        $wasMain = $b->is_main;
        $vendorId = $b->vendor_id;

        $b->delete();

        if ($wasMain) {
            Branch::where('vendor_id', $vendorId)->orderByDesc('is_active')->orderBy('name')->first()?->update(['is_main' => true]);
        }

        return response()->json(['data' => null, 'message' => 'Branch deleted.']);
    }

    private function branchForVendor(Request $request, string $id): Branch
    {
        return Branch::where('vendor_id', $request->user()->vendor_id)->findOrFail($id);
    }

    private function clearOtherMainFlags(string $vendorId, string $exceptBranchId): void
    {
        Branch::where('vendor_id', $vendorId)
            ->whereKeyNot($exceptBranchId)
            ->update(['is_main' => false]);
    }

    /**
     * @return array<string, mixed>
     */
    private function formatBranch(Branch $b): array
    {
        return [
            'id'         => $b->id,
            'vendor_id'  => $b->vendor_id,
            'name'       => $b->name,
            'location'   => $b->address,
            'is_main'    => $b->is_main,
            'is_active'  => $b->is_active,
            'created_at' => $b->created_at->toDateTimeString(),
        ];
    }
}
