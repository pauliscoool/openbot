'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Blob, DEFAULT_BOT_AVATAR, OPENBOT_BRAND_COLOR } from '@openbot/ui';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [github, setGithub] = useState(false);
  const router = useRouter();

  useEffect(() => {
    fetch('/api/v1/auth/config')
      .then((r) => r.json())
      .then((d: { github?: boolean }) => setGithub(Boolean(d.github)))
      .catch(() => undefined);
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    });
    if (!res.ok) {
      setError('Could not sign in. Check email and password.');
      return;
    }
    router.push('/');
  }

  return (
    <div className="grid min-h-screen place-items-center bg-[#0a0a0a] px-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm rounded-[20px] bg-[#161616] p-6">
        <Blob shape={DEFAULT_BOT_AVATAR.shape} color={OPENBOT_BRAND_COLOR} eyes={DEFAULT_BOT_AVATAR.eyes} size="md" />
        <h1 className="mt-4 text-xl font-semibold">Sign in to OpenBot</h1>
        <p className="mt-1 text-[13px] text-[#a3a3a3]">Email and password. GitHub is available when configured.</p>
        {error ? <p className="mt-3 text-[13px] text-[#ef4444]">{error}</p> : null}
        <label className="mt-5 block text-[12px] text-[#737373]">Email</label>
        <input className="mt-1 w-full rounded-full bg-[#222] px-4 py-2" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="mt-3 block text-[12px] text-[#737373]">Password</label>
        <input
          type="password"
          className="mt-1 w-full rounded-full bg-[#222] px-4 py-2"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button className="mt-5 w-full rounded-full bg-[#f5f5f5] py-2 text-[#0a0a0a]">Sign in</button>
        {github ? (
          <a className="mt-3 block w-full rounded-full border border-[#2a2a2a] py-2 text-center text-[13px]" href="/api/auth/sign-in/social?provider=github">
            Continue with GitHub
          </a>
        ) : null}
        <p className="mt-4 text-center text-[13px] text-[#737373]">
          No account? <Link href="/signup">Create one</Link>
        </p>
      </form>
    </div>
  );
}
