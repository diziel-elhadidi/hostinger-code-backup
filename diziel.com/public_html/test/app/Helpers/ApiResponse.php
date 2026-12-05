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
     */
    public static function validationError(mixed $errors, ?string $message = null): JsonResponse
    {
        return self::error($message ?: trans('messages.validation_failed'), $errors, Response::HTTP_UNPROCESSABLE_ENTITY);
    }
}
