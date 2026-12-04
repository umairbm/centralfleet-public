<?php
// Cloudways serves .html files with a one-year browser cache and does not apply the .htaccess
// rewrite. This file serves the demo page without caching, for "/" and for app paths such as
// /login that Cloudways hands to index.php. Static files (_expo, assets) are served directly.
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache, must-revalidate');
header('X-Robots-Tag: noindex, nofollow');
readfile(__DIR__ . '/index.html');
