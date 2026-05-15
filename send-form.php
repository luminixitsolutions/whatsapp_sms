<?php
/**
 * Form: customer number, message (caption), image → POST to local WhatsApp server.
 * Requires: node server.js running on port 3000.
 */

declare(strict_types=1);

$apiUrl = 'http://localhost:3000/send-message';

$resultJson = null;
$resultDecoded = null;
$error = null;

$numberValue = '';
$messageValue = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $numberValue = isset($_POST['number']) ? trim((string) $_POST['number']) : '';
    $messageValue = isset($_POST['message']) ? (string) $_POST['message'] : '';

    $digits = preg_replace('/\D/', '', $numberValue) ?? '';

    if ($digits === '') {
        $error = 'Please enter a customer WhatsApp number (with country code, e.g. 918149693719).';
    } elseif (!isset($_FILES['image']) || !is_array($_FILES['image'])) {
        $error = 'Please choose an image to send.';
    } elseif ((int) ($_FILES['image']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        $err = (int) $_FILES['image']['error'];
        $error = $err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE
            ? 'The image is too large for the server upload limit (check php.ini upload_max_filesize).'
            : 'Image upload failed (error code ' . $err . ').';
    } else {
        $tmp = (string) $_FILES['image']['tmp_name'];
        $origName = isset($_FILES['image']['name']) ? (string) $_FILES['image']['name'] : 'image.jpg';

        if (!is_uploaded_file($tmp)) {
            $error = 'Invalid upload.';
        } else {
            $finfo = new finfo(FILEINFO_MIME_TYPE);
            $mime = $finfo->file($tmp);
            $allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
            if ($mime === false || !in_array($mime, $allowed, true)) {
                $error = 'Only JPEG, PNG, GIF, and WebP images are allowed.';
            } else {
                $raw = file_get_contents($tmp);
                if ($raw === false) {
                    $error = 'Could not read the uploaded file.';
                } else {
                    $payload = [
                        'number' => $digits,
                        'message' => $messageValue,
                        'attachmentBase64' => base64_encode($raw),
                        'attachmentMimeType' => $mime,
                        'attachmentFilename' => $origName !== '' ? $origName : 'image.jpg',
                    ];

                    $options = [
                        'http' => [
                            'header' => "Content-type: application/json\r\n",
                            'method' => 'POST',
                            'content' => json_encode($payload),
                            'ignore_errors' => true,
                            'timeout' => 120,
                        ],
                    ];
                    $context = stream_context_create($options);
                    $resultJson = @file_get_contents($apiUrl, false, $context);

                    if ($resultJson === false) {
                        $error = 'Could not reach the WhatsApp server at ' . htmlspecialchars($apiUrl, ENT_QUOTES, 'UTF-8') . '. Is node server.js running?';
                    } else {
                        $resultDecoded = json_decode($resultJson, true);
                        if (!is_array($resultDecoded) || empty($resultDecoded['ok'])) {
                            $msg = is_array($resultDecoded) && isset($resultDecoded['error'])
                                ? (string) $resultDecoded['error']
                                : $resultJson;
                            $error = $msg;
                        }
                    }
                }
            }
        }
    }
}

$success = $_SERVER['REQUEST_METHOD'] === 'POST' && $error === null && is_array($resultDecoded) && !empty($resultDecoded['ok']);
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Send WhatsApp (image + caption)</title>
    <style>
        :root {
            --bg: #0f1419;
            --card: #1a2332;
            --border: #2d3a4d;
            --text: #e7ecf3;
            --muted: #8b9cb3;
            --accent: #25d366;
            --danger: #f87171;
        }
        * { box-sizing: border-box; }
        body {
            margin: 0;
            min-height: 100vh;
            font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
            background: var(--bg);
            color: var(--text);
            line-height: 1.5;
            padding: 1.5rem;
        }
        .wrap { max-width: 32rem; margin: 0 auto; }
        h1 { font-size: 1.25rem; font-weight: 600; margin: 0 0 0.25rem; }
        .sub { color: var(--muted); font-size: 0.875rem; margin-bottom: 1.5rem; }
        form {
            background: var(--card);
            border: 1px solid var(--border);
            border-radius: 12px;
            padding: 1.25rem;
        }
        label { display: block; font-size: 0.8rem; font-weight: 500; color: var(--muted); margin-bottom: 0.35rem; }
        .field { margin-bottom: 1rem; }
        input[type="text"],
        input[type="file"],
        textarea {
            width: 100%;
            padding: 0.6rem 0.75rem;
            border-radius: 8px;
            border: 1px solid var(--border);
            background: #121a26;
            color: var(--text);
            font: inherit;
        }
        textarea { min-height: 7rem; resize: vertical; }
        input[type="file"] { padding: 0.5rem; }
        button {
            width: 100%;
            margin-top: 0.25rem;
            padding: 0.75rem 1rem;
            border: none;
            border-radius: 8px;
            background: var(--accent);
            color: #062d14;
            font-weight: 600;
            font-size: 1rem;
            cursor: pointer;
        }
        button:hover { filter: brightness(1.05); }
        .banner {
            margin-bottom: 1rem;
            padding: 0.75rem 1rem;
            border-radius: 8px;
            font-size: 0.9rem;
        }
        .banner.ok { background: rgba(37, 211, 102, 0.15); border: 1px solid rgba(37, 211, 102, 0.35); }
        .banner.err { background: rgba(248, 113, 113, 0.12); border: 1px solid rgba(248, 113, 113, 0.35); color: #fecaca; }
        .hint { font-size: 0.8rem; color: var(--muted); margin-top: 1rem; }
        code { font-size: 0.85em; background: #121a26; padding: 0.1em 0.35em; border-radius: 4px; }
    </style>
</head>
<body>
    <div class="wrap">
        <h1>WhatsApp send</h1>
        <p class="sub">Number with country code (no + needed), optional caption, one image. Local server: <code><?= htmlspecialchars($apiUrl, ENT_QUOTES, 'UTF-8') ?></code></p>

        <?php if ($success): ?>
            <div class="banner ok">Message sent successfully.</div>
        <?php elseif ($error !== null): ?>
            <div class="banner err"><?= htmlspecialchars($error, ENT_QUOTES, 'UTF-8') ?></div>
        <?php endif; ?>

        <form method="post" enctype="multipart/form-data" action="">
            <div class="field">
                <label for="number">Customer WhatsApp number</label>
                <input type="text" id="number" name="number" required
                    placeholder="e.g. 918149693719"
                    value="<?= htmlspecialchars($numberValue, ENT_QUOTES, 'UTF-8') ?>">
            </div>
            <div class="field">
                <label for="message">Message (caption)</label>
                <textarea id="message" name="message" placeholder="Text shown with the image"><?= htmlspecialchars($messageValue, ENT_QUOTES, 'UTF-8') ?></textarea>
            </div>
            <div class="field">
                <label for="image">Image</label>
                <input type="file" id="image" name="image" accept="image/jpeg,image/png,image/gif,image/webp" required>
            </div>
            <button type="submit">Send on WhatsApp</button>
        </form>

        <p class="hint">Ensure <code>node server.js</code> is running and WhatsApp is linked. If this page cannot reach port 3000, open it via the same machine where the Node server runs (e.g. <code>http://localhost/whatsappmsg/send-form.php</code>).</p>
    </div>
</body>
</html>
