import { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderArchive,
  Keyboard,
  Link2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { FocusConfig, FocusStatus } from '../types.ts';
import { buildChromeExtensionFiles } from '../data/chromeExtension.ts';
import {
  buildPairLink,
  clearFocusStatus,
  generatePairKey,
  sendFocusHeartbeat,
} from '../lib/focusSync.ts';
import { formatDuration, formatRelativeTime } from '../lib/slug.ts';

interface ExtensionViewProps {
  focusConfig: FocusConfig;
  focusStatus: FocusStatus | null;
  onChangeConfig: (next: FocusConfig) => void;
  onStatusUpdate: (next: FocusStatus | null) => void;
  onRefreshStatus: () => Promise<void>;
}

const TIMEOUT_OPTIONS = [
  { value: 120, label: '2 min' },
  { value: 300, label: '5 min' },
  { value: 600, label: '10 min' },
];

export function ExtensionView({
  focusConfig,
  focusStatus,
  onChangeConfig,
  onStatusUpdate,
  onRefreshStatus,
}: ExtensionViewProps) {
  const serverUrl = useMemo(() => window.location.origin, []);
  const files = useMemo(
    () =>
      buildChromeExtensionFiles({
        serverUrl,
        pairKey: focusConfig.pairKey,
        timeoutSec: focusConfig.timeoutSec,
      }),
    [serverUrl, focusConfig.pairKey, focusConfig.timeoutSec]
  );

  const [selectedId, setSelectedId] = useState(files[0].id);
  const [revealKey, setRevealKey] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [testingPing, setTestingPing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedFile = files.find((f) => f.id === selectedId) || files[0];
  const pairLink = useMemo(() => buildPairLink(focusConfig.pairKey), [focusConfig.pairKey]);

  const copyText = async (targetId: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(targetId);
      setNotice(`${label} copied.`);
      window.setTimeout(() => setCopiedTarget(null), 1800);
    } catch {
      setNotice(`Could not copy ${label.toLowerCase()}. Select and copy it manually.`);
    }
  };

  const handleDownloadZip = async () => {
    setZipping(true);
    setNotice(null);
    try {
      const zip = new JSZip();
      const root = zip.folder('LeetAlarm-Focus-Extension');
      if (!root) return;
      for (const file of files) {
        root.file(file.path, file.content);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'LeetAlarm-Focus-Extension.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice('Downloaded LeetAlarm-Focus-Extension.zip with your pairing key pre-filled.');
    } finally {
      setZipping(false);
    }
  };

  const handleDownloadFile = () => {
    const blob = new Blob([selectedFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = selectedFile.label;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleRotateKey = () => {
    const nextKey = generatePairKey();
    onChangeConfig({ ...focusConfig, pairKey: nextKey });
    onStatusUpdate(null);
    setNotice('Generated a new pairing key. Re-download the extension or update the key in its popup.');
  };

  const handleTestPing = async () => {
    setTestingPing(true);
    setNotice(null);
    try {
      const updated = await sendFocusHeartbeat(focusConfig.pairKey, focusConfig.timeoutSec, 'two-sum');
      if (updated) {
        onStatusUpdate(updated);
        setNotice(
          `Test heartbeat received — alarm auto-mute stays active for ${formatDuration(
            updated.secondsRemaining
          )}.`
        );
      } else {
        setNotice('Could not reach the focus heartbeat endpoint.');
      }
    } finally {
      setTestingPing(false);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await clearFocusStatus(focusConfig.pairKey);
      onStatusUpdate(null);
      setNotice('Active grace timer cleared.');
    } finally {
      setClearing(false);
    }
  };

  const maskedKey = `${focusConfig.pairKey.slice(0, 6)}••••••••••••••••${focusConfig.pairKey.slice(-4)}`;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-white/[0.08]">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white">
            Chrome Focus Extension
          </h1>
          <p className="mt-2 text-sm sm:text-base text-white/60 max-w-3xl">
            Automatically detects when you are typing on <span className="font-mono text-[13px] text-white/85">leetcode.com</span> on your laptop and keeps your alarm muted on both your laptop and paired phone. If you stay idle past the timeout, the alarm rings again until you submit <span className="font-medium text-white">Accepted</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleDownloadZip()}
          disabled={zipping}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-[#FF5232] hover:bg-[#FF6447] glow-accent disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FolderArchive className="w-4 h-4" />
          {zipping ? 'Building ZIP…' : 'Download extension (.zip)'}
        </button>
      </div>

      {notice && (
        <div className="glass-panel rounded-xl px-4 py-3 text-sm text-white/90">
          {notice}
        </div>
      )}

      {/* Top Two-Column Pairing & Live Status */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Live Connection & Grace Card */}
        <div
          className={`lg:col-span-5 hardware-chassis text-white rounded-2xl p-6 flex flex-col justify-between ring-1 ${
            focusStatus?.active ? 'ring-[#34D399]/35' : 'ring-white/[0.08]'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-3 text-xs text-white/50">
              <span>Live focus status</span>
              <button
                type="button"
                onClick={() => void onRefreshStatus()}
                className="inline-flex items-center gap-1 text-white/75 hover:text-white cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </button>
            </div>

            <div className="mt-5 flex items-start gap-3">
              <Keyboard
                className={`w-6 h-6 shrink-0 mt-0.5 ${
                  focusStatus?.active ? 'text-[#34D399]' : 'text-white/35'
                }`}
              />
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
                  {focusStatus?.active
                    ? 'Typing detected — muted'
                    : 'Waiting for typing activity'}
                </h2>
                <p className="mt-1 text-xs text-white/60 leading-relaxed">
                  {focusStatus?.active
                    ? `${
                        focusStatus.source === 'chrome-extension'
                          ? 'Chrome extension'
                          : 'Manual check-in'
                      } · ${formatDuration(focusStatus.secondsRemaining)} left before re-ring${
                        focusStatus.slug ? ` · ${focusStatus.slug}` : ''
                      }`
                    : focusStatus?.lastActivityAt
                    ? `Last ping ${formatRelativeTime(
                        Math.floor(focusStatus.lastActivityAt / 1000)
                      )}${focusStatus.slug ? ` on ${focusStatus.slug}` : ''}.`
                    : 'Install the extension or send a test ping to verify your connection.'}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-white/[0.08] flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleTestPing()}
              disabled={testingPing}
              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 bg-[#FF5232] hover:bg-[#FF6447] glow-accent disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingPing ? 'animate-spin' : ''}`} />
              {testingPing ? 'Sending…' : 'Send test ping'}
            </button>

            {focusStatus?.active && (
              <button
                type="button"
                onClick={() => void handleClear()}
                disabled={clearing}
                className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-medium rounded-xl transition-colors cursor-pointer"
              >
                Clear grace timer
              </button>
            )}
          </div>
        </div>

        {/* Pairing & Controls */}
        <div className="lg:col-span-7 glass-panel rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Pairing &amp; idle timeout
              </h2>
              <p className="text-xs text-white/55 mt-0.5">
                Both your extension and phone use this key to share the typing grace window.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-white/85 cursor-pointer shrink-0">
              <span>Auto-mute</span>
              <button
                type="button"
                role="switch"
                aria-checked={focusConfig.enabled}
                onClick={() =>
                  onChangeConfig({ ...focusConfig, enabled: !focusConfig.enabled })
                }
                className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${
                  focusConfig.enabled ? 'bg-[#FF5232]' : 'bg-white/15'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                    focusConfig.enabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </label>
          </div>

          {/* Pairing Key */}
          <div>
            <span className="block text-xs font-medium text-white/65 mb-1.5">
              Device pairing key
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 min-w-[200px] min-h-[40px] px-3 py-2 flex items-center bg-black/35 border border-white/[0.1] rounded-xl text-xs font-mono text-white/90 break-all">
                {revealKey ? focusConfig.pairKey : maskedKey}
              </code>
              <button
                type="button"
                onClick={() => setRevealKey((v) => !v)}
                aria-label={revealKey ? 'Hide pairing key' : 'Reveal pairing key'}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-white/[0.05] border border-white/[0.1] hover:bg-white/[0.1] text-white/80 cursor-pointer transition-colors"
              >
                {revealKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => void copyText('key', focusConfig.pairKey, 'Pairing key')}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] hover:bg-white/[0.1] text-xs font-medium text-white cursor-pointer whitespace-nowrap transition-colors"
              >
                {copiedTarget === 'key' ? (
                  <Check className="w-3.5 h-3.5 text-[#34D399]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                Copy key
              </button>
              <button
                type="button"
                onClick={handleRotateKey}
                title="Generate new pairing key"
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.1] hover:bg-white/[0.1] text-xs font-medium text-white/65 hover:text-white cursor-pointer whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Rotate
              </button>
            </div>
          </div>

          {/* Idle Timeout & Phone Link Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <span className="block text-xs font-medium text-white/65 mb-1.5">
                Re-ring if no typing for
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-black/35 border border-white/[0.08] rounded-xl">
                {TIMEOUT_OPTIONS.map((opt) => {
                  const active = focusConfig.timeoutSec === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        onChangeConfig({ ...focusConfig, timeoutSec: opt.value })
                      }
                      className={`min-h-[34px] text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#0B0E13]'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col justify-end">
              <button
                type="button"
                onClick={() => void copyText('link', pairLink, 'Phone pairing link')}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-white/90 text-[#0B0E13] text-xs font-semibold transition-colors cursor-pointer"
              >
                {copiedTarget === 'link' ? (
                  <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                ) : (
                  <Smartphone className="w-3.5 h-3.5" />
                )}
                {copiedTarget === 'link' ? 'Link copied' : 'Copy phone pairing link'}
                <Link2 className="w-3.5 h-3.5 opacity-60" />
              </button>
            </div>
          </div>

          <p className="flex items-start gap-2 text-xs text-white/55 pt-1">
            <ShieldCheck className="w-4 h-4 text-[#34D399] shrink-0 mt-0.5" />
            <span>
              The extension only notices <span className="font-medium text-white">that</span> you typed on LeetCode and which problem URL is open. It never reads your code, passwords, or clipboard.
            </span>
          </p>
        </div>
      </section>

      {/* 4-Step Setup */}
      <section className="glass-panel rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {[
          {
            step: '1',
            title: 'Download & unzip',
            detail: 'Grab the pre-configured ZIP above and extract it to a permanent folder.',
          },
          {
            step: '2',
            title: 'Open extensions',
            detail: 'Visit chrome://extensions in Chrome, Edge, or Brave and turn on Developer mode.',
          },
          {
            step: '3',
            title: 'Load unpacked',
            detail: 'Pick the unzipped folder. Your server URL and pairing key load automatically.',
          },
          {
            step: '4',
            title: 'Pair your phone',
            detail: 'Open the copied pairing link once on your phone so laptop typing silences both.',
          },
        ].map((item) => (
          <div key={item.step}>
            <span className="font-mono text-xs font-semibold text-[#FF5232]">
              Step {item.step}
            </span>
            <h3 className="mt-1 font-display text-base font-semibold text-white">
              {item.title}
            </h3>
            <p className="mt-1 text-xs text-white/60 leading-relaxed">{item.detail}</p>
          </div>
        ))}
      </section>

      {/* Interactive Extension File Explorer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-3 space-y-1">
          <p className="text-xs font-medium text-white/45 px-3 mb-2">
            Extension files ({files.length})
          </p>
          {files.map((file) => {
            const active = file.id === selectedFile.id;
            return (
              <button
                key={file.id}
                type="button"
                onClick={() => setSelectedId(file.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                  active
                    ? 'bg-white/[0.1] text-white ring-1 ring-white/[0.12]'
                    : 'text-white/60 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <span className="font-mono text-xs truncate">{file.label}</span>
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-9 hardware-chassis text-white rounded-2xl overflow-hidden border border-white/[0.08]">
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-xs text-white/90 truncate">{selectedFile.path}</p>
              <p className="text-xs text-white/50 mt-0.5">{selectedFile.summary}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void copyText(`file-${selectedFile.id}`, selectedFile.content, selectedFile.label)
                }
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium bg-white/[0.08] hover:bg-white/[0.14] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedTarget === `file-${selectedFile.id}` ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#34D399]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadFile}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium bg-white/[0.08] hover:bg-white/[0.14] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Save file
              </button>
            </div>
          </div>

          <pre className="p-5 overflow-x-auto text-xs leading-relaxed font-mono text-white/88 max-h-[500px] overflow-y-auto bg-black/25">
            <code>{selectedFile.content}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
