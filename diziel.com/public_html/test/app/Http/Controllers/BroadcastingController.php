<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Broadcast;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Broadcasting', description: 'Broadcasting authentication endpoints for real-time features')]
class BroadcastingController extends Controller
{
    #[OA\Post(
        path: '/broadcasting/auth',
        summary: 'Authenticate broadcasting channel',
        description: 'Authenticate a user for private broadcasting channels. This endpoint is required for Laravel Echo and Pusher private channel authentication. Used for real-time features like chat messages. The user must be authenticated.',
        tags: ['Broadcasting'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'socket_id', type: 'string', example: '123.456', description: 'Socket ID from Pusher client'),
                    new OA\Property(property: 'channel_name', type: 'string', example: 'private-trip.123', description: 'Channel name to authenticate'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Channel authenticated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'auth', type: 'string', example: 'pusher_key:signature', description: 'Authentication signature for the channel'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - User does not have access to this channel'),
        ]
    )]
    public function auth(Request $request)
    {
        // Ensure we return JSON response
        $request->headers->set('Accept', 'application/json');

        \Log::info('Broadcasting auth request received', [
            'channel_name' => $request->input('channel_name'),
            'socket_id' => $request->input('socket_id'),
            'user_id' => $request->user()?->id,
            'all_request_data' => $request->all(),
        ]);

        try {
            // Log before calling Broadcast::auth()
            \Log::info('About to call Broadcast::auth()', [
                'channel_name' => $request->input('channel_name'),
                'user_id' => $request->user()?->id,
            ]);

            $response = Broadcast::auth($request);

            \Log::info('Broadcast::auth() response', [
                'response_is_null' => $response === null,
                'response_type' => $response ? (is_object($response) ? get_class($response) : gettype($response)) : 'null',
            ]);

            // Check if response is null
            if ($response === null) {
                \Log::error('Broadcasting auth returned null', [
                    'request_data' => $request->all(),
                    'user' => $request->user()?->id,
                    'channel_name' => $request->input('channel_name'),
                ]);

                return response()->json([
                    'error' => 'Authentication failed',
                    'message' => 'Unable to authenticate broadcasting channel',
                ], 403);
            }

            // If response is an array (which is valid for Pusher), convert it to JSON response
            if (is_array($response)) {
                return response()->json($response);
            }

            // If response is a Response object, return it directly
            if (is_object($response) && method_exists($response, 'getContent')) {
                $content = $response->getContent();
                if (empty($content) || ! $response->headers->contains('Content-Type', 'application/json')) {
                    \Log::error('Broadcasting auth failed - invalid response', [
                        'request_data' => $request->all(),
                        'user' => $request->user()?->id,
                        'response_content' => $content,
                    ]);

                    return response()->json([
                        'error' => 'Authentication failed',
                        'message' => 'Unable to authenticate broadcasting channel',
                    ], 403);
                }

                return $response;
            }

            // Fallback: return response as JSON
            return response()->json($response);
        } catch (\Exception $e) {
            \Log::error('Broadcasting auth exception', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
                'request_data' => $request->all(),
            ]);

            return response()->json([
                'error' => 'Authentication error',
                'message' => $e->getMessage(),
            ], 500);
        }
    }
}
