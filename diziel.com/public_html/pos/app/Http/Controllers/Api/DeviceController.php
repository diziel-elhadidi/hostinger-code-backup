<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Device\StoreDeviceRequest;
use App\Http\Requests\Device\UpdateDeviceRequest;
use App\Models\Branch;
use App\Models\Device;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * @deprecated Legacy POS devices module is deprecated in favor of user-based `user_devices` sessions.
 */
class DeviceController extends Controller
{
    /**
     * List devices. POS: active only + optional branch_id.
     * Management: pass include_inactive=1 with devices.manage.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $vendorId = $user->vendor_id;

        $canPos = $user->hasPermission('orders.create');
        $canManage = $user->hasPermission('devices.manage');

        if (! $canPos && ! $canManage) {
            return response()->json(['message' => 'Forbidden.', 'code' => 'forbidden'], 403);
        }

        if (! Device::where('vendor_id', $vendorId)->exists() && $this->shouldAutoCreateDefault()) {
            $branch = Branch::query()
                ->where('vendor_id', $vendorId)
                ->where('is_active', true)
                ->orderByDesc('is_main')
                ->orderBy('name')
                ->first();

            if ($branch) {
                Device::create([
                    'vendor_id'  => $vendorId,
                    'branch_id'  => $branch->id,
                    'name'       => 'Default POS',
                    'type'       => 'pos',
                    'identifier' => 'POS-'.Str::upper(Str::random(8)),
                    'is_active'  => true,
                ]);
            }
        }

        $includeInactive = $request->boolean('include_inactive') && $canManage;

        $devices = Device::query()
            ->where('vendor_id', $vendorId)
            ->when($request->filled('branch_id'), fn ($q) => $q->where('branch_id', $request->branch_id))
            ->when(! $includeInactive, fn ($q) => $q->where('is_active', true))
            ->with(['branch:id,name'])
            ->orderBy('name')
            ->get();

        return response()->json([
            'data'    => $devices->map(fn (Device $d) => $this->formatDevice($d)),
            'message' => 'Success.',
        ]);
    }

    public function store(StoreDeviceRequest $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;
        $data = $request->validated();

        $active = ($data['status'] ?? 'active') === 'active';

        $device = Device::create([
            'vendor_id'  => $vendorId,
            'branch_id'  => $data['branch_id'],
            'name'       => $data['name'],
            'type'       => $data['type'] ?? 'pos',
            'identifier' => $this->uniqueIdentifier($vendorId),
            'is_active'  => $active,
        ]);

        $device->load('branch:id,name');

        return response()->json(['data' => $this->formatDevice($device), 'message' => 'Device created.'], 201);
    }

    public function update(UpdateDeviceRequest $request, string $device): JsonResponse
    {
        $d = $this->deviceForVendor($request, $device);
        $data = $request->validated();

        if (isset($data['name'])) {
            $d->name = $data['name'];
        }
        if (isset($data['branch_id'])) {
            $d->branch_id = $data['branch_id'];
        }
        if (isset($data['type'])) {
            $d->type = $data['type'];
        }
        if (isset($data['status'])) {
            $d->is_active = $data['status'] === 'active';
        }

        $d->save();
        $d->load('branch:id,name');

        return response()->json(['data' => $this->formatDevice($d->fresh()), 'message' => 'Device updated.']);
    }

    public function destroy(Request $request, string $device): JsonResponse
    {
        $d = $this->deviceForVendor($request, $device);
        $d->delete();

        return response()->json(['data' => null, 'message' => 'Device deleted.']);
    }

    private function deviceForVendor(Request $request, string $id): Device
    {
        return Device::where('vendor_id', $request->user()->vendor_id)->findOrFail($id);
    }

    private function uniqueIdentifier(string $vendorId): string
    {
        do {
            $identifier = 'POS-'.Str::upper(Str::random(8));
        } while (Device::where('vendor_id', $vendorId)->where('identifier', $identifier)->exists());

        return $identifier;
    }

    private function shouldAutoCreateDefault(): bool
    {
        if (! app()->environment('local')) {
            return false;
        }

        return (bool) config('pos.auto_create_device', true);
    }

    /**
     * @return array<string, mixed>
     */
    private function formatDevice(Device $d): array
    {
        return [
            'id'          => $d->id,
            'vendor_id'   => $d->vendor_id,
            'branch_id'   => $d->branch_id,
            'branch_name' => $d->branch?->name,
            'name'        => $d->name,
            'type'        => $d->type,
            'identifier'  => $d->identifier,
            'status'      => $d->is_active ? 'active' : 'inactive',
            'is_active'   => $d->is_active,
            'last_seen_at'=> $d->last_seen_at?->toDateTimeString(),
        ];
    }
}
