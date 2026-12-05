<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DeviceToken;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class DeviceTokenController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token'    => ['required', 'string', 'max:4096'],
            'platform' => ['required', 'string', Rule::in(['web', 'mobile'])],
        ]);

        $user = $request->user();
        if (! $user->vendor_id) {
            return response()->json(['message' => 'No vendor context.', 'code' => 'no_vendor'], 422);
        }

        DeviceToken::query()->updateOrCreate(
            ['token' => $data['token']],
            [
                'user_id'   => $user->id,
                'vendor_id' => $user->vendor_id,
                'platform'  => $data['platform'],
            ]
        );

        return response()->json(['message' => 'Device token saved.', 'code' => 'ok']);
    }

    public function destroy(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'max:4096'],
        ]);

        $deleted = DeviceToken::query()
            ->where('token', $data['token'])
            ->where('user_id', $request->user()->id)
            ->delete();

        return response()->json([
            'message' => $deleted ? 'Device token removed.' : 'Token not found.',
            'code'    => $deleted ? 'ok' : 'not_found',
        ], $deleted ? 200 : 404);
    }
}
