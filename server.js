/**
 * Localhost WhatsApp test server — for development only.
 *
 * Setup:
 *   1. npm install
 *   2. node server.js
 *   3. Scan the QR code in the terminal (WhatsApp → Linked Devices)
 *   4. Run the PHP test: php test-send.php
 *
 * If the client never becomes ready, open http://localhost:3000/status
 * or run: WHATSAPP_HEADFUL=1 node server.js (shows Chromium for debugging)
 *
 * If you see "detached Frame": WhatsApp Web crashed. Stop node, then run:
 *   pkill -f "user-data-dir=.*whatsappmsg/\\.wwebjs_auth"
 *   node server.js
 */

const express = require('express');
const qrcode = require('qrcode-terminal');
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');

const PORT = process.env.PORT || 3000;

const app = express();
app.use(express.json({ limit: '32mb' }));

let isReady = false;

/** Helps debug “not ready”: check GET /status */
const session = {
  stage: 'starting',
  detail: 'Starting Puppeteer / WhatsApp Web…',
};

const headful =
  process.env.WHATSAPP_HEADFUL === '1' || process.env.WHATSAPP_HEADFUL === 'true';

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: '.wwebjs_auth' }),
  puppeteer: {
    headless: headful ? false : true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
    ],
  },
});

client.on('qr', (qr) => {
  session.stage = 'need_qr_scan';
  session.detail =
    'Scan the QR in this terminal: WhatsApp → Settings → Linked devices → Link a device';
  console.log('QR Generated');
  qrcode.generate(qr, { small: true });
});

client.on('authenticated', () => {
  session.stage = 'authenticated';
  session.detail = 'Logged in; waiting for WhatsApp to become ready…';
});

client.on('loading_screen', (percent, message) => {
  session.stage = 'loading';
  session.detail = `${percent}% ${message || ''}`.trim();
});

client.on('ready', () => {
  isReady = true;
  session.stage = 'ready';
  session.detail = 'You can POST /send-message now.';
  console.log('WhatsApp Ready');

  const browser = client.pupBrowser;
  if (browser) {
    browser.off('disconnected', onPuppeteerDisconnected);
    browser.on('disconnected', onPuppeteerDisconnected);
  }
});

function onPuppeteerDisconnected() {
  isReady = false;
  session.stage = 'browser_disconnected';
  session.detail =
    'Headless Chrome closed. Stop node, clear orphan Chrome (see comment in server.js), then node server.js again.';
  console.log('Error', 'Puppeteer browser disconnected');
}

function isBrowserSessionUsable() {
  try {
    return Boolean(client.pupPage && !client.pupPage.isClosed());
  } catch {
    return false;
  }
}

function isDetachedFrameError(err) {
  const msg = err && err.message ? err.message : String(err);
  return /detached Frame|Target closed|Session closed|Execution context was destroyed|Navigating frame was detached/i.test(
    msg,
  );
}

client.on('auth_failure', (msg) => {
  isReady = false;
  session.stage = 'auth_failure';
  session.detail = String(msg);
  console.log('Error', msg);
});

client.on('disconnected', (reason) => {
  isReady = false;
  session.stage = 'disconnected';
  session.detail = String(reason);
  console.log('Error', 'Disconnected:', reason);
});

client.initialize().catch((err) => {
  isReady = false;
  session.stage = 'init_failed';
  session.detail = err.message || String(err);
  console.log('Error', err.message || err);
});

function toDigits(number) {
  return String(number ?? '')
    .replace(/\s/g, '')
    .replace(/\+/g, '');
}

app.get('/', (_req, res) => {
  res.type('text/plain').send('WhatsApp Server Running');
});

app.get('/status', (_req, res) => {
  res.json({
    ready: isReady,
    stage: session.stage,
    detail: session.detail,
  });
});

// Browsers open URLs with GET; sending requires POST + JSON.
app.get('/send-message', (_req, res) => {
  res.type('text/plain').status(405).send(
    'This URL only accepts POST (not a normal browser link).\n\n' +
      'Use: curl -X POST http://localhost:3000/send-message \\\n' +
      '  -H "Content-Type: application/json" \\\n' +
      '  -d \'{"number":"918149693719","message":"Hello"}\'\n\n' +
      'Optional attachment (base64): attachmentBase64, attachmentMimeType, attachmentFilename (for PDF/docs).\n\n' +
      'Or run: php test-send.php'
  );
});

function notReadyErrorMessage() {
  if (session.stage === 'browser_disconnected' || session.stage === 'browser_dead') {
    return session.detail;
  }
  if (session.stage === 'init_failed' || session.stage === 'auth_failure') {
    return session.detail || 'WhatsApp failed to start or authenticate.';
  }
  if (session.stage === 'need_qr_scan') {
    return 'Scan the QR code in the terminal where node server.js is running (WhatsApp → Linked devices → Link a device), then wait until you see "WhatsApp Ready".';
  }
  return `WhatsApp client not ready (${session.stage}). ${session.detail}`.trim();
}

