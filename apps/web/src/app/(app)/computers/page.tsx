'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

type Vm = { id: string; name: string; lifecycle: string; demo: boolean; provider: string };

export default function ComputersPage() {
  const [vms, setVms] = useState<Vm[]>([]);
  useEffect(() => {
    api<{ computers: Vm[] }>('/api/v1/vms').then((r) => setVms(r.computers)).catch(() => undefined);
  }, []);
  return (
    <div className="p-8">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-semibold">Computers</h1>
        <button
          className="rounded-full bg-[#14b8a6] px-4 py-2 text-[13px] text-[#042f2e]"
          onClick={() => api('/api/v1/vms', { method: 'POST', body: JSON.stringify({ name: 'Computer' }) }).then(() => location.reload())}
        >
          Create computer
        </button>
      </div>
      {vms.length === 0 ? <p className="mt-10 text-[#71717a]">No computers. Agents create one when a task starts.</p> : null}
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        {vms.map((v) => (
          <div key={v.id} className="rounded-[14px] border border-[#2e2e38] bg-[#1a1a1f] p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium">{v.name}</div>
                <div className="text-[12px] text-[#71717a]">
                  {v.provider} · {v.lifecycle}
                  {v.demo ? ' · Demo — not a real computer' : ''}
                </div>
              </div>
            <div className="flex gap-2 text-[12px]">
              <Link href={`/computers/${v.id}`} className="text-[#14b8a6]">
                Open computer
              </Link>
              <button onClick={() => api(`/api/v1/vms/${v.id}/start`, { method: 'POST' })}>Start</button>
              <button onClick={() => api(`/api/v1/vms/${v.id}/stop`, { method: 'POST' })}>Stop</button>
              <button onClick={() => api(`/api/v1/vms/${v.id}/restart`, { method: 'POST' })}>Restart</button>
            </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" className="mt-3 w-full rounded-[10px]" src={`/api/v1/vms/${v.id}/screenshot`} />
          </div>
        ))}
      </div>
    </div>
  );
}
