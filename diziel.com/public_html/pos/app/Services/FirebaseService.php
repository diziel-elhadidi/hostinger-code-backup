<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Exception\Messaging\InvalidArgument as MessagingInvalidArgument;
use Kreait\Firebase\Exception\Messaging\NotFound as MessagingNotFound;
use Kreait\Firebase\Factory;
use Kreait\Firebase\Messaging\CloudMessage;
use Kreait\Firebase\Messaging\Notification;

class FirebaseService
{
    private ?Factory $factory = null;

    public function isAdminConfigured(): bool
    {
        $path = $this->credentialsPath();

        return $path !== null && is_readable($path);
    }

    public function isAnalyticsConfigured(): bool
    {
        return filled(config('firebase.measurement_id'))
            && filled(config('firebase.measurement_api_secret'));
    }

    /**
     * Lazily built Admin SDK factory (validates credentials file when first used).
     */
    public function factory(): ?Factory
    {
        if (! $this->isAdminConfigured()) {
            return null;
        }

        if ($this->factory === null) {
            $this->factory = (new Factory)
                ->withServiceAccount($this->credentialsPath());
        }

        return $this->factory;
    }

    /**
     * Server-side event to GA4 / Firebase Analytics via Measurement Protocol.
     *
     * @param  array<string, mixed>  $params
     */
    public function logEvent(string $name, array $params = []): void
    {
        if (! $this->isAnalyticsConfigured()) {
            return;
        }

        $measurementId = (string) config('firebase.measurement_id');
        $secret        = (string) config('firebase.measurement_api_secret');

        $payload = [
            'client_id' => $params['client_id'] ?? $this->anonymousClientId($params),
            'events'    => [
                [
                    'name'   => $name,
                    'params' => $this->stringifyParams($params),
                ],
            ],
        ];

        try {
            $response = Http::timeout(5)->post(
                'https://www.google-analytics.com/mp/collect?measurement_id='.urlencode($measurementId).'&api_secret='.urlencode($secret),
                $payload
            );

            if (! $response->successful()) {
                Log::warning('firebase_analytics_mp_failed', [
                    'status' => $response->status(),
                    'body'   => $response->body(),
                ]);
            }
        } catch (\Throwable $e) {
            Log::warning('firebase_analytics_mp_exception', ['message' => $e->getMessage()]);
        }
    }

    /**
     * @param  array<string, mixed>  $params
     */
    private function stringifyParams(array $params): array
    {
        unset($params['client_id']);

        $out = [];
        foreach ($params as $k => $v) {
            if ($v === null) {
                continue;
            }
            if (is_float($v) || is_int($v)) {
                $out[$k] = $v;
            } elseif (is_bool($v)) {
                $out[$k] = $v ? '1' : '0';
            } else {
                $out[$k] = (string) $v;
            }
        }

        return $out;
    }

    /**
     * @param  array<string, mixed>  $params
     */
    private function anonymousClientId(array $params): string
    {
        $seed = ($params['vendor_id'] ?? '').':'.($params['order_id'] ?? '').':'.microtime(true);

        return substr(sha1((string) $seed), 0, 32);
    }

    private function credentialsPath(): ?string
    {
        $path = config('firebase.credentials_path');
        if (! is_string($path) || $path === '') {
            return null;
        }

        if (! str_starts_with($path, DIRECTORY_SEPARATOR) && ! preg_match('#^[A-Za-z]:\\\\#', $path)) {
            $path = base_path($path);
        }

        return $path;
    }

    /**
     * Send a single-device FCM notification (web + native).
     *
     * @param  array<string, mixed>  $data  Custom data; values are cast to strings for FCM.
     * @return 'sent'|'skipped'|'invalid_token'|'error'
     */
    public function sendPush(string $token, string $title, string $body, array $data = []): string
    {
        $factory = $this->factory();
        if ($factory === null || $token === '') {
            return 'skipped';
        }

        $stringData = [];
        foreach ($data as $k => $v) {
            if (! is_string($k) || $k === '') {
                continue;
            }
            if (is_scalar($v) || $v === null) {
                $stringData[$k] = $v === null ? '' : (string) $v;
            } else {
                $enc = json_encode($v, JSON_UNESCAPED_UNICODE);
                $stringData[$k] = is_string($enc) ? $enc : '';
            }
        }

        $message = CloudMessage::new()
            ->toToken($token)
            ->withNotification(Notification::create($title, $body));

        if ($stringData !== []) {
            $message = $message->withData($stringData);
        }

        try {
            $factory->createMessaging()->send($message);

            return 'sent';
        } catch (MessagingNotFound|MessagingInvalidArgument) {
            return 'invalid_token';
        } catch (\Throwable $e) {
            Log::warning('fcm_send_failed', [
                'message' => $e->getMessage(),
            ]);

            return 'error';
        }
    }
}
