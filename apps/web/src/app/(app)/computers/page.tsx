'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { providerDisplayName } from '@/components/computer/provider-label';

type Vm = { id: string; name: string; lifecycle: string; demo: boolean; provider: string; agentId?: string | null };

function rememberComputer(vmId: string) {
  try {
    localStorage.setItem('openbot.computerOpen', '1');
    localStorage.setItem('openbot.computerVmId', vmId);
  } catch {
    /* ignore */
  }
}

export default function ComputersPage() {
  const router = useRouter();
  const [vms, setVms] = useState<Vm[] | null>(null);

  useEffect(() => {
    api<{ computers: Vm[] }>('/api/v1/vms')
      .then((r) => setVms(r.computers))
      .catch(() => setVms([]));
  }, []);

  return (
    <div className="p-8">
      <header className="max-w-3xl">
        <h1 className="text-[22px] font-semibold tracking-tight">Computers</h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717a]">
          Each bot gets one local workspace — terminal and browser included. Create a bot to provision a computer.
        </p>
      </header>

      {vms === null ? <p className="mt-10 text-[#71717a]">Loading…</p> : null}
      {vms && vms.length === 0 ? (
        <p className="mt-10 text-[#71717a]">No computers yet. Opening or creating a bot provisions one automatically.</p>
      ) : null}

      <div className="mt-8 grid gap-3 md:grid-cols-2">
        {(vms ?? []).map((v) => (
          <div key={v.id} className="rounded-[14px] border border-[#2e2e38] bg-[#1a1a1f] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate font-medium">{v.name}</div>
                <div className="text-[12px] text-[#71717a]">
                  {providerDisplayName(v.provider)} · {v.lifecycle}
                </div>
              </div>
              <button
                type="button"
                className="shrink-0 rounded-full bg-[#14b8a6] px-3.5 py-1.5 text-[12px] font-medium text-[#042f2e]"
                onClick={() => {
                  rememberComputer(v.id);
                  if (v.agentId) router.push(`/agents/${v.agentId}`);
                  else router.push(`/computers/${v.id}`);
                }}
              >
                Open computer
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt=""
              className="mt-3 w-full rounded-[10px] border border-[#2e2e38]"
              src={`/api/v1/vms/${v.id}/screenshot`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
