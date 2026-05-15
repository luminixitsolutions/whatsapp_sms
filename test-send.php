<?php

/**
 * Text-only: send "message".
 *
 * With image or PDF: add base64 file bytes + MIME type. "message" becomes the
 * WhatsApp caption (optional if you only want the file).
 *
 * - PDF:  attachmentMimeType = application/pdf, set attachmentFilename e.g. invoice.pdf
 * - JPEG: attachmentMimeType = image/jpeg
 * - PNG:  attachmentMimeType = image/png
 */
$data = [
    "number" => "918149693719",
    "message" => "Dear Customer,

₹78.00 cashback has been added from your purchase at Mahachai.

It will be available for redemption after 24 hours.",
    "attachmentBase64" => base64_encode(file_get_contents(__DIR__ . '/blog-6.jpg')),
    "attachmentMimeType" => "image/jpeg",
    "attachmentFilename" => "blog-6.jpg",
];

$options = [
    'http' => [
        'header' => "Content-type: application/json\r\n",
        'method' => 'POST',
        'content' => json_encode($data),
        'ignore_errors' => true,
    ]
];

$context = stream_context_create($options);

$result = file_get_contents(
    'http://localhost:3000/send-message',
    false,
    $context
);

echo $result;
