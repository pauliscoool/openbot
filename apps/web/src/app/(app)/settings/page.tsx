'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { SettingsPanel } from '@/components/desktop/settings-panel';
import type { Me } from '@/components/desktop/types';
import '@/components/desktop/desktop-shell.css';

export default function SettingsPage() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    api<{ user: Me }>('/api/v1/me')
      .then((r) => setMe(r.user))
      .catch(() => undefined);
  }, []);
  return (
    <div style={{ minHeight: '100%', background: 'var(--color-bg-base)', padding: 24 }}>
      <div className="ob-modal ob-modal-wide" style={{ margin: '0 auto', maxWidth: 820 }}>
        <SettingsPanel me={me} onMe={setMe} onClose={() => window.history.back()} />
      </div>
    </div>
  );
}
