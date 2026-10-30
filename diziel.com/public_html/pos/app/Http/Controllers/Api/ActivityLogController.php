<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ActivityLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $logs = ActivityLog::with('user:id,name,email')
            ->where('vendor_id', $vendorId)
            ->when($request->user_id, fn ($q) => $q->where('user_id', $request->user_id))
            ->when($request->action,  fn ($q) => $q->where('action', $request->action))
            ->when($request->date_from, fn ($q) => $q->whereDate('created_at', '>=', $request->date_from))
            ->when($request->date_to,   fn ($q) => $q->whereDate('created_at', '<=', $request->date_to))
            ->orderByDesc('created_at')
            ->paginate($request->integer('per_page', 25));

        return response()->json([
            'data' => collect($logs->items())->map(fn (ActivityLog $l) => [
                'id'           => $l->id,
                'action'       => $l->action,
                'entity'       => $l->reference_type ? class_basename($l->reference_type) : null,
                'entity_id'    => $l->reference_id,
                'ip_address'   => $l->ip_address,
                'user_agent'   => $l->user_agent,
                'created_at'   => $l->created_at->toDateTimeString(),
                'user'         => $l->user ? ['id' => $l->user->id, 'name' => $l->user->name, 'email' => $l->user->email] : null,
            ]),
            'meta' => [
                'current_page' => $logs->currentPage(),
                'last_page'    => $logs->lastPage(),
                'per_page'     => $logs->perPage(),
                'total'        => $logs->total(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function users(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $users = User::select('id', 'name', 'email')
            ->where('vendor_id', $vendorId)
            ->orderBy('name')
            ->get();

        return response()->json(['data' => $users, 'message' => 'Success.']);
    }
}
