'use client';

import { useEffect, useState } from 'react';

export type OpenBotUpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error'
  | 'unavailable';

export type OpenBotUpdateStatus = {
  state: OpenBotUpdateState;
  version?: string;
  percent?: number;
  message?: string;
};

type OpenBotDesktopBridge = {
  isDesktop?: boolean;
  getUpdateStatus?: () => Promise<OpenBotUpdateStatus>;
  checkForUpdates?: () => Promise<OpenBotUpdateStatus>;
  downloadUpdate?: () => Promise<OpenBotUpdateStatus>;
  installUpdate?: () => Promise<void>;
  onUpdateStatus?: (handler: (status: OpenBotUpdateStatus) => void) => () => void;
};

function desktopBridge(): OpenBotDesktopBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { openbotDesktop?: OpenBotDesktopBridge }).openbotDesktop;
}

export function useDesktopUpdateStatus(): {
  status: OpenBotUpdateStatus;
  isDesktop: boolean;
  downloadUpdate: () => Promise<void>;
  installUpdate: () => Promise<void>;
} {
  const [status, setStatus] = useState<OpenBotUpdateStatus>({ state: 'idle' });
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge?.isDesktop) return;
    setIsDesktop(true);

    let cancelled = false;
    void bridge.getUpdateStatus?.().then((next) => {
      if (!cancelled && next) setStatus(next);
    });

    const unsubscribe = bridge.onUpdateStatus?.((next) => {
      if (!cancelled) setStatus(next);
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  return {
    status,
    isDesktop,
    downloadUpdate: async () => {
      const next = await desktopBridge()?.downloadUpdate?.();
      if (next) setStatus(next);
    },
    installUpdate: async () => {
      await desktopBridge()?.installUpdate?.();
    },
  };
}

export function updateActionVisible(status: OpenBotUpdateStatus): boolean {
  return status.state === 'available' || status.state === 'downloading' || status.state === 'ready';
}
