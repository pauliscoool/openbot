'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Redirect into the shell create dialog — never auto-create a nameless bot. */
export default function NewAgentPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/?createBot=1');
  }, [router]);
  return <div className="ob-empty-chat">Opening create bot…</div>;
}
