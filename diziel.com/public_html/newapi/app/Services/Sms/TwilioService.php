<?php

namespace App\Services\Sms;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class TwilioService implements SmsServiceInterface
{
    private string $accountSid;
    private string $authToken;
    private string $from;
    private bool $useWhatsapp;
    private int $timeout;

    public function __construct()
    {
        $this->accountSid = (string) config('sms.twilio.account_sid', '');
        $this->authToken = (string) config('sms.twilio.auth_token', '');
        $this->from = (string) config('sms.twilio.from', '');
        $this->useWhatsapp = (bool) config('sms.twilio.use_whatsapp', false);
        $this->timeout = (int) config('sms.twilio.timeout', 30);
    }

    public function sendSms(string $phone, string $message): bool
    {
        if ($this->accountSid === '' || $this->authToken === '' || $this->from === '') {
            Log::warning('Twilio credentials not configured', [
                'has_account_sid' => $this->accountSid !== '',
                'has_auth_token' => $this->authToken !== '',
                'has_from' => $this->from !== '',
            ]);
            return false;
        }

        $to = $this->normalizeToE164($phone);
        $from = $this->normalizeFrom($this->from);

        if ($this->useWhatsapp) {
            $to = $this->ensureWhatsappPrefix($to);
            $from = $this->ensureWhatsappPrefix($from);
        }

        $url = "https://api.twilio.com/2010-04-01/Accounts/{$this->accountSid}/Messages.json";

        try {
            $response = Http::timeout($this->timeout)
                ->asForm()
                ->withBasicAuth($this->accountSid, $this->authToken)
                ->post($url, [
                    'From' => $from,
                    'To' => $to,
                    'Body' => $message,
                ]);

            if ($response->successful()) {
                Log::info('OTP message sent via Twilio', [
                    'channel' => $this->useWhatsapp ? 'whatsapp' : 'sms',
                    'to' => $to,
                    'from' => $from,
                    'sid' => $response->json('sid'),
                    'status' => $response->json('status'),
                ]);
                return true;
            }

            Log::error('Failed to send message via Twilio', [
                'channel' => $this->useWhatsapp ? 'whatsapp' : 'sms',
                'to' => $to,
                'from' => $from,
                'status' => $response->status(),
                'body' => $response->body(),
            ]);
        } catch (\Throwable $e) {
            Log::error('Twilio send exception', [
                'channel' => $this->useWhatsapp ? 'whatsapp' : 'sms',
                'to' => $to,
                'from' => $from,
                'error' => $e->getMessage(),
            ]);
        }

        return false;
    }

    private function ensureWhatsappPrefix(string $value): string
    {
        return str_starts_with($value, 'whatsapp:') ? $value : "whatsapp:{$value}";
    }

    /**
     * Normalize user-provided phone to E.164 (+CCXXXXXXXXX).
     * Existing codebase assumes Egypt by default when starts with 0.
     */
    private function normalizeToE164(string $phone): string
    {
        $phone = preg_replace('/[\s\-\(\)]/', '', $phone);
        if ($phone === null) {
            $phone = '';
        }

        if (str_starts_with($phone, '00')) {
            $phone = '+'.substr($phone, 2);
        }

        if (str_starts_with($phone, '+')) {
            return $phone;
        }

        if (str_starts_with($phone, '0')) {
            return '+20'.substr($phone, 1);
        }

        if (preg_match('/^\d+$/', $phone)) {
            return '+'.$phone;
        }

        return $phone;
    }

    /**
     * Normalize configured "from" value.
     * - Allow already-prefixed whatsapp:+...
     * - Allow +E164
     */
    private function normalizeFrom(string $from): string
    {
        $from = trim($from);

        if (str_starts_with($from, 'whatsapp:')) {
            $raw = substr($from, strlen('whatsapp:'));
            return 'whatsapp:'.$this->normalizeToE164($raw);
        }

        return $this->normalizeToE164($from);
    }
}

