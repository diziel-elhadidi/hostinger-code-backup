<?php

namespace App\Services\Notification;

use App\Models\User;
use Illuminate\Support\Facades\Log;
use Kreait\Firebase\Factory;
use Kreait\Firebase\Messaging\CloudMessage;
use Kreait\Firebase\Messaging\Notification as FirebaseNotification;

class FcmService
{
    private $messaging;

    public function __construct()
    {
        try {
            $credentials = config('firebase.projects.app.credentials');
            $projectId = env('FIREBASE_PROJECT_ID');

            $factory = new Factory;

            if ($credentials) {
                $factory = $factory->withServiceAccount($credentials);
            }

            if ($projectId) {
                $factory = $factory->withProjectId($projectId);
            }

            $this->messaging = $factory->createMessaging();
        } catch (\Exception $e) {
            Log::error('FCM Service initialization failed: '.$e->getMessage());
            $this->messaging = null;
        }
    }

    /**
     * Send FCM notification to a single user.
     *
     * @param  User  $user  The user to send notification to
     * @param  string  $title  Notification title
     * @param  string  $body  Notification body
     * @param  array  $data  Additional data payload
     * @return bool True if sent successfully, false otherwise
     */
    public function sendToUser(User $user, string $title, string $body, array $data = []): bool
    {
        if (! $user->fcm_token) {
            Log::warning("User {$user->id} has no FCM token");

            return false;
        }

        if (! $this->messaging) {
            Log::error('FCM messaging not initialized');

            return false;
        }

        try {
            $notification = FirebaseNotification::create($title, $body);

            $message = CloudMessage::withTarget('token', $user->fcm_token)
                ->withNotification($notification)
                ->withData($data);

            $this->messaging->send($message);

            Log::info("FCM notification sent to user {$user->id}");

            return true;
        } catch (\Exception $e) {
            Log::error("Failed to send FCM notification to user {$user->id}: ".$e->getMessage());

            // If token is invalid, clear it
            if (str_contains($e->getMessage(), 'invalid') || str_contains($e->getMessage(), 'not found')) {
                $user->update(['fcm_token' => null]);
            }

            return false;
        }
    }

    /**
     * Send FCM notification to multiple users.
     *
     * @param  array<User>  $users  Array of users to send notification to
     * @param  string  $title  Notification title
     * @param  string  $body  Notification body
     * @param  array  $data  Additional data payload
     * @return int Number of successful sends
     */
    public function sendToUsers(array $users, string $title, string $body, array $data = []): int
    {
        $successCount = 0;

        foreach ($users as $user) {
            if ($this->sendToUser($user, $title, $body, $data)) {
                $successCount++;
            }
        }

        return $successCount;
    }

    /**
     * Send FCM notification to a specific FCM token.
     *
     * @param  string  $token  FCM token
     * @param  string  $title  Notification title
     * @param  string  $body  Notification body
     * @param  array  $data  Additional data payload
     * @return bool True if sent successfully, false otherwise
     */
    public function sendToToken(string $token, string $title, string $body, array $data = []): bool
    {
        if (empty($token)) {
            return false;
        }

        if (! $this->messaging) {
            Log::error('FCM messaging not initialized');

            return false;
        }

        try {
            $notification = FirebaseNotification::create($title, $body);

            $message = CloudMessage::withTarget('token', $token)
                ->withNotification($notification)
                ->withData($data);

            $this->messaging->send($message);

            return true;
        } catch (\Exception $e) {
            Log::error('Failed to send FCM notification to token: '.$e->getMessage());

            return false;
        }
    }
}
