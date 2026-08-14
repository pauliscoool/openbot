'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    openbotDesktop?: {
      isDesktop?: boolean;
      openExternal?: (url: string) => void;
    };
  }
}

function normalizeUrl(raw: string): string {
  const t = raw.trim();
  if (!t) return 'https://example.com';
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}

/**
 * Embedded browser for a bot computer.
 * Desktop (Electron): prefers &lt;webview&gt; when available; otherwise iframe.
 * Some sites block iframes (X-Frame-Options) — use Open externally for those.
 */
export function EmbeddedBrowser() {
  const [urlInput, setUrlInput] = useState('https://example.com');
  const [activeUrl, setActiveUrl] = useState('https://example.com');
  const [isDesktop, setIsDesktop] = useState(false);
  const [useWebview, setUseWebview] = useState(false);
  const webviewHost = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const desktop = Boolean(window.openbotDesktop?.isDesktop);
    setIsDesktop(desktop);
    // Electron custom element — only present when webviewTag is enabled.
    setUseWebview(desktop && typeof (window as unknown as { WebView?: unknown }).WebView !== 'undefined');
    if (desktop) {
      // webview is registered as a custom element when webPreferences.webviewTag is true
      setUseWebview(true);
    }
  }, []);

  useEffect(() => {
    if (!useWebview || !webviewHost.current) return;
    const host = webviewHost.current;
    host.replaceChildren();
    const wv = document.createElement('webview') as HTMLElement & {
      src: string;
      setAttribute: (k: string, v: string) => void;
      addEventListener: (t: string, fn: (e: Event) => void) => void;
    };
    wv.setAttribute('style', 'width:100%;height:100%;border:0;display:flex;');
    wv.setAttribute('allowpopups', 'false');
    wv.src = activeUrl;
    wv.addEventListener('did-navigate', (e) => {
      const u = (e as Event & { url?: string }).url;
      if (u) {
        setActiveUrl(u);
        setUrlInput(u);
      }
    });
    wv.addEventListener('did-navigate-in-page', (e) => {
      const u = (e as Event & { url?: string }).url;
      if (u) {
        setActiveUrl(u);
        setUrlInput(u);
      }
    });
    host.appendChild(wv);
    return () => {
      host.replaceChildren();
    };
  }, [useWebview, activeUrl]);

  const go = useCallback(() => {
    setActiveUrl(normalizeUrl(urlInput));
  }, [urlInput]);

  const openExternal = useCallback(() => {
    const u = normalizeUrl(urlInput || activeUrl);
    if (window.openbotDesktop?.openExternal) {
      window.openbotDesktop.openExternal(u);
      return;
    }
    window.open(u, '_blank', 'noopener,noreferrer');
  }, [urlInput, activeUrl]);

  return (
    <div className="flex h-full min-h-[320px] flex-col overflow-hidden rounded-[12px] border border-[#2e2e38] bg-[#0a0a0c]">
      <div className="flex items-center gap-2 border-b border-[#1f1f26] px-2 py-2">
        <button
          type="button"
          className="rounded-md px-2 py-1 text-[12px] text-[#a1a1aa] hover:bg-[#1a1a1f]"
          onClick={() => setActiveUrl(activeUrl)}
          title="Reload"
        >
          ↻
        </button>
        <input
          className="min-w-0 flex-1 rounded-[8px] bg-[#1a1a1f] px-3 py-1.5 font-mono text-[12px] text-[#e4e4e7] outline-none ring-0 focus:bg-[#22222a]"
          value={urlInput}
          spellCheck={false}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              go();
            }
          }}
          aria-label="Address"
        />
        <button
          type="button"
          className="rounded-full bg-[#14b8a6] px-3 py-1.5 text-[12px] font-medium text-[#042f2e]"
          onClick={go}
        >
          Go
        </button>
        <button
          type="button"
          className="rounded-full border border-[#2e2e38] px-3 py-1.5 text-[12px] text-[#a1a1aa] hover:bg-[#1a1a1f]"
          onClick={openExternal}
          title="Open in system browser"
        >
          External
        </button>
      </div>
      <div className="relative min-h-0 flex-1 bg-white">
        {useWebview ? (
          <div ref={webviewHost} className="absolute inset-0" />
        ) : (
          <iframe
            title="Computer browser"
            className="absolute inset-0 h-full w-full border-0"
            src={activeUrl}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer-when-downgrade"
          />
        )}
      </div>
      <div className="border-t border-[#1f1f26] px-3 py-1.5 text-[11px] text-[#52525b]">
        {isDesktop ? 'Embedded browser (Electron webview)' : 'Embedded browser (iframe)'}
        {' · '}
        Sites that block embedding: use External
      </div>
    </div>
  );
}
