<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;

/**
 * Public Firebase web client keys (same values exposed in any web bundle).
 * Used by firebase-messaging-sw.js to initialize the compat SDK.
 */
class PublicFirebaseWebConfigController extends Controller
{
    public function show(): JsonResponse
    {
        $apiKey            = config('firebase.web_api_key');
        $appId             = config('firebase.web_app_id');
        $messagingSenderId = config('firebase.web_messaging_sender_id');
        $projectId         = config('firebase.web_project_id');
        $authDomain        = config('firebase.web_auth_domain');

        if (! is_string($apiKey) || $apiKey === '' || ! is_string($appId) || $appId === '') {
            return response()->json([
                'message' => 'Firebase web is not configured.',
                'code'    => 'firebase_web_not_configured',
            ], 503);
        }

        return response()->json([
            'data' => array_filter([
                'apiKey'            => $apiKey,
                'appId'             => $appId,
                'messagingSenderId' => $messagingSenderId,
                'projectId'         => $projectId,
                'authDomain'        => $authDomain,
            ]),
        ]);
    }
}
