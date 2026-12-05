<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Vendora</title>
    <link rel="icon" type="image/png" href="{{ asset('branding/logo.png') }}" />
    <link rel="shortcut icon" href="{{ asset('branding/logo.png') }}" />
    <link rel="apple-touch-icon" href="{{ asset('branding/logo.png') }}" />
    @viteReactRefresh
    @vite(['resources/css/app.css', 'resources/js/app.tsx'])
</head>
<body>
    <div id="app"></div>
</body>
</html>
