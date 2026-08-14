'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Blob, DEFAULT_BOT_AVATAR, OPENBOT_BRAND_COLOR } from '@openbot/ui';

export default function SignupPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ name: name.trim(), email: email.trim().toLowerCase(), password }),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(payload?.message || 'Could not create the account.');
      return;
    }
    router.push('/');
  }

  return (
    <div className="grid min-h-screen place-items-center bg-[#0a0a0a] px-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm rounded-[20px] bg-[#161616] p-6">
        <Blob shape={DEFAULT_BOT_AVATAR.shape} color={OPENBOT_BRAND_COLOR} eyes={DEFAULT_BOT_AVATAR.eyes} size="md" animate={false} />
        <h1 className="mt-4 text-xl font-semibold">Create an OpenBot account</h1>
        <p className="mt-1 text-[12px] text-[#737373]">OpenBot — created by Paul Dimov</p>
        {error ? <p className="mt-3 text-[13px] text-[#ef4444]">{error}</p> : null}
        <input className="mt-5 w-full rounded-full bg-[#222] px-4 py-2" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="mt-3 w-full rounded-full bg-[#222] px-4 py-2" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="mt-3 w-full rounded-full bg-[#222] px-4 py-2" placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="mt-5 w-full rounded-full bg-[#f5f5f5] py-2 text-[#0a0a0a]">Create account</button>
        <p className="mt-4 text-center text-[13px] text-[#737373]">
          <Link href="/login">Already have an account</Link>
        </p>
      </form>
    </div>
  );
}
