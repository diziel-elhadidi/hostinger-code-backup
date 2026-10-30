<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <script>
        (function () {
            try {
                var k = 'dashboard-theme';
                var raw = localStorage.getItem(k);
                var d = document.documentElement;
                if (!raw) {
                    d.classList.remove('dark');
                    d.setAttribute('data-theme', 'navy');
                    return;
                }
                var j = JSON.parse(raw);
                var s = j.state || j;
                var mode = s.mode === 'dark' ? 'dark' : 'light';
                var preset = s.preset || 'navy';
                if (mode === 'dark') d.classList.add('dark');
                else d.classList.remove('dark');
                d.setAttribute('data-theme', preset);
            } catch (e) {
                document.documentElement.classList.remove('dark');
                document.documentElement.setAttribute('data-theme', 'navy');
            }
        })();
    </script>
    <title>Vendora</title>
    @viteReactRefresh
    @vite(['resources/css/app.css', 'resources/js/app.tsx'])
</head>
<body>
    <div id="app"></div>
</body>
</html>
