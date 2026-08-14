'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { DEFAULT_BOT_ACCENT, DEFAULT_BOT_AVATAR, serializeBlobAvatar } from '@openbot/ui';

export default function NewAgentPage() {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    api<{ id: string }>('/api/v1/agents', {
      method: 'POST',
      body: JSON.stringify({
        name: 'New Bot',
        accent: DEFAULT_BOT_ACCENT,
        avatar: serializeBlobAvatar(DEFAULT_BOT_AVATAR),
        systemInstructions: 'You are a careful OpenBot teammate. Prefer small verified steps.',
      }),
    })
      .then((res) => {
        if (!cancelled) router.replace(`/agents/${res.id}`);
      })
      .catch(() => {
        if (!cancelled) router.replace('/');
      });
    return () => {
      cancelled = true;
    };
  }, [router]);
  return <div className="ob-empty-chat">Creating bot…</div>;
}
