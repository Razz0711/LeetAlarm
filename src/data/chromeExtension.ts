export interface ExtensionFile {
  id: string;
  label: string;
  path: string;
  summary: string;
  content: string;
}

export function buildChromeExtensionFiles(opts: {
  serverUrl: string;
  pairKey: string;
  timeoutSec: number;
}): ExtensionFile[] {
  const cleanOrigin = opts.serverUrl.replace(/\/+$/, '');
  const timeoutMinutes = Math.max(1, Math.round(opts.timeoutSec / 60));

  const manifest = {
    manifest_version: 3,
    name: 'LeetAlarm Focus Tracker',
    version: '1.0.0',
    description:
      'Keeps your LeetAlarm muted on laptop and phone while you are actively typing on leetcode.com.',
    permissions: ['storage'],
    host_permissions: ['https://leetcode.com/*', `${cleanOrigin}/*`],
    background: {
      service_worker: 'background.js',
    },
    content_scripts: [
      {
        matches: ['https://leetcode.com/*'],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
    action: {
      default_title: 'LeetAlarm Focus Tracker',
      default_popup: 'popup.html',
    },
  };

  const configJson = {
    serverUrl: cleanOrigin,
    pairKey: opts.pairKey,
    timeoutSec: opts.timeoutSec,
    enabled: true,
  };

  const contentJs = `// LeetAlarm Focus Tracker — content.js
// Privacy-first: ONLY detects *that* you typed or clicked on leetcode.com
// plus the problem slug in the URL. Never reads your code, inputs, or clipboard.

(() => {
  const THROTTLE_MS = 15000;
  let lastSentMs = 0;

  function getProblemSlug() {
    const match = window.location.pathname.match(/^\\/problems\\/([a-z0-9-]+)/i);
    return match ? match[1].toLowerCase() : '';
  }

  function pingActivity(force) {
    const now = Date.now();
    if (!force && now - lastSentMs < THROTTLE_MS) return;
    lastSentMs = now;
    try {
      chrome.runtime.sendMessage(
        {
          type: 'LEETALARM_ACTIVITY',
          slug: getProblemSlug(),
        },
        () => {
          // Ignore transient service worker wake-up errors
          void chrome.runtime.lastError;
        }
      );
    } catch {
      // Extension reloaded — user can refresh the tab
    }
  }

  function onKeyDown(event) {
    if (event.isTrusted === false) return;
    const ignored = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab'];
    if (ignored.includes(event.key)) return;
    pingActivity(false);
  }

  window.addEventListener('keydown', onKeyDown, { capture: true, passive: true });
  window.addEventListener('input', () => pingActivity(false), { capture: true, passive: true });
  window.addEventListener('paste', () => pingActivity(false), { capture: true, passive: true });
  window.addEventListener('pointerdown', () => pingActivity(false), { capture: true, passive: true });

  // Send one initial heartbeat if landing directly on a problem page
  if (getProblemSlug()) {
    pingActivity(true);
  }
})();
`;

  const backgroundJs = `// LeetAlarm Focus Tracker — background.js (MV3 Service Worker)

const PAIR_KEY_RE = /^[a-f0-9]{24,64}$/;
const MIN_SEND_INTERVAL_MS = 10000;
let lastPostMs = 0;

function isAllowedServerUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:') return true;
    if (
      u.protocol === 'http:' &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function loadDefaultConfig() {
  try {
    const res = await fetch(chrome.runtime.getURL('config.json'));
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function ensureConfig() {
  const existing = await chrome.storage.local.get([
    'serverUrl',
    'pairKey',
    'timeoutSec',
    'enabled',
  ]);
  if (existing.serverUrl && existing.pairKey) {
    return existing;
  }
  const defaults = await loadDefaultConfig();
  if (!defaults) return existing;
  const merged = {
    serverUrl: existing.serverUrl || defaults.serverUrl || '',
    pairKey: existing.pairKey || defaults.pairKey || '',
    timeoutSec: existing.timeoutSec || defaults.timeoutSec || 300,
    enabled: typeof existing.enabled === 'boolean' ? existing.enabled : true,
  };
  await chrome.storage.local.set(merged);
  return merged;
}

chrome.runtime.onInstalled.addListener(() => {
  void ensureConfig().then((cfg) => {
    chrome.action.setBadgeText({ text: cfg.enabled ? 'ON' : 'OFF' });
    chrome.action.setBadgeBackgroundColor({
      color: cfg.enabled ? '#E54826' : '#6B7280',
    });
  });
});

async function postHeartbeat(slug, isTest) {
  const now = Date.now();
  if (!isTest && now - lastPostMs < MIN_SEND_INTERVAL_MS) {
    return { skipped: true };
  }

  const cfg = await ensureConfig();
  if (!isTest && !cfg.enabled) {
    return { ok: false, error: 'Tracking paused in extension popup.' };
  }

  const serverUrl = String(cfg.serverUrl || '').trim().replace(/\\/+$/, '');
  const pairKey = String(cfg.pairKey || '').trim().toLowerCase();
  const timeoutSec = Math.max(60, Math.min(1800, Number(cfg.timeoutSec) || 300));

  if (!isAllowedServerUrl(serverUrl)) {
    return { ok: false, error: 'Server URL must use https:// (or http://localhost).' };
  }
  if (!PAIR_KEY_RE.test(pairKey)) {
    return { ok: false, error: 'Invalid pairing key.' };
  }

  lastPostMs = now;
  try {
    const res = await fetch(serverUrl + '/api/focus/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pairKey,
        timeoutSec,
        slug: slug || undefined,
        source: 'chrome-extension',
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error('HTTP ' + res.status + (text ? ': ' + text.slice(0, 80) : ''));
    }

    const data = await res.json();
    await chrome.storage.local.set({
      lastHeartbeatAt: Date.now(),
      lastSlug: slug || '',
      lastError: '',
      lastSecondsRemaining: data.secondsRemaining || timeoutSec,
    });
    chrome.action.setBadgeText({ text: 'LIVE' });
    chrome.action.setBadgeBackgroundColor({ color: '#16A34A' });
    return { ok: true, data };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    await chrome.storage.local.set({ lastError: msg });
    chrome.action.setBadgeText({ text: 'ERR' });
    chrome.action.setBadgeBackgroundColor({ color: '#D97706' });
    return { ok: false, error: msg };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'LEETALARM_ACTIVITY') {
    const senderUrl = sender.tab && sender.tab.url ? sender.tab.url : '';
    if (!senderUrl.startsWith('https://leetcode.com/')) {
      return false;
    }
    const slug = typeof message.slug === 'string' ? message.slug.slice(0, 128) : '';
    void postHeartbeat(slug, false).then(sendResponse);
    return true;
  }

  if (message.type === 'LEETALARM_TEST_PING') {
    void postHeartbeat('two-sum', true).then(sendResponse);
    return true;
  }

  if (message.type === 'LEETALARM_UPDATE_BADGE') {
    const enabled = Boolean(message.enabled);
    chrome.action.setBadgeText({ text: enabled ? 'ON' : 'OFF' });
    chrome.action.setBadgeBackgroundColor({ color: enabled ? '#E54826' : '#6B7280' });
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
`;

  const popupHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>LeetAlarm Focus</title>
    <link rel="stylesheet" href="popup.css" />
  </head>
  <body>
    <header>
      <span class="brand">LeetAlarm Focus</span>
      <label class="switch">
        <input id="enabledToggle" type="checkbox" />
        <span class="label" id="enabledLabel">On</span>
      </label>
    </header>

    <main>
      <div class="field">
        <label for="serverUrl">App server URL</label>
        <input id="serverUrl" type="url" placeholder="https://your-app.run.app" />
      </div>

      <div class="field">
        <label for="pairKey">Pairing key</label>
        <input id="pairKey" type="text" autocomplete="off" spellcheck="false" />
      </div>

      <div class="field">
        <label for="timeoutSec">Re-ring if idle for</label>
        <select id="timeoutSec">
          <option value="120">2 minutes</option>
          <option value="300">5 minutes</option>
          <option value="600">10 minutes</option>
        </select>
      </div>

      <div class="actions">
        <button id="saveBtn" type="button" class="primary">Save</button>
        <button id="testBtn" type="button" class="secondary">Test ping</button>
      </div>

      <p id="statusLine" class="status">Ready to track typing on leetcode.com.</p>
    </main>

    <script src="popup.js"></script>
  </body>
</html>
`;

  const popupCss = `* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}
body {
  width: 300px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: #14161a;
  color: #f4f5f7;
  padding: 16px;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}
.brand {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.8);
  cursor: pointer;
}
main {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
label {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.65);
}
input[type='url'],
input[type='text'],
select {
  width: 100%;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: #0c0e11;
  color: #ffffff;
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
input:focus,
select:focus {
  outline: none;
  border-color: #e54826;
}
.actions {
  display: flex;
  gap: 8px;
  margin-top: 2px;
}
button {
  flex: 1;
  padding: 8px 10px;
  border-radius: 6px;
  border: none;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.primary {
  background: #e54826;
  color: #ffffff;
}
.primary:hover {
  background: #d13f1f;
}
.secondary {
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
}
.secondary:hover {
  background: rgba(255, 255, 255, 0.16);
}
.status {
  font-size: 11px;
  line-height: 1.4;
  color: rgba(255, 255, 255, 0.6);
  min-height: 30px;
}
.status.ok {
  color: #4ade80;
}
.status.err {
  color: #fbbf24;
}
`;

  const popupJs = `const enabledToggle = document.getElementById('enabledToggle');
const enabledLabel = document.getElementById('enabledLabel');
const serverUrlInput = document.getElementById('serverUrl');
const pairKeyInput = document.getElementById('pairKey');
const timeoutSelect = document.getElementById('timeoutSec');
const saveBtn = document.getElementById('saveBtn');
const testBtn = document.getElementById('testBtn');
const statusLine = document.getElementById('statusLine');

function setStatus(text, kind) {
  statusLine.textContent = text;
  statusLine.className = 'status' + (kind ? ' ' + kind : '');
}

function formatAgo(ms) {
  const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (sec < 60) return sec + 's ago';
  return Math.floor(sec / 60) + 'm ago';
}

async function init() {
  const data = await chrome.storage.local.get([
    'serverUrl',
    'pairKey',
    'timeoutSec',
    'enabled',
    'lastHeartbeatAt',
    'lastSlug',
    'lastError',
  ]);
  const enabled = typeof data.enabled === 'boolean' ? data.enabled : true;
  enabledToggle.checked = enabled;
  enabledLabel.textContent = enabled ? 'On' : 'Paused';
  serverUrlInput.value = data.serverUrl || '';
  pairKeyInput.value = data.pairKey || '';
  timeoutSelect.value = String(data.timeoutSec || 300);

  if (data.lastError) {
    setStatus('Last error: ' + data.lastError, 'err');
  } else if (data.lastHeartbeatAt) {
    const slugPart = data.lastSlug ? ' on ' + data.lastSlug : '';
    setStatus('Last typing ping ' + formatAgo(data.lastHeartbeatAt) + slugPart + '.', 'ok');
  }
}

enabledToggle.addEventListener('change', async () => {
  const enabled = enabledToggle.checked;
  enabledLabel.textContent = enabled ? 'On' : 'Paused';
  await chrome.storage.local.set({ enabled });
  chrome.runtime.sendMessage({ type: 'LEETALARM_UPDATE_BADGE', enabled });
  setStatus(enabled ? 'Tracking enabled.' : 'Tracking paused.', '');
});

saveBtn.addEventListener('click', async () => {
  const serverUrl = serverUrlInput.value.trim().replace(/\\/+$/, '');
  const pairKey = pairKeyInput.value.trim().toLowerCase();
  const timeoutSec = Number(timeoutSelect.value) || 300;
  await chrome.storage.local.set({
    serverUrl,
    pairKey,
    timeoutSec,
    enabled: enabledToggle.checked,
    lastError: '',
  });
  setStatus('Settings saved.', 'ok');
});

testBtn.addEventListener('click', async () => {
  setStatus('Sending test ping…', '');
  await chrome.storage.local.set({
    serverUrl: serverUrlInput.value.trim().replace(/\\/+$/, ''),
    pairKey: pairKeyInput.value.trim().toLowerCase(),
    timeoutSec: Number(timeoutSelect.value) || 300,
  });
  chrome.runtime.sendMessage({ type: 'LEETALARM_TEST_PING' }, (res) => {
    if (res && res.ok) {
      setStatus('Test ping succeeded! Your alarm will mute while typing.', 'ok');
    } else {
      setStatus((res && res.error) || 'Test ping failed.', 'err');
    }
  });
});

void init();
`;

  const readme = `# LeetAlarm Focus Tracker (Chrome Extension)

Automatically keeps your LeetAlarm muted on **both your laptop and paired phone** while you are actively typing on \`leetcode.com\`. If you stop typing for **${timeoutMinutes} minute${timeoutMinutes === 1 ? '' : 's'}**, the alarm automatically resumes ringing until you submit an **Accepted** solution.

## Install in 4 steps (Chrome, Edge, or Brave)

1. Unzip this folder somewhere permanent (for example, \`~/LeetAlarm-Focus-Extension\`).
2. Open \`chrome://extensions\` in your browser.
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the unzipped folder.

Your server URL (\`${cleanOrigin}\`), pairing key, and idle timeout (${timeoutMinutes}m) are already pre-filled in \`config.json\`.

## Pair your phone too

In the LeetAlarm web app, open the **Extension** tab and click **Copy phone pairing link**. Open that link on your phone once so typing on your laptop silences your phone alarm at the same time.

## Privacy

- Runs **only** on \`https://leetcode.com/*\`.
- Only records **that** a key press or click occurred plus the problem slug in the URL.
- **Never** reads your code, form values, cookies, or clipboard contents.
- Uses \`chrome.storage.local\` only on your device and sends heartbeats solely to your configured LeetAlarm server URL over HTTPS.
`;

  return [
    {
      id: 'manifest',
      label: 'manifest.json',
      path: 'manifest.json',
      summary: 'Manifest V3 permissions scoped strictly to leetcode.com and your app origin.',
      content: JSON.stringify(manifest, null, 2),
    },
    {
      id: 'config',
      label: 'config.json',
      path: 'config.json',
      summary: 'Pre-filled pairing key, server URL, and idle timeout defaults.',
      content: JSON.stringify(configJson, null, 2),
    },
    {
      id: 'content',
      label: 'content.js',
      path: 'content.js',
      summary: 'Throttled keydown/input/paste/pointer listener on leetcode.com.',
      content: contentJs,
    },
    {
      id: 'background',
      label: 'background.js',
      path: 'background.js',
      summary: 'MV3 service worker posting HTTPS typing heartbeats with badge feedback.',
      content: backgroundJs,
    },
    {
      id: 'popup-html',
      label: 'popup.html',
      path: 'popup.html',
      summary: 'Minimal extension popup markup.',
      content: popupHtml,
    },
    {
      id: 'popup-css',
      label: 'popup.css',
      path: 'popup.css',
      summary: 'Matte dark styling matching the LeetAlarm bedside instrument.',
      content: popupCss,
    },
    {
      id: 'popup-js',
      label: 'popup.js',
      path: 'popup.js',
      summary: 'Popup controls using safe textContent bindings only.',
      content: popupJs,
    },
    {
      id: 'readme',
      label: 'README.md',
      path: 'README.md',
      summary: '4-step Load Unpacked instructions and privacy notes.',
      content: readme,
    },
  ];
}
