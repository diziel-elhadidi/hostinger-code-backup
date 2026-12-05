<?php

namespace App\Services\Sms;

use Illuminate\Support\Facades\Log;

class BroadnetSmppService implements SmsServiceInterface
{
    private string $host;
    private int $port;
    private string $systemId;
    private string $password;
    private ?string $systemType;
    private int $timeout;
    private ?string $masterId;
    private string $senderId;

    public function __construct()
    {
        $this->host = config('sms.broadnet.smpp.host');
        $this->port = config('sms.broadnet.smpp.port');
        $this->systemId = config('sms.broadnet.system_id');
        $this->password = config('sms.broadnet.password');
        $this->systemType = config('sms.broadnet.smpp.system_type') ?: null;
        $this->timeout = config('sms.broadnet.timeout', 60);
        $this->masterId = config('sms.broadnet.master_id');
        
        // Use master_id as sender if available, otherwise use system_id
        $this->senderId = $this->masterId ?: $this->systemId;
    }

    public function sendSms(string $phone, string $message): bool
    {
        $originalPhone = $phone;
        $phone = $this->normalizePhoneNumber($phone);
        
        Log::info('Normalizing phone number', [
            'original' => $originalPhone,
            'normalized' => $phone,
        ]);
        
        $transport = null;
        $smpp = null;

        try {
            require_once base_path('vendor/php-smpp/php-smpp/sockettransport.class.php');
            require_once base_path('vendor/php-smpp/php-smpp/smppclient.class.php');
            require_once base_path('vendor/php-smpp/php-smpp/gsmencoder.class.php');

            // Set system_type before creating SmppClient
            // According to account details, system_type should be null/empty
            \SmppClient::$system_type = $this->systemType ?? '';

            \SocketTransport::$forceIpv4 = true;
            \SocketTransport::$forceIpv6 = false;
            
            $debugMessages = [];
            $debugHandler = function($message) use (&$debugMessages) {
                $debugMessages[] = $message;
                Log::info('SMPP Debug', ['message' => $message]);
            };
            
            \SocketTransport::$defaultDebug = true;
            
            $transport = new \SocketTransport([$this->host], $this->port, false, $debugHandler);
            $transport->debug = true;
            
            // Set timeouts before opening connection (this sets default timeouts)
            // Timeout is in milliseconds, convert from seconds
            $timeoutMs = $this->timeout * 1000;
            $transport->setRecvTimeout($timeoutMs);
            $transport->setSendTimeout($timeoutMs);

            $smpp = new \SmppClient($transport);

            try {
                Log::info('Attempting to open SMPP connection', [
                    'host' => $this->host,
                    'port' => $this->port,
                    'system_type' => \SmppClient::$system_type,
                    'timeout_ms' => $timeoutMs,
                ]);
                $transport->open();
                
                // Ensure timeout is set after opening connection as well
                $transport->setRecvTimeout($timeoutMs);
                $transport->setSendTimeout($timeoutMs);
                
                Log::info('transport->open() completed', ['host' => $this->host, 'port' => $this->port]);
                
            } catch (\Exception $e) {
                Log::error('Failed to open SMPP connection - Exception', [
                    'host' => $this->host,
                    'port' => $this->port,
                    'error' => $e->getMessage(),
                    'error_type' => get_class($e),
                    'debug_messages' => $debugMessages,
                ]);
                return false;
            }

            try {
                Log::info('Attempting to bind SMPP transmitter', [
                    'system_id' => $this->systemId,
                    'system_type' => \SmppClient::$system_type,
                ]);
                $smpp->bindTransmitter($this->systemId, $this->password);
                Log::info('Successfully bound SMPP transmitter');
            } catch (\Exception $e) {
                Log::error('Failed to bind SMPP transmitter', [
                    'host' => $this->host,
                    'port' => $this->port,
                    'system_id' => $this->systemId,
                    'system_type' => \SmppClient::$system_type,
                    'error' => $e->getMessage(),
                    'error_type' => get_class($e),
                ]);
                if ($transport && $transport->isOpen()) {
                    try { $transport->close(); } catch (\Exception $e) {}
                }
                return false;
            }

            // Create from address - use sender_id (master_id or system_id) as sender
            $from = new \SmppAddress($this->senderId, \SMPP::TON_ALPHANUMERIC, \SMPP::NPI_UNKNOWN);
            
            // Create to address - ensure phone number is in correct format
            // For Egypt: should be 20XXXXXXXXXX (12 digits total)
            // TON_INTERNATIONAL (1) and NPI_E164 (1) for international format
            $to = new \SmppAddress($phone, \SMPP::TON_INTERNATIONAL, \SMPP::NPI_E164);
            
            Log::info('Sending SMS via SMPP', [
                'from' => $this->senderId,
                'from_type' => $this->masterId ? 'master_id' : 'system_id',
                'from_ton' => \SMPP::TON_ALPHANUMERIC,
                'from_npi' => \SMPP::NPI_UNKNOWN,
                'to' => $phone,
                'to_ton' => \SMPP::TON_INTERNATIONAL,
                'to_npi' => \SMPP::NPI_E164,
                'message_length' => strlen($message),
                'message_preview' => substr($message, 0, 50) . (strlen($message) > 50 ? '...' : ''),
                'full_message' => $message,
            ]);
            
            try {
                $result = $smpp->sendSMS($from, $to, $message);
                
                // sendSMS returns message_id from server if successful
                Log::info('SMPP sendSMS result', [
                    'message_id' => $result,
                    'result_type' => gettype($result),
                    'result_length' => strlen((string)$result),
                ]);
            } catch (\Exception $e) {
                Log::error('SMPP sendSMS exception', [
                    'error' => $e->getMessage(),
                    'error_type' => get_class($e),
                    'file' => $e->getFile(),
                    'line' => $e->getLine(),
                ]);
                throw $e;
            }

            if ($smpp) {
                try { $smpp->close(); } catch (\Exception $e) { Log::warning('Error closing SMPP client', ['error' => $e->getMessage()]); }
            }
            if ($transport && $transport->isOpen()) {
                try { $transport->close(); } catch (\Exception $e) { Log::warning('Error closing SMPP transport', ['error' => $e->getMessage()]); }
            }

            if ($result) {
                Log::info('SMS sent successfully via Broadnet SMPP', [
                    'phone' => $phone,
                    'message_length' => strlen($message),
                ]);
                return true;
            }

            Log::warning('SMS send failed via Broadnet SMPP', ['phone' => $phone]);
            return false;
        } catch (\Exception $e) {
            Log::error('SMS send exception via Broadnet SMPP', [
                'phone' => $phone,
                'host' => $this->host,
                'port' => $this->port,
                'error' => $e->getMessage(),
                'error_type' => get_class($e),
                'file' => $e->getFile(),
                'line' => $e->getLine(),
            ]);

            if ($smpp) { try { $smpp->close(); } catch (\Exception $e) {} }
            if ($transport && $transport->isOpen()) { try { $transport->close(); } catch (\Exception $e) {} }

            return false;
        }
    }

    private function normalizePhoneNumber(string $phone): string
    {
        $original = $phone;
        
        // Remove spaces, dashes, parentheses
        $phone = preg_replace('/[\s\-\(\)]/', '', $phone);
        
        // Remove leading + if present
        $phone = ltrim($phone, '+');
        
        // Handle Egyptian numbers starting with 0
        if (preg_match('/^0/', $phone)) {
            $phone = '20'.substr($phone, 1);
        }
        
        // Handle numbers starting with 00 (international format)
        if (preg_match('/^00/', $phone)) {
            $phone = substr($phone, 2);
        }
        
        // Ensure it starts with country code for Egypt
        if (!preg_match('/^20/', $phone) && strlen($phone) == 10) {
            $phone = '20'.$phone;
        }
        
        Log::info('Phone number normalization', [
            'original' => $original,
            'normalized' => $phone,
            'length' => strlen($phone),
        ]);
        
        return $phone;
    }
}
