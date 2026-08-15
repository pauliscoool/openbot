'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

type Line = { kind: 'in' | 'out' | 'err' | 'sys'; text: string };

/**
 * Interactive local shell: each line is executed in the bot’s workspace via /exec
 * (PowerShell on Windows, bash elsewhere). Not a fake SVG prompt.
 */
export function LocalTerminal(props: { vmId: string }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [cwd, setCwd] = useState('/workspace');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const shell =
    typeof navigator !== 'undefined' && /Win/i.test(navigator.userAgent) ? 'powershell' : 'bash';
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLines([
      {
        kind: 'sys',
        text:
          shell === 'powershell'
            ? 'Local PowerShell — commands run in this bot’s workspace on your PC.'
            : 'Local shell — commands run in this bot’s workspace.',
      },
    ]);
  }, [props.vmId, shell]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [lines, busy]);

  const run = useCallback(
    async (command: string) => {
      const cmd = command.trim();
      if (!cmd || busy) return;
      setBusy(true);
      setLines((prev) => [...prev, { kind: 'in', text: `${cwd}> ${cmd}` }]);
      setInput('');
      try {
        if (/^cd(\s|$)/i.test(cmd) || /^Set-Location\b/i.test(cmd)) {
          const arg = cmd.replace(/^(cd|Set-Location)\s*/i, '').replace(/^["']|["']$/g, '').trim();
          let next = cwd;
          if (!arg || arg === '~') next = '/workspace';
          else if (arg.startsWith('/workspace')) next = arg;
          else if (arg === '..') {
            const parts = cwd.split('/').filter(Boolean);
            parts.pop();
            next = parts.length ? `/${parts.join('/')}` : '/workspace';
            if (!next.startsWith('/workspace')) next = '/workspace';
          } else if (!arg.startsWith('/') && !/^[a-zA-Z]:/.test(arg)) {
            next = `${cwd.replace(/\/$/, '')}/${arg}`.replace(/\/+/g, '/');
          } else {
            setLines((prev) => [...prev, { kind: 'err', text: 'Stay under /workspace' }]);
            setBusy(false);
            return;
          }
          const listed = await api<{ isDir?: boolean }>(
            `/api/v1/vms/${props.vmId}/files?path=${encodeURIComponent(next)}`,
          ).catch(() => null);
          if (!listed?.isDir && next !== '/workspace') {
            setLines((prev) => [...prev, { kind: 'err', text: `Directory not found: ${next}` }]);
          } else {
            setCwd(next);
          }
          setBusy(false);
          return;
        }
        if (/^(cls|clear)$/i.test(cmd)) {
          setLines([]);
          setBusy(false);
          return;
        }
        const r = await api<{ stdout: string; stderr: string; exitCode: number }>(`/api/v1/vms/${props.vmId}/exec`, {
          method: 'POST',
          body: JSON.stringify({ command: cmd, cwd }),
        });
        if (r.stdout) setLines((prev) => [...prev, { kind: 'out', text: r.stdout.replace(/\n$/, '') }]);
        if (r.stderr) setLines((prev) => [...prev, { kind: 'err', text: r.stderr.replace(/\n$/, '') }]);
        if (r.exitCode !== 0 && !r.stderr && !r.stdout) {
          setLines((prev) => [...prev, { kind: 'err', text: `exit ${r.exitCode}` }]);
        }
      } catch (err) {
        setLines((prev) => [
          ...prev,
          { kind: 'err', text: err instanceof Error ? err.message : 'Command failed' },
        ]);
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy, cwd, props.vmId],
  );

  return (
    <div
      className="flex h-full min-h-[320px] flex-col overflow-hidden rounded-[12px] border border-[#2e2e38] bg-[#0a0a0c]"
      onClick={() => inputRef.current?.focus()}
    >
      <div className="flex items-center gap-2 border-b border-[#1f1f26] px-3 py-2 text-[11px] text-[#71717a]">
        <span className="rounded bg-[#1a1a1f] px-1.5 py-0.5 font-mono text-[#a1a1aa]">{shell}</span>
        <span className="truncate font-mono text-[#52525b]">{cwd}</span>
        <span className="ml-auto text-[#3f3f46]">Real shell · local workspace</span>
      </div>
      <div className="flex-1 overflow-auto p-3 font-mono text-[12.5px] leading-[1.55]">
        {lines.map((line, i) => (
          <div
            key={`${i}-${line.kind}`}
            className={
              line.kind === 'in'
                ? 'text-[#e4e4e7] whitespace-pre-wrap'
                : line.kind === 'err'
                  ? 'text-[#f87171] whitespace-pre-wrap'
                  : line.kind === 'sys'
                    ? 'mb-2 text-[#71717a] whitespace-pre-wrap'
                    : 'text-[#86efac] whitespace-pre-wrap'
            }
          >
            {line.text}
          </div>
        ))}
        <div className="mt-1 flex items-center gap-2 text-[#e4e4e7]">
          <span className="shrink-0 text-[#14b8a6]">{cwd}&gt;</span>
          <input
            ref={inputRef}
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[#3f3f46]"
            value={input}
            disabled={busy}
            placeholder={busy ? 'Running…' : 'Type a command and press Enter'}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void run(input);
              }
            }}
          />
        </div>
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
