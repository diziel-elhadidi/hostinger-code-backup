<?php

namespace App\Http\Middleware;

use App\Models\Trip;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Structured logging for /api/v1/trips/* to correlate Flutter (client) vs API behaviour.
 *
 * Enable: LOG_TRIP_API_FLOW=true in .env, or leave unset and rely on APP_DEBUG=true.
 * Output: storage/logs/trip-api.log (channel trip_api).
 */
class LogTripApiFlow
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $this->shouldHandle($request)) {
            return $next($request);
        }

        $requestId = $request->attributes->get('request_id');
        $tripRoute = $request->route('trip');

        $tripId = null;
        $tripSnapshot = null;
        if ($tripRoute instanceof Trip) {
            $tripId = $tripRoute->id;
            $tripSnapshot = [
                'status' => $tripRoute->status?->value,
                'allows_offers' => $tripRoute->allows_offers,
                'organization_id' => $tripRoute->organization_id,
                'exclusive_until' => $tripRoute->exclusive_until?->toIso8601String(),
            ];
        }

        Log::channel('trip_api')->info('trip_api_flow.request', [
            'request_id' => $requestId,
            'method' => $request->method(),
            'path' => $request->path(),
            'user_id' => $request->user()?->id,
            'user_type' => $request->user()?->type?->value,
            'trip_id' => $tripId,
            'trip_snapshot' => $tripSnapshot,
            'query' => $request->query->all(),
            'body_summary' => $this->bodySummary($request),
        ]);

        $response = $next($request);

        $row = [
            'request_id' => $requestId,
            'status_code' => $response->getStatusCode(),
            'path' => $request->path(),
            'trip_id' => $tripId,
            'response_summary' => $this->responseSummary($response),
        ];

        if ($response->getStatusCode() >= 400) {
            Log::channel('trip_api')->warning('trip_api_flow.response_error', $row);
        } else {
            Log::channel('trip_api')->info('trip_api_flow.response_ok', $row);
        }

        return $response;
    }

    private function shouldHandle(Request $request): bool
    {
        if (! str_starts_with($request->path(), 'api/v1/trips')) {
            return false;
        }

        $flag = config('logging.log_trip_api_flow');
        if ($flag !== null && $flag !== '') {
            return filter_var($flag, FILTER_VALIDATE_BOOLEAN);
        }

        return (bool) config('app.debug', false);
    }

    /**
     * @return array<string, mixed>
     */
    private function bodySummary(Request $request): array
    {
        $keys = [
            'vehicle_id', 'fare_type', 'offer_id', 'allows_offers', 'exclusive_duration_minutes',
            'company_only', 'status', 'per_page', 'page', 'required_slots',
        ];
        $out = [];
        foreach ($keys as $key) {
            if ($request->has($key)) {
                $out[$key] = $request->input($key);
            }
        }

        return $out;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function responseSummary(Response $response): ?array
    {
        if (! $response instanceof JsonResponse) {
            return ['type' => 'non_json'];
        }

        $data = $response->getData(true);
        if (! is_array($data)) {
            return null;
        }

        $summary = [
            'success' => $data['success'] ?? null,
            'message' => $data['message'] ?? null,
            'error_code' => $data['error_code'] ?? null,
            'request_id' => $data['request_id'] ?? null,
        ];

        if (isset($data['errors'])) {
            $summary['errors'] = $data['errors'];
        }

        if (isset($data['data']) && is_array($data['data'])) {
            if (array_key_exists('data', $data['data']) && is_array($data['data']['data'])) {
                $summary['list_count'] = count($data['data']['data']);
            } elseif (array_key_exists('id', $data['data'])) {
                $summary['data_trip_id'] = $data['data']['id'] ?? null;
                $summary['data_allows_offers'] = $data['data']['allows_offers'] ?? null;
            }
        }

        return $summary;
    }
}
