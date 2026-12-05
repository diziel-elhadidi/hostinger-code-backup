<?php

use App\Http\Middleware\HandleAppearance;
use App\Http\Middleware\HandleInertiaRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        channels: __DIR__.'/../routes/channels.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->encryptCookies(except: ['appearance', 'sidebar_state']);

        $middleware->web(append: [
            \App\Http\Middleware\SecurityHeaders::class,
            HandleAppearance::class,
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);

        $middleware->api(prepend: [
            \App\Http\Middleware\ReduceRequestSize::class,
            \App\Http\Middleware\ReduceHeadersSize::class,
            \App\Http\Middleware\CleanLargeCookies::class,
            \App\Http\Middleware\TrackRequestId::class,
            \App\Http\Middleware\LogTripApiFlow::class,
            \App\Http\Middleware\SecurityHeaders::class,
            \App\Http\Middleware\SetLocale::class,
            \App\Http\Middleware\LogRequestPerformance::class,
            \App\Http\Middleware\SecurityEventLogger::class,
            \Illuminate\Session\Middleware\StartSession::class,
            \Illuminate\Session\Middleware\AuthenticateSession::class,
        ]);
        
        // Add CORS middleware at the end to ensure it runs last and overrides any other CORS headers
        $middleware->api(append: [
            \App\Http\Middleware\HandleCors::class,
        ]);

        $middleware->alias([
            'userType' => \App\Http\Middleware\Authorization\EnsureUserType::class,
            'superAdmin' => \App\Http\Middleware\Authorization\EnsureUserIsSuperAdmin::class,
            'adminAccess' => \App\Http\Middleware\Authorization\EnsureUserHasAdminAccess::class,
            'userIdVerified' => \App\Http\Middleware\Authorization\EnsureRegularUserIdVerified::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Handle unauthenticated requests for API routes (must be before other handlers)
        $exceptions->render(function (\Illuminate\Auth\AuthenticationException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*')) {
                $response = \App\Helpers\ApiResponse::unauthorized('messages.unauthenticated');

                // Add request_id if available
                if ($request->attributes->has('request_id')) {
                    $data = $response->getData(true);
                    $data['request_id'] = $request->attributes->get('request_id');
                    $response->setData($data);
                }

                return $response;
            }
        });

        // Handle 404 errors for API routes (must be before HttpException handler)
        $exceptions->render(function (\Symfony\Component\HttpKernel\Exception\NotFoundHttpException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*')) {
                $response = \App\Helpers\ApiResponse::notFound('messages.route_not_found');

                // Add request_id if available
                if ($request->attributes->has('request_id')) {
                    $data = $response->getData(true);
                    $data['request_id'] = $request->attributes->get('request_id');
                    $response->setData($data);
                }

                return $response;
            }
        });

        // Handle other HTTP exceptions for API routes (excludes NotFoundHttpException)
        $exceptions->render(function (\Symfony\Component\HttpKernel\Exception\HttpException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*') && ! ($e instanceof \Symfony\Component\HttpKernel\Exception\NotFoundHttpException)) {
                $statusCode = $e->getStatusCode();
                // Exception messages are already strings (may be translated or not)
                // Pass directly - ApiResponse will handle translation if it's a key
                $message = $e->getMessage() ?: 'messages.error';

                $response = \App\Helpers\ApiResponse::error($message, null, $statusCode);

                // Add request_id if available
                if ($request->attributes->has('request_id')) {
                    $data = $response->getData(true);
                    $data['request_id'] = $request->attributes->get('request_id');
                    $response->setData($data);
                }

                return $response;
            }
        });

        // Handle validation exceptions for API routes
        $exceptions->render(function (\Illuminate\Validation\ValidationException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*')) {
                $response = \App\Helpers\ApiResponse::validationError($e->errors(), 'messages.validation_failed');

                // Add request_id if available
                if ($request->attributes->has('request_id')) {
                    $data = $response->getData(true);
                    $data['request_id'] = $request->attributes->get('request_id');
                    $response->setData($data);
                }

                return $response;
            }
        });

        // Handle database query exceptions for API routes
        $exceptions->render(function (\Illuminate\Database\QueryException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*')) {
                $messageKey = 'messages.database_error';
                $messageParams = [];

                // Check for specific database errors
                $errorCode = $e->getCode();
                $errorMessage = $e->getMessage();

                // Handle "Column not found" errors (SQLSTATE 42S22)
                if (str_contains($errorMessage, "Unknown column") || str_contains($errorMessage, "doesn't exist") || $e->getCode() === '42S22') {
                    // Extract column name from error message
                    if (preg_match("/Unknown column '([^']+)'/", $errorMessage, $matches) || preg_match("/column '([^']+)' doesn't exist/", $errorMessage, $matches)) {
                        $columnName = $matches[1] ?? null;
                        $messageKey = 'messages.column_not_found';
                        $messageParams = ['column' => $columnName];
                    } else {
                        $messageKey = 'messages.database_column_error';
                    }
                } // Handle "Data too long" errors
                elseif (str_contains($errorMessage, 'Data too long for column')) {
                    // Extract column name from error message
                    if (preg_match("/Data too long for column '([^']+)'/", $errorMessage, $matches)) {
                        $columnName = $matches[1] ?? null;
                        $attributeName = trans("validation.attributes.{$columnName}");
                        // If translation doesn't exist, fallback to column name
                        if ($attributeName === "validation.attributes.{$columnName}") {
                            $attributeName = $columnName;
                        }
                        $messageKey = 'messages.data_too_long_for_column';
                        $messageParams = ['column' => $attributeName];
                    } else {
                        $messageKey = 'messages.data_too_long';
                    }
                } elseif (str_contains($errorMessage, 'Duplicate entry')) {
                    $messageKey = 'messages.duplicate_entry';
                } elseif (str_contains($errorMessage, 'Integrity constraint violation')) {
                    $messageKey = 'messages.integrity_constraint_violation';
                }

                // For messages with parameters, translate here; otherwise pass key to ApiResponse
                $message = ! empty($messageParams)
                    ? trans($messageKey, $messageParams) // Already translated with params
                    : $messageKey; // Pass key to ApiResponse for translation

                $response = \App\Helpers\ApiResponse::error($message, null, 500);

                // Add request_id if available
                if ($request->attributes->has('request_id')) {
                    $data = $response->getData(true);
                    $data['request_id'] = $request->attributes->get('request_id');
                    $response->setData($data);
                }

                // Log the full error in production for debugging (but don't expose it to user)
                if (config('app.debug')) {
                    $data = $response->getData(true);
                    $data['debug'] = [
                        'error_code' => $errorCode,
                        'error_message' => $errorMessage,
                    ];
                    $response->setData($data);
                }

                return $response;
            }
        });
    })->create();
