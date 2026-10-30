<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->statefulApi();
        $middleware->alias([
            'permission'          => \App\Http\Middleware\CheckPermission::class,
            'resolve.vendor'      => \App\Http\Middleware\ResolveVendor::class,
            'check.subscription'  => \App\Http\Middleware\CheckSubscription::class,
            'feature'             => \App\Http\Middleware\CheckVendorFeature::class,
            'ensure.device.not.blocked' => \App\Http\Middleware\EnsureDeviceNotBlocked::class,
            'ensure.vendor.active' => \App\Http\Middleware\EnsureVendorAccountActive::class,
            'dev.autologin'       => \App\Http\Middleware\DevAutoLogin::class,
            'ensure.admin'        => \App\Http\Middleware\EnsureAdmin::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Always return JSON 401 for unauthenticated API requests — never a redirect.
        $exceptions->render(function (\Illuminate\Auth\AuthenticationException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json(['message' => 'Unauthenticated.', 'code' => 'unauthenticated'], 401);
            }
        });
        $exceptions->render(function (\Illuminate\Database\Eloquent\ModelNotFoundException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json(['message' => 'Resource not found.', 'code' => 'not_found'], 404);
            }
        });
        $exceptions->render(function (\Symfony\Component\HttpKernel\Exception\NotFoundHttpException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json(['message' => 'Endpoint not found.', 'code' => 'not_found'], 404);
            }
        });
        $exceptions->render(function (\App\Exceptions\TransferStateException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json([
                    'message' => $e->getMessage(),
                    'code' => $e->errorCode(),
                ], $e->status());
            }
        });
        $exceptions->render(function (\App\Exceptions\StockCountStateException $e, \Illuminate\Http\Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json([
                    'message' => $e->getMessage(),
                    'code' => $e->errorCode(),
                ], $e->status());
            }
        });
    })->create();
