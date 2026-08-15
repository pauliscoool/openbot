'use client';

import { useEffect, useState } from 'react';
import { ComputerWorkspace } from './computer-workspace';

const VM_READY = new Set(['READY', 'RUNNING', 'IDLE']);

/**
 * In-shell computer experience: polished loading, then Browser | Terminal | Files.
 * Used by titlebar monitor, task panel, and right-panel “Open computer”.
 */
export function ComputerDock(props: {
  vmId: string;
  agentName?: string;
  onClose: () => void;
}) {
  const [lifecycle, setLifecycle] = useState<string | null>(null);
  const [progress, setProgress] = useState(12);

  useEffect(() => {
    let cancelled = false;
    setLifecycle(null);
    setProgress(12);

    const ensure = () => {
      fetch(`/api/v1/vms/${props.vmId}/ensure`, { method: 'POST', credentials: 'include' })
        .then((r) => (r.ok ? (r.json() as Promise<{ computer?: { lifecycle?: string } }>) : null))
        .then((d) => {
          if (cancelled) return;
          const life = d?.computer?.lifecycle ?? 'READY';
          setLifecycle(life);
          if (VM_READY.has(life)) setProgress(100);
        })
        .catch(() => {
          if (!cancelled) setLifecycle('READY');
        });
    };

    ensure();
    const poll = setInterval(ensure, 1500);
    const tick = setInterval(() => {
      setProgress((p) => (p >= 92 ? p : p + 4 + Math.random() * 6));
    }, 400);

    return () => {
      cancelled = true;
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [props.vmId]);

  const ready = Boolean(lifecycle && VM_READY.has(lifecycle));

  return (
    <aside className="ob-computer-dock" aria-label="Computer workspace">
      <header className="ob-computer-dock-head ob-drag">
        <div className="ob-computer-dock-title ob-no-drag">
          <span className="ob-computer-dock-kicker">Computer</span>
          <strong>{props.agentName ? `${props.agentName}'s desktop` : 'Desktop'}</strong>
        </div>
        <button type="button" className="ob-icon-btn ob-no-drag" title="Close computer" onClick={props.onClose}>
          ✕
        </button>
      </header>

      {!ready ? (
        <div className="ob-computer-dock-loading" role="status" aria-live="polite">
          <div className="ob-computer-dock-loading-card">
            <p className="ob-computer-dock-loading-label">Starting desktop</p>
            <div className="ob-computer-dock-track" aria-hidden>
              <div className="ob-computer-dock-bar" style={{ width: `${Math.min(100, progress)}%` }} />
            </div>
            <p className="ob-computer-dock-hint">Browser, Terminal, and Files stay inside OpenBot.</p>
          </div>
        </div>
      ) : (
        <div className="ob-computer-dock-body">
          <ComputerWorkspace vmId={props.vmId} embedded onClose={props.onClose} />
        </div>
      )}
    </aside>
  );
}
