'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';

export function CommandPalette(props: { onCreateBot?: () => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<{
    agents: { id: string; name: string }[];
    tasks: { id: string; title: string }[];
    events?: { id: string; type: string; summary: string; taskId?: string | null }[];
  }>({
    agents: [],
    tasks: [],
    events: [],
  });
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open || q.length < 1) return;
    api<typeof hits>(`/api/v1/search?q=${encodeURIComponent(q)}`)
      .then(setHits)
      .catch(() => undefined);
  }, [q, open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-start bg-black/50 pt-[15vh]" onClick={() => setOpen(false)}>
      <div
        className="w-[min(560px,92vw)] overflow-hidden rounded-[14px] border border-[#2e2e38] bg-[#1a1a1f] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search bots, tasks, or jump…"
          className="w-full border-b border-[#2e2e38] bg-transparent px-4 py-3 text-[14px] outline-none"
        />
        <div className="max-h-72 overflow-auto p-2 text-[13px]">
          {[
            { label: 'Create bot', href: '/?createBot=1', action: 'create' as const },
            { label: 'Create task', href: '/tasks/new', action: 'nav' as const },
            { label: 'Approvals', href: '/approvals', action: 'nav' as const },
            { label: 'Settings', href: '/settings', action: 'nav' as const },
          ].map((c) => (
            <button
              key={c.href}
              className="block w-full rounded-[10px] px-3 py-2 text-left hover:bg-[#222228]"
              onClick={() => {
                if (c.action === 'create' && props.onCreateBot) {
                  props.onCreateBot();
                } else {
                  router.push(c.href);
                }
                setOpen(false);
              }}
            >
              {c.label}
            </button>
          ))}
          {hits.agents.map((a) => (
            <button
              key={a.id}
              className="block w-full rounded-[10px] px-3 py-2 text-left text-[#a1a1aa] hover:bg-[#222228]"
              onClick={() => {
                router.push(`/agents/${a.id}`);
                setOpen(false);
              }}
            >
              Agent · {a.name}
            </button>
          ))}
          {hits.tasks.map((t) => (
            <button
              key={t.id}
              className="block w-full rounded-[10px] px-3 py-2 text-left text-[#a1a1aa] hover:bg-[#222228]"
              onClick={() => {
                router.push(`/tasks/${t.id}`);
                setOpen(false);
              }}
            >
              Task · {t.title}
            </button>
          ))}
          {(hits.events ?? []).map((e) => (
            <button
              key={e.id}
              className="block w-full rounded-[10px] px-3 py-2 text-left text-[#a1a1aa] hover:bg-[#222228]"
              onClick={() => {
                if (e.taskId) router.push(`/tasks/${e.taskId}`);
                setOpen(false);
              }}
            >
              Event · {e.type} · {e.summary}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
