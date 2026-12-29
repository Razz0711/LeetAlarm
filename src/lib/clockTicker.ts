/**
 * Runs a 500ms clock ticker inside an inline Web Worker when supported,
 * reducing timer throttling when the browser tab is in the background.
 */
export function startClockTicker(onTick: (nowMs: number) => void): () => void {
  if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
    let url: string | null = null;
    let worker: Worker | null = null;
    try {
      const code = `
        const id = setInterval(() => postMessage(Date.now()), 500);
        self.onmessage = (e) => {
          if (e.data === 'stop') {
            clearInterval(id);
            close();
          }
        };
      `;
      const blob = new Blob([code], { type: 'application/javascript' });
      url = URL.createObjectURL(blob);
      worker = new Worker(url);
      worker.onmessage = (ev: MessageEvent<number>) => {
        onTick(typeof ev.data === 'number' ? ev.data : Date.now());
      };
      return () => {
        try {
          worker?.postMessage('stop');
          worker?.terminate();
        } catch {
          // ignore cleanup errors
        }
        if (url) URL.revokeObjectURL(url);
      };
    } catch {
      if (url) URL.revokeObjectURL(url);
      // fall through to window.setInterval
    }
  }

  const id = window.setInterval(() => onTick(Date.now()), 500);
  return () => clearInterval(id);
}