app.post('/send-message', async (req, res) => {
  if (!isReady) {
    console.log('Error', 'WhatsApp client not ready');
    return res.status(503).json({
      ok: false,
      error: notReadyErrorMessage(),
      stage: session.stage,
      detail: session.detail,
    });
  }

  const {
    number,
    message,
    attachmentBase64,
    attachmentMimeType,
    attachmentFilename,
  } = req.body || {};

  const hasText =
    message !== undefined && message !== null && String(message).trim() !== '';
  const rawB64 =
    typeof attachmentBase64 === 'string' ? attachmentBase64.trim() : '';
  const dataUriMatch = /^data:([^;]+);base64,(.+)$/is.exec(rawB64);
  const b64Payload = dataUriMatch ? dataUriMatch[2].replace(/\s/g, '') : rawB64.replace(/\s/g, '');
  const mimeFromDataUri = dataUriMatch ? dataUriMatch[1] : null;
  const hasAttachment =
    b64Payload.length > 0 &&
    (mimeFromDataUri ||
      (attachmentMimeType &&
        String(attachmentMimeType).trim() !== ''));

  if (!number || (!hasText && !hasAttachment)) {
    console.log('Error', 'Missing number or message/attachment');
    return res.status(400).json({
      ok: false,
      error:
        'number is required, and you need either a non-empty message or attachmentBase64 + attachmentMimeType (or a data:...;base64,... URL in attachmentBase64)',
    });
  }

  if (rawB64 && b64Payload.length > 0 && !mimeFromDataUri) {
    if (!attachmentMimeType || String(attachmentMimeType).trim() === '') {
      console.log('Error', 'attachmentMimeType required with attachmentBase64');
      return res.status(400).json({
        ok: false,
        error: 'attachmentMimeType is required when using attachmentBase64 (unless attachmentBase64 is a full data: URL)',
      });
    }
  }

  const digits = toDigits(number);

  if (!isBrowserSessionUsable()) {
    isReady = false;
    session.stage = 'browser_dead';
    session.detail = 'WhatsApp Web page is closed. Restart node server.js.';
    console.log('Error', 'Browser session not usable (page closed)');
    return res.status(503).json({
      ok: false,
      error:
        'WhatsApp Web browser session is not usable. Restart: Ctrl+C node, then start node server.js again. If it repeats, run: pkill -f whatsappmsg/.wwebjs_auth',
      stage: session.stage,
      detail: session.detail,
    });
  }

  try {
    const wid = await client.getNumberId(digits);
    if (!wid) {
      console.log('Error', 'Number not on WhatsApp or could not resolve', digits);
      return res.status(400).json({
        ok: false,
        error:
          'That number is not registered on WhatsApp, or it could not be resolved. Use full international format with no leading 0 after the country code (example India: 91 + 10-digit mobile).',
        tried: `${digits}@c.us`,
      });
    }

    const chatId = wid._serialized;

    if (hasAttachment) {
      const mimetype = mimeFromDataUri || String(attachmentMimeType).trim();
      const filename =
        attachmentFilename != null && String(attachmentFilename).trim() !== ''
          ? String(attachmentFilename).trim()
          : null;
      const media = new MessageMedia(mimetype, b64Payload, filename);
      await client.sendMessage(chatId, media, {
        caption: hasText ? String(message) : undefined,
      });
      console.log('Message Sent (with media)', { to: chatId, mimetype });
      return res.json({
        ok: true,
        chatId,
        message: hasText ? String(message) : '',
        attachment: { mimetype, filename },
      });
    }

    await client.sendMessage(chatId, String(message));
    console.log('Message Sent', { to: chatId });
    return res.json({
      ok: true,
      chatId,
      message: String(message),
    });
  } catch (err) {
    console.log('Error', err.message || err);
    if (isDetachedFrameError(err)) {
      isReady = false;
      session.stage = 'browser_dead';
      session.detail =
        'WhatsApp Web lost its page (detached frame). Restart node; kill orphan Puppeteer Chrome if needed.';
      return res.status(503).json({
        ok: false,
        error:
          'WhatsApp Web crashed or disconnected (detached frame). Restart the server: stop node, then: pkill -f "whatsappmsg/.wwebjs_auth" ; node server.js',
        technical: err.message || String(err),
      });
    }
    return res.status(500).json({
      ok: false,
      error: err.message || String(err),
    });
  }
});

app.listen(PORT, () => {
  console.log(`HTTP server listening on http://localhost:${PORT}`);
});
