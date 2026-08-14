'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export default function ActivityPage() {
  const [events, setEvents] = useState<{ id: string; type: string; summary: string; severity: string; createdAt: string }[]>([]);
  useEffect(() => {
    api<{ events: typeof events }>('/api/v1/activity').then((r) => setEvents(r.events)).catch(() => undefined);
  }, []);
  return (
    <div className="p-8">
      <h1 className="text-[22px] font-semibold">Activity</h1>
      <ul className="mt-6 space-y-2">
        {events.map((e) => (
          <li key={e.id} className="rounded-[10px] border border-[#1f1f26] bg-[#111114] px-3 py-2 text-[13px]">
            <span className="text-[#14b8a6]">{e.type}</span>
            <span className="ml-2">{e.summary}</span>
            <span className="ml-2 text-[#71717a]">{e.severity}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
