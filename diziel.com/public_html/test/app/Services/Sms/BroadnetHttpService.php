<?php

namespace App\Services\Sms;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class BroadnetHttpService implements SmsServiceInterface
{
    private string $apiAccessKey;
    private string $systemId;
    private string $password;
    private string $masterId;
    private string $webInterface;
    private int $timeout;
    private int $retry;

    public function __construct()
    {
        $this->apiAccessKey = config('sms.broadnet.api_access_key');
        $this->systemId = config('sms.broadnet.system_id');
        $this->password = config('sms.broadnet.password');
        $this->masterId = config('sms.broadnet.master_id');
        $this->webInterface = config('sms.broadnet.web_interface');
        $this->timeout = config('sms.broadnet.timeout', 30);
        $this->retry = config('sms.broadnet.retry', 3);
    }

    public function sendSms(string $phone, string $message): bool
    {
        $phone = $this->normalizePhoneNumber($phone);
        $endpoints = $this->getApiEndpoints();

        foreach ($endpoints as $endpoint) {
            for ($attempt = 1; $attempt <= $this->retry; $attempt++) {
                try {
                    $response = Http::timeout($this->timeout)
                        ->withHeaders([
                            'Authorization' => 'Bearer '.$this->apiAccessKey,
                            'Content-Type' => 'application/json',
                            'Accept' => 'application/json',
                        ])
                        ->post($endpoint, [
                            'system_id' => $this->systemId,
                            'password' => $this->password,
                            'master_id' => $this->masterId,
                            'to' => $phone,
                            'message' => $message,
                        ]);

                    if ($response->successful()) {
                        Log::info('SMS sent successfully via Broadnet HTTP API', [
                            'phone' => $phone,
                            'endpoint' => $endpoint,
                            'response' => $response->json(),
                        ]);
                        return true;
                    }

                    if ($response->status() === 401 || $response->status() === 403) {
                        break;
                    }

                    Log::warning('SMS send attempt failed', [
                        'phone' => $phone,
                        'endpoint' => $endpoint,
                        'attempt' => $attempt,
                        'status' => $response->status(),
                        'response' => $response->body(),
                    ]);
                } catch (\Exception $e) {
                    Log::error('SMS send exception', [
                        'phone' => $phone,
                        'endpoint' => $endpoint,
                        'attempt' => $attempt,
                        'error' => $e->getMessage(),
                    ]);

                    if ($attempt === $this->retry) {
                        continue;
                    }
                }
            }
        }

        $queryEndpoint = $this->getQueryParameterEndpoint();
        if ($queryEndpoint) {
            try {
                $response = Http::timeout($this->timeout)
                    ->get($queryEndpoint, [
                        'api_key' => $this->apiAccessKey,
                        'system_id' => $this->systemId,
                        'password' => $this->password,
                        'to' => $phone,
                        'message' => $message,
                    ]);

                if ($response->successful()) {
                    Log::info('SMS sent successfully via Broadnet HTTP API (query params)', [
                        'phone' => $phone,
                        'response' => $response->json(),
                    ]);
                    return true;
                }
            } catch (\Exception $e) {
                Log::error('SMS send exception (query params)', [
                    'phone' => $phone,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        Log::error('Failed to send SMS via Broadnet HTTP API after all attempts', [
            'phone' => $phone,
        ]);

        return false;
    }

    private function getApiEndpoints(): array
    {
        $baseUrl = rtrim($this->webInterface, '/');
        $endpoints = [];
        $patterns = [
            '/api/send',
            '/api/sms/send',
            '/api/v1/send',
            '/api/v1/sms/send',
            '/send',
            '/sms/send',
            '/websmpp/api/send',
            '/websmpp/api/sms/send',
        ];

        foreach ($patterns as $pattern) {
            $endpoints[] = $baseUrl.$pattern;
        }

        $baseDomain = parse_url($this->webInterface, PHP_URL_SCHEME).'://'.parse_url($this->webInterface, PHP_URL_HOST);
        if (parse_url($this->webInterface, PHP_URL_PORT)) {
            $baseDomain .= ':'.parse_url($this->webInterface, PHP_URL_PORT);
        }

        foreach ($patterns as $pattern) {
            $endpoints[] = $baseDomain.$pattern;
        }

        return array_unique($endpoints);
    }

    private function getQueryParameterEndpoint(): ?string
    {
        $baseUrl = rtrim($this->webInterface, '/');
        $patterns = ['/api/send', '/send', '/sms/send'];

        foreach ($patterns as $pattern) {
            return $baseUrl.$pattern;
        }

        return null;
    }

    private function normalizePhoneNumber(string $phone): string
    {
        $phone = preg_replace('/[\s\-\(\)]/', '', $phone);
        if (preg_match('/^0/', $phone)) {
            $phone = '20'.substr($phone, 1);
        }
        $phone = ltrim($phone, '+');
        return $phone;
    }
}
