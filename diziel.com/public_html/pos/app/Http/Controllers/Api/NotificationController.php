<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\VendorNotification;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = $this->scopedForUser($user)->latest();

        $notifications = $query->paginate($request->integer('per_page', 20));

        return response()->json([
            'data'         => collect($notifications->items())->map(fn (VendorNotification $n) => $this->format($n)),
            'unread_count' => $this->scopedForUser($user)->where('is_read', false)->count(),
            'meta'         => [
                'current_page' => $notifications->currentPage(),
                'last_page'    => $notifications->lastPage(),
                'per_page'     => $notifications->perPage(),
                'total'        => $notifications->total(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function unreadCount(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'unread_count' => $this->scopedForUser($user)->where('is_read', false)->count(),
            'message'      => 'Success.',
        ]);
    }

    public function markRead(Request $request, VendorNotification $vendorNotification): JsonResponse
    {
        $user = $request->user();
        if (! $this->userOwnsNotification($user, $vendorNotification)) {
            return response()->json(['message' => 'Notification not found.', 'code' => 'not_found'], 404);
        }

        $vendorNotification->markRead();

        return response()->json(['data' => $this->format($vendorNotification->fresh()), 'message' => 'Marked as read.']);
    }

    public function markAllRead(Request $request): JsonResponse
    {
        $user = $request->user();
        $this->scopedForUser($user)->where('is_read', false)->update(['is_read' => true]);

        return response()->json(['data' => null, 'message' => 'All notifications marked as read.']);
    }

    private function scopedForUser(User $user): Builder
    {
        return VendorNotification::query()
            ->where('vendor_id', $user->vendor_id)
            ->where(function ($q) use ($user) {
                $q->where('user_id', $user->id)
                    ->orWhereNull('user_id');
            });
    }

    private function userOwnsNotification(User $user, VendorNotification $n): bool
    {
        if ($n->vendor_id !== $user->vendor_id) {
            return false;
        }

        return $n->user_id === null || $n->user_id === $user->id;
    }

    private function format(VendorNotification $n): array
    {
        $data = is_array($n->data) ? $n->data : [];

        return [
            'id'         => $n->id,
            'type'       => $n->type,
            'title'      => $n->title,
            'message'    => $n->message,
            'data'       => $data,
            'read'       => $n->is_read,
            'created_at' => $n->created_at->toDateTimeString(),
        ];
    }
}
