import { useState } from 'react';
import JSZip from 'jszip';
import { Check, Copy, Download, FolderArchive } from 'lucide-react';
import { ANDROID_FILES, ANDROID_FIX_NOTES } from '../data/androidProject.ts';

export function AndroidFixesView() {
  const [selectedId, setSelectedId] = useState(ANDROID_FILES[0].id);
  const [viewMode, setViewMode] = useState<'fixed' | 'original'>('fixed');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);

  const selectedFile = ANDROID_FILES.find((f) => f.id === selectedId) || ANDROID_FILES[0];
  const codeContent = viewMode === 'fixed' ? selectedFile.fixed : selectedFile.original;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeContent);
      setCopiedId(`${selectedFile.id}-${viewMode}`);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const handleDownloadFile = () => {
    const blob = new Blob([codeContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = selectedFile.label;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadZip = async () => {
    setZipping(true);
    try {
      const zip = new JSZip();
      const root = zip.folder('LeetAlarm');
      if (!root) return;
      for (const file of ANDROID_FILES) {
        root.file(file.path, file.fixed);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'LeetAlarm-Android-Patched.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-white/[0.08]">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white">
            Your Android Project — Fully Patched
          </h1>
          <p className="mt-2 text-sm sm:text-base text-white/60 max-w-3xl">
            Every issue from the audit is patched directly inside <span className="font-mono text-[13px] text-white/85">Alarm.kt</span>, <span className="font-mono text-[13px] text-white/85">MainActivity.kt</span>, and <span className="font-mono text-[13px] text-white/85">AndroidManifest.xml</span> — including reboot resume, daily/queue rotation, vibration fallback, live polling status, and offline math unlock.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleDownloadZip()}
          disabled={zipping}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-[#FF5232] hover:bg-[#FF6447] glow-accent disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FolderArchive className="w-4 h-4" />
          {zipping ? 'Building ZIP…' : 'Download full project (.zip)'}
        </button>
      </div>

      {/* Interactive File Explorer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-3 space-y-1">
          <p className="text-xs font-medium text-white/45 px-3 mb-2">
            Project files ({ANDROID_FILES.length})
          </p>
          {ANDROID_FILES.map((file) => {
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
                {file.changed && (
                  <span className="text-[11px] text-[#FF5232] whitespace-nowrap shrink-0">
                    Patched
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-9 hardware-chassis text-white rounded-2xl overflow-hidden border border-white/[0.08]">
          {/* Code Header */}
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-xs text-white/90 truncate">{selectedFile.path}</p>
              <p className="text-xs text-white/50 mt-0.5">{selectedFile.summary}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {selectedFile.changed && (
                <div className="flex items-center p-0.5 bg-black/40 border border-white/[0.08] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode('fixed')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === 'fixed'
                        ? 'bg-white text-[#0B0E13]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    Fixed
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('original')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === 'original'
                        ? 'bg-white text-[#0B0E13]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    Original
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium bg-white/[0.08] hover:bg-white/[0.14] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedId === `${selectedFile.id}-${viewMode}` ? (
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

          <pre className="p-5 overflow-x-auto text-xs leading-relaxed font-mono text-white/88 max-h-[540px] overflow-y-auto bg-black/25">
            <code>{codeContent}</code>
          </pre>
        </div>
      </section>

      {/* What Was Fixed */}
      <section>
        <h2 className="font-display text-xl font-semibold text-white mb-4">
          All Improvements Applied ({ANDROID_FIX_NOTES.length})
        </h2>
        <div className="glass-panel rounded-2xl divide-y divide-white/[0.06]">
          {ANDROID_FIX_NOTES.map((note) => (
            <div key={note.id} className="p-5 flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-6">
              <div className="sm:w-36 shrink-0 text-xs">
                <span
                  className={
                    note.priority === 'Critical'
                      ? 'font-semibold text-[#FF5232]'
                      : note.priority === 'Reliability'
                      ? 'font-semibold text-white'
                      : 'font-medium text-[#34D399]'
                  }
                >
                  {note.priority}
                </span>
                <div className="font-mono text-white/45 mt-0.5">{note.file}</div>
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white">{note.title}</h3>
                <p className="mt-1 text-sm text-white/60 leading-relaxed">{note.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
