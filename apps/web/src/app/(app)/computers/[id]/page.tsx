'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/api';

type Vm = { id: string; name: string; lifecycle: string; demo: boolean; provider: string };

export default function ComputerDetailPage() {
  const params = useParams<{ id: string }>();
  const [vm, setVm] = useState<Vm | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [fileBody, setFileBody] = useState('');
  const [command, setCommand] = useState('ls /workspace');
  const [term, setTerm] = useState('');
  const [tick, setTick] = useState(0);

  async function refresh() {
    const d = await api<{ computer: Vm }>(`/api/v1/vms/${params.id}`);
    setVm(d.computer);
    const listed = await api<{ entries?: string[] }>(`/api/v1/vms/${params.id}/files`).catch(() => ({ entries: [] as string[] }));
    setFiles(listed.entries ?? []);
  }

  useEffect(() => {
    refresh().catch(() => undefined);
    const t = setInterval(() => setTick((n) => n + 1), 4000);
    return () => clearInterval(t);
  }, [params.id]);

  async function run() {
    const r = await api<{ stdout: string; stderr: string; exitCode: number }>(`/api/v1/vms/${params.id}/exec`, {
      method: 'POST',
      body: JSON.stringify({ command }),
    });
    setTerm((prev) => `${prev}\n$ ${command}\n${r.stdout}${r.stderr}`);
  }

  if (!vm) return <div className="p-8 text-[#71717a]">Loading computer…</div>;

  return (
    <div className="grid h-[calc(100vh-48px)] grid-cols-1 lg:grid-cols-[1fr_320px]">
      <div className="overflow-auto p-6">
        {vm.demo ? (
          <div className="mb-4 rounded-[14px] border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-4 py-2 text-[13px] text-[#f59e0b]">
            Demo — not a real computer
          </div>
        ) : null}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[22px] font-semibold">{vm.name}</h1>
            <p className="text-[12px] text-[#71717a]">
              {vm.provider} · {vm.lifecycle}
            </p>
          </div>
          <div className="flex gap-2 text-[12px]">
            <button className="rounded-full border border-[#2e2e38] px-3 py-1" onClick={() => api(`/api/v1/vms/${vm.id}/start`, { method: 'POST' })}>
              Start
            </button>
            <button className="rounded-full border border-[#2e2e38] px-3 py-1" onClick={() => api(`/api/v1/vms/${vm.id}/restart`, { method: 'POST' })}>
              Restart
            </button>
            <button className="rounded-full border border-[#2e2e38] px-3 py-1" onClick={() => api(`/api/v1/vms/${vm.id}/stop`, { method: 'POST' })}>
              Stop
            </button>
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt="screenshot"
          className="mt-4 w-full rounded-[14px] border border-[#2e2e38]"
          src={`/api/v1/vms/${vm.id}/screenshot?t=${tick}`}
        />
        <h2 className="mt-6 text-[14px] font-medium">Terminal</h2>
        <pre className="mt-2 max-h-48 overflow-auto rounded-[10px] bg-black p-3 font-mono text-[12px] text-[#22c55e]">{term || 'Commands run inside the isolated computer, never the host.'}</pre>
        <div className="mt-2 flex gap-2">
          <input className="flex-1 rounded-[10px] bg-[#2a2a32] px-3 py-2 font-mono text-[13px]" value={command} onChange={(e) => setCommand(e.target.value)} />
          <button className="rounded-full bg-[#14b8a6] px-4 py-2 text-[13px] text-[#042f2e]" onClick={run}>
            Run
          </button>
        </div>
      </div>
      <aside className="overflow-auto border-l border-[#1f1f26] p-4">
        <h2 className="text-[13px] font-medium">/workspace</h2>
        <ul className="mt-2 space-y-1 font-mono text-[12px]">
          {files.map((f) => (
            <li key={f}>
              <button
                className="text-left text-[#14b8a6]"
                onClick={() =>
                  api<{ content: string }>(`/api/v1/vms/${vm.id}/file?path=${encodeURIComponent(`/workspace/${f}`)}`)
                    .then((r) => setFileBody(r.content))
                    .catch(() => setFileBody('Unable to read file'))
                }
              >
                {f || '/workspace'}
              </button>
            </li>
          ))}
        </ul>
        {fileBody ? <pre className="mt-4 overflow-auto rounded-[10px] bg-[#111114] p-2 text-[11px] text-[#a1a1aa]">{fileBody}</pre> : null}
        <Link href="/computers" className="mt-6 inline-block text-[12px] text-[#71717a]">
          All computers
        </Link>
      </aside>
    </div>
  );
}
