<?php
// dentro.mx/<clínica> · perfil público (E6-A · M13). .htaccess manda aquí cada dirección.
// Solo entrega la página que arma la Edge Function `public-profile`: aquí no hay claves ni datos.
// El build (vite.site.config.ts) escribe la dirección de la función en lugar de la marca.
declare(strict_types=1);

$slug = strtolower((string) ($_GET['slug'] ?? ''));
$status = 404;
$body = '';
if (preg_match('/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/D', $slug) === 1) {
    $request = curl_init('__PROFILE_URL__?slug=' . rawurlencode($slug));
    curl_setopt_array($request, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 8]);
    $answer = curl_exec($request);
    $code = (int) curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    if (is_string($answer) && ($code === 200 || $code === 404)) {
        $status = $code;
        $body = $answer;
    } else {
        $status = 503;
    }
}
http_response_code($status);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache, no-store, must-revalidate');
if ($body === '') {
    $text = $status === 503 ? 'No pudimos abrir esta página. Inténtalo de nuevo en unos minutos.' : 'Esta página no está disponible.';
    $body = '<!doctype html><html lang="es-MX"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>dentro</title><body style="font:16px/24px system-ui,sans-serif;padding:48px 20px;color:#1C1726"><p>' . $text . '</p><p><a href="https://dentro.mx/">dentro.mx</a></p></body></html>';
}
echo $body;
