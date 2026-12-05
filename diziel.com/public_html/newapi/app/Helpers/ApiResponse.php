<?php

namespace App\Helpers;

use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class ApiResponse
{
    /**
     * Return a successful JSON response.
     *
     * @param  mixed  $data  Response data
     * @param  string|null  $message  Translation key (e.g., 'messages.success') or already-translated string
     * @param  int  $statusCode  HTTP status code
     */
    public static function success(mixed $data = null, ?string $message = null, int $statusCode = Response::HTTP_OK): JsonResponse
    {
        $response = [
            'success' => true,
            'message' => $message ? self::translateMessage($message) : trans('messages.success'),
            'data' => $data,
        ];

        return response()->json($response, $statusCode);
    }

    /**
     * Return an error JSON response.
     *
     * @param  string|null  $message  Translation key (e.g., 'messages.error') or already-translated string
     * @param  mixed  $errors  Validation errors or additional error data
     * @param  int  $statusCode  HTTP status code
     */
    public static function error(?string $message = null, mixed $errors = null, int $statusCode = Response::HTTP_BAD_REQUEST): JsonResponse
    {
        $response = [
            'success' => false,
            'message' => $message ? self::translateMessage($message) : trans('messages.error'),
        ];

        if ($errors !== null) {
            $response['errors'] = $errors;
        }

        return response()->json($response, $statusCode);
    }

    /**
     * Translate a message if it's a translation key, otherwise return as-is.
     *
     * This allows passing either translation keys (e.g., 'messages.error') or
     * already-translated strings (e.g., from exception messages with parameters).
     *
     * @param  string  $message  Translation key or already-translated string
     * @return string Translated message or original string
     */
    private static function translateMessage(string $message): string
    {
        // If message looks like a translation key (contains dot and starts with known prefixes)
        if (str_contains($message, '.') && (str_starts_with($message, 'messages.') || str_starts_with($message, 'validation.'))) {
            return trans($message);
        }

        // Otherwise, assume it's already translated (e.g., from exception with parameters)
        return $message;
    }

    /**
     * Return a created JSON response.
     */
    public static function created(mixed $data = null, ?string $message = null): JsonResponse
    {
        return self::success($data, $message ?: trans('messages.created_successfully'), Response::HTTP_CREATED);
    }

    /**
     * Return a no content JSON response.
     */
    public static function noContent(): JsonResponse
    {
        return response()->json(null, Response::HTTP_NO_CONTENT);
    }

    /**
     * Return a not found JSON response.
     */
    public static function notFound(?string $message = null): JsonResponse
    {
        return self::error($message ?: trans('messages.not_found'), null, Response::HTTP_NOT_FOUND);
    }

    /**
     * Return an unauthorized JSON response.
     */
    public static function unauthorized(?string $message = null): JsonResponse
    {
        return self::error($message ?: trans('messages.unauthorized'), null, Response::HTTP_UNAUTHORIZED);
    }

    /**
     * Return a forbidden JSON response.
     */
    public static function forbidden(?string $message = null): JsonResponse
    {
        return self::error($message ?: trans('messages.forbidden'), null, Response::HTTP_FORBIDDEN);
    }

    /**
     * Return a validation error JSON response.
     *
     * Puts a readable summary in `message` (all field messages joined with spaces)
     * so clients can show one clear line without reading `errors` only.
     *
     * @param  array<string, mixed>  $errors  Laravel validator errors array
     * @param  string|null  $fallbackMessageKey  Used when $errors is empty (e.g. messages.validation_failed)
     */
    public static function validationError(mixed $errors, ?string $fallbackMessageKey = null): JsonResponse
    {
        $errorsArray = is_array($errors) ? $errors : [];
        $translatedErrors = self::translateValidationErrorsPayload($errorsArray);
        $flat = self::flattenValidationErrorMessages($translatedErrors);

        $message = $flat !== []
            ? implode(' ', $flat)
            : ($fallbackMessageKey
                ? self::translateMessage($fallbackMessageKey)
                : trans('messages.validation_failed'));

        return self::error($message, $translatedErrors, Response::HTTP_UNPROCESSABLE_ENTITY);
    }

    /**
     * Translate message keys (messages.* / validation.*) in a Laravel validator errors array.
     *
     * @param  array<string, mixed>  $errors
     * @return array<string, mixed>
     */
    private static function translateValidationErrorsPayload(array $errors): array
    {
        $out = [];

        foreach ($errors as $field => $messagesForField) {
            if (is_array($messagesForField)) {
                $out[$field] = array_map(
                    fn ($msg) => is_string($msg) ? self::translateMessage($msg) : $msg,
                    $messagesForField
                );
            } elseif (is_string($messagesForField)) {
                $out[$field] = self::translateMessage($messagesForField);
            } else {
                $out[$field] = $messagesForField;
            }
        }

        return $out;
    }

    /**
     * @param  array<string, mixed>  $errors
     * @return list<string>
     */
    private static function flattenValidationErrorMessages(array $errors): array
    {
        $messages = [];

        foreach ($errors as $messagesForField) {
            if (is_array($messagesForField)) {
                foreach ($messagesForField as $msg) {
                    if (is_string($msg) && $msg !== '') {
                        $messages[] = $msg;
                    }
                }
            } elseif (is_string($messagesForField) && $messagesForField !== '') {
                $messages[] = $messagesForField;
            }
        }

        return $messages;
    }
}
