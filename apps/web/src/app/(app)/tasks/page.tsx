'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

type Task = { id: string; title: string; status: string; createdAt: string };

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    api<{ tasks: Task[] }>('/api/v1/tasks').then((r) => setTasks(r.tasks)).catch(() => undefined);
  }, []);
  return (
    <div className="p-8">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-semibold">Tasks</h1>
        <Link href="/tasks/new" className="rounded-full bg-[#14b8a6] px-4 py-2 text-[13px] text-[#042f2e]">
          New task
        </Link>
      </div>
      {tasks.length === 0 ? (
        <p className="mt-10 text-[#71717a]">No tasks yet. Give an agent a job.</p>
      ) : (
        <ul className="mt-6 space-y-2">
          {tasks.map((t) => (
            <li key={t.id}>
              <Link href={`/tasks/${t.id}`} className="flex items-center justify-between rounded-[14px] border border-[#2e2e38] bg-[#1a1a1f] px-4 py-3">
                <span>{t.title}</span>
                <span className="font-mono text-[12px] text-[#14b8a6]">{t.status}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
