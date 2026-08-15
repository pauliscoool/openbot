'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Blob, DEFAULT_PROFILE_ACCENT, DEFAULT_PROFILE_AVATAR, OPENBOT_BRAND_COLOR } from '@openbot/ui';
import { api } from '@/lib/api';
import type { Me, ProviderRow } from './types';

type Section = 'profile' | 'local' | 'providers' | 'about';

type LocalStatus = {
  running: boolean;
  version: string | null;
  error: string | null;
  baseUrl: string;
  downloadUrl: string;
  docsUrl: string;
  defaultModel: string;
};

type CuratedModel = {
  id: string;
  name: string;
  family: string;
  tier: 'small' | 'medium' | 'large';
  sizeHint: string;
  ramHint: string;
  description: string;
  recommended?: boolean;
  optional?: boolean;
};

type InstalledModel = { id: string; name: string; size?: number };

type PullState = { model: string; percent?: number; status: string; error?: string } | null;

const TIER_LABEL: Record<string, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
};

export function SettingsPanel(props: {
  me: Me | null;
  initialSection?: Section;
  gateMode?: boolean;
  onMe: (me: Me) => void;
  onClose: () => void;
  onContinueDemo?: () => void;
  /** When user clicks "Use this model", apply to the active bot if provided. */
  onUseLocalModel?: (modelId: string) => void;
}) {
  const [section, setSection] = useState<Section>(
    props.initialSection === 'providers' && props.gateMode ? 'local' : (props.initialSection ?? 'profile'),
  );
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [demo, setDemo] = useState(false);
  const [configuredCount, setConfiguredCount] = useState(0);
  const [name, setName] = useState(props.me?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [keyDraft, setKeyDraft] = useState('');
  const [custom, setCustom] = useState({
    name: '',
    baseUrl: '',
    apiKey: '',
    modelId: '',
    modelName: '',
    models: [] as { id: string; name: string }[],
  });
  const [localStatus, setLocalStatus] = useState<LocalStatus | null>(null);
  const [curated, setCurated] = useState<CuratedModel[]>([]);
  const [installed, setInstalled] = useState<InstalledModel[]>([]);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [showOptional, setShowOptional] = useState(false);
  const [pull, setPull] = useState<PullState>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pullAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    setName(props.me?.name ?? '');
  }, [props.me?.name]);

  useEffect(() => {
    if (props.gateMode) setSection('local');
  }, [props.gateMode]);

  async function loadProviders() {
    const r = await api<{ providers: ProviderRow[]; configuredCount: number; demo: boolean }>('/api/v1/providers');
    setProviders(r.providers);
    setConfiguredCount(r.configuredCount);
    setDemo(r.demo);
  }

  const loadLocal = useCallback(async () => {
    const r = await api<{
      status: LocalStatus;
      curated: CuratedModel[];
      installed: InstalledModel[];
      selectedModel: string | null;
      defaultModel: string;
    }>('/api/v1/providers/local/models');
    setLocalStatus({ ...r.status, defaultModel: r.defaultModel });
    setCurated(r.curated);
    setInstalled(r.installed);
    setSelectedModel(r.selectedModel);
  }, []);

  useEffect(() => {
    loadProviders().catch(() => undefined);
    loadLocal().catch(() => undefined);
  }, [loadLocal]);

  async function saveProfile(patch: { name?: string; image?: string | null }) {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ user: Me }>('/api/v1/me', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      props.onMe(r.user);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save profile');
    } finally {
      setBusy(false);
    }
  }

  function onPickImage(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file');
      return;
    }
    if (file.size > 1_200_000) {
      setError('Image must be under ~1MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      void saveProfile({ image: dataUrl });
    };
    reader.readAsDataURL(file);
  }

  async function saveProviderKey(id: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/v1/providers/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ apiKey: keyDraft }),
      });
      setEditing(null);
      setKeyDraft('');
      await loadProviders();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save key');
    } finally {
      setBusy(false);
    }
  }

  async function removeProvider(id: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/v1/providers/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadProviders();
      if (id === 'local') await loadLocal();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to remove key');
    } finally {
      setBusy(false);
    }
  }

  async function saveCustom() {
    setBusy(true);
    setError(null);
    try {
      await api('/api/v1/providers/custom', {
        method: 'PUT',
        body: JSON.stringify({
          name: custom.name,
          baseUrl: custom.baseUrl,
          apiKey: custom.apiKey,
          models: custom.models,
        }),
      });
      setCustom({ name: '', baseUrl: '', apiKey: '', modelId: '', modelName: '', models: [] });
      await loadProviders();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save custom provider');
    } finally {
      setBusy(false);
    }
  }

  async function useLocalModel(modelId: string) {
    setBusy(true);
    setError(null);
    try {
      await api('/api/v1/providers/local', {
        method: 'PUT',
        body: JSON.stringify({ defaultModel: modelId }),
      });
      setSelectedModel(modelId);
      props.onUseLocalModel?.(modelId);
      await loadProviders();
      await loadLocal();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to enable local model');
    } finally {
      setBusy(false);
    }
  }

  async function pullModel(modelId: string) {
    if (pullAbort.current) pullAbort.current.abort();
    const ac = new AbortController();
    pullAbort.current = ac;
    setPull({ model: modelId, status: 'starting', percent: 0 });
    setError(null);
    try {
      const res = await fetch('/api/v1/providers/local/pull', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: modelId }),
        signal: ac.signal,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(body.error?.message || `Pull failed (${res.status})`);
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error('No pull stream');
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';
        for (const chunk of chunks) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          try {
            const evt = JSON.parse(line.slice(5).trim()) as {
              status?: string;
              percent?: number;
              error?: string;
              done?: boolean;
            };
            if (evt.error) {
              setPull({ model: modelId, status: 'error', error: evt.error });
              setError(evt.error);
              return;
            }
            setPull({
              model: modelId,
              status: evt.status || 'pulling',
              percent: evt.percent,
            });
            if (evt.done) {
              setPull({ model: modelId, status: 'success', percent: 100 });
              await loadLocal();
              await loadProviders();
              return;
            }
          } catch {
            /* ignore */
          }
        }
      }
      await loadLocal();
      setPull({ model: modelId, status: 'success', percent: 100 });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      setError(e instanceof Error ? e.message : 'Pull failed');
      setPull({ model: modelId, status: 'error', error: e instanceof Error ? e.message : 'Pull failed' });
    }
  }

  const installedIds = new Set(installed.map((m) => m.id));
  const cloudProviders = providers.filter((p) => p.id !== 'local');

  function statusLabel(): { text: string; tone: 'ok' | 'warn' | 'bad' } {
    if (!localStatus) return { text: 'Checking…', tone: 'warn' };
    if (localStatus.running) {
      return {
        text: localStatus.version ? `Running · Ollama ${localStatus.version}` : 'Running',
        tone: 'ok',
      };
    }
    return { text: localStatus.error || 'Not running', tone: 'bad' };
  }

  const st = statusLabel();
  const visibleCurated = curated.filter((m) => showOptional || !m.optional);

  return (
    <div className="ob-settings-shell" onClick={(e) => e.stopPropagation()}>
      <div className="ob-settings-nav">
        <button type="button" className={section === 'profile' ? 'active' : ''} onClick={() => setSection('profile')}>
          Profile
        </button>
        <button type="button" className={section === 'local' ? 'active' : ''} onClick={() => setSection('local')}>
          Local
        </button>
        <button type="button" className={section === 'providers' ? 'active' : ''} onClick={() => setSection('providers')}>
          API keys
        </button>
        <button type="button" className={section === 'about' ? 'active' : ''} onClick={() => setSection('about')}>
          About
        </button>
        <span style={{ flex: 1 }} />
        <button type="button" className="ob-btn ghost" onClick={props.onClose}>
          Close
        </button>
      </div>
      <div className="ob-settings-body">
        {error ? <p className="ob-settings-error">{error}</p> : null}
        {section === 'profile' ? (
          <div className="ob-settings-section">
            <h2>Profile</h2>
            <p className="ob-settings-lead">Shown in the bottom-left of the rail.</p>
            <button type="button" className="ob-hero" onClick={() => fileRef.current?.click()} title="Change photo">
              {props.me?.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="ob-settings-pfp" src={props.me.image} alt="" />
              ) : (
                <Blob
                  shape={DEFAULT_PROFILE_AVATAR.shape}
                  color={DEFAULT_PROFILE_ACCENT}
                  size="lg"
                  title={name || 'Profile'}
                  animate={false}
                />
              )}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => onPickImage(e.target.files?.[0] ?? null)}
            />
            <div className="ob-field" style={{ width: '100%', maxWidth: 360 }}>
              <label>Display name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => {
                  if (name.trim() && name.trim() !== props.me?.name) void saveProfile({ name: name.trim() });
                }}
              />
            </div>
            <p className="ob-history">{props.me?.email}</p>
            {props.me?.image ? (
              <button type="button" className="ob-btn ghost" disabled={busy} onClick={() => void saveProfile({ image: null })}>
                Remove photo
              </button>
            ) : null}
          </div>
        ) : null}

        {section === 'local' ? (
          <div className="ob-settings-section">
            <h2>Local models</h2>
            <p className="ob-settings-lead">
              Run free models on your machine with Ollama — no API key. Cloud providers stay available side by side.
            </p>

            {(demo || configuredCount === 0) && props.gateMode ? (
              <div className="ob-settings-cta">
                Connect Local (Ollama) or add a cloud API key to create a bot.
                {props.onContinueDemo ? (
                  <button type="button" className="ob-btn ghost" onClick={props.onContinueDemo}>
                    Continue with demo models
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="ob-local-status">
              <div>
                <strong>Ollama</strong>
                <div className={`ob-local-status-pill ${st.tone}`}>{st.text}</div>
                <div className="ob-history">Probe {localStatus?.baseUrl ?? 'http://127.0.0.1:11434'}</div>
              </div>
              <div className="ob-provider-actions">
                <button type="button" className="ob-btn ghost" disabled={busy} onClick={() => void loadLocal()}>
                  Refresh
                </button>
                <a
                  className="ob-btn primary"
                  href={localStatus?.downloadUrl || 'https://ollama.com/download'}
                  target="_blank"
                  rel="noreferrer"
                >
                  Install Ollama
                </a>
              </div>
            </div>

            {!localStatus?.running ? (
              <p className="ob-settings-lead">
                Install Ollama, open the app so it listens on port 11434, then Refresh. Tasks using Local will error clearly
                if Ollama is stopped.
              </p>
            ) : null}

            {pull ? (
              <div className="ob-local-pull">
                <div>
                  Pulling <code>{pull.model}</code> — {pull.status}
                  {typeof pull.percent === 'number' ? ` · ${pull.percent}%` : ''}
                </div>
                <div className="ob-local-pull-bar">
                  <span style={{ width: `${pull.percent ?? (pull.status === 'success' ? 100 : 8)}%` }} />
                </div>
                {pull.status !== 'success' && pull.status !== 'error' ? (
                  <button
                    type="button"
                    className="ob-btn ghost"
                    onClick={() => {
                      pullAbort.current?.abort();
                      setPull(null);
                    }}
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            ) : null}

            {(['small', 'medium', 'large'] as const).map((tier) => {
              const rows = visibleCurated.filter((m) => m.tier === tier);
              if (!rows.length) return null;
              return (
                <div key={tier} className="ob-local-tier">
                  <h3>
                    {TIER_LABEL[tier]}
                    <span className="ob-history">
                      {tier === 'small' ? ' · most laptops' : tier === 'medium' ? ' · 16 GB+ RAM' : ' · GPU / workstation'}
                    </span>
                  </h3>
                  <div className="ob-local-cards">
                    {rows.map((m) => {
                      const isInstalled = installedIds.has(m.id) || [...installedIds].some((id) => id.startsWith(`${m.id}-`) || id === m.id);
                      // Ollama tags can be exact or with digest suffix — also match name prefix
                      const installedMatch =
                        isInstalled ||
                        installed.some((i) => i.id === m.id || i.id.startsWith(`${m.id}`) || m.id.startsWith(i.id.split(':')[0] + ':'));
                      const active = selectedModel === m.id;
                      return (
                        <div key={m.id} className={`ob-local-card${active ? ' active' : ''}${m.recommended ? ' recommended' : ''}`}>
                          <div className="ob-local-card-head">
                            <strong>{m.name}</strong>
                            <span className="ob-local-family">{m.family}</span>
                          </div>
                          <p>{m.description}</p>
                          <div className="ob-history">
                            {m.sizeHint} · {m.ramHint}
                            {m.recommended ? ' · Recommended' : ''}
                            {installedMatch ? ' · Installed' : ''}
                            {active ? ' · Selected' : ''}
                          </div>
                          <div className="ob-local-card-actions">
                            {!installedMatch ? (
                              <button
                                type="button"
                                className="ob-btn ghost"
                                disabled={busy || !!pull}
                                onClick={() => void pullModel(m.id)}
                              >
                                Pull
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="ob-btn primary"
                              disabled={busy}
                              onClick={() => void useLocalModel(m.id)}
                            >
                              Use this model
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <button type="button" className="ob-btn ghost" onClick={() => setShowOptional((v) => !v)}>
              {showOptional ? 'Hide optional models' : 'Show optional (Phi, Qwen, Mistral, Gemma 2)'}
            </button>

            {installed.length > 0 ? (
              <div className="ob-local-tier">
                <h3>Installed on this machine</h3>
                <div className="ob-model-chips">
                  {installed.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={selectedModel === m.id ? 'ob-chip-active' : undefined}
                      onClick={() => void useLocalModel(m.id)}
                      title="Use this model"
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {section === 'providers' ? (
          <div className="ob-settings-section">
            <h2>API keys &amp; providers</h2>
            <p className="ob-settings-lead">
              Keys are encrypted on the server with the OpenBot secret. The browser never stores them in localStorage. Use
              the Local tab for Ollama (no key).
            </p>
            {(demo || configuredCount === 0) && (
              <div className="ob-settings-cta">
                Connect a provider to use real models.
                {props.gateMode && props.onContinueDemo ? (
                  <button type="button" className="ob-btn ghost" onClick={props.onContinueDemo}>
                    Continue with demo models
                  </button>
                ) : null}
              </div>
            )}
            <div className="ob-provider-list">
              {cloudProviders.map((p) => (
                <div key={p.id} className="ob-provider-card">
                  <div className="ob-provider-head">
                    <div>
                      <strong>{p.name}</strong>
                      <div className="ob-history">
                        {p.configured ? `Connected · ${p.keyHint ?? '••••'}` : 'Not connected'}
                        {p.kind === 'custom' && p.baseUrl ? ` · ${p.baseUrl}` : ''}
                      </div>
                    </div>
                    <div className="ob-provider-actions">
                      {p.configured ? (
                        <button type="button" className="ob-btn ghost" disabled={busy} onClick={() => void removeProvider(p.id)}>
                          Remove
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="ob-btn primary"
                        onClick={() => {
                          setEditing(editing === p.id ? null : p.id);
                          setKeyDraft('');
                        }}
                      >
                        {p.configured ? 'Update key' : 'Add key'}
                      </button>
                    </div>
                  </div>
                  {editing === p.id ? (
                    <div className="ob-field" style={{ marginTop: 10 }}>
                      <label>API key</label>
                      <input
                        type="password"
                        autoComplete="off"
                        value={keyDraft}
                        placeholder="sk-…"
                        onChange={(e) => setKeyDraft(e.target.value)}
                      />
                      <button
                        type="button"
                        className="ob-btn primary"
                        style={{ marginTop: 8 }}
                        disabled={busy || !keyDraft.trim()}
                        onClick={() => void saveProviderKey(p.id)}
                      >
                        Save
                      </button>
                    </div>
                  ) : null}
                  {p.models.length > 0 ? (
                    <div className="ob-model-chips">
                      {p.models.map((m) => (
                        <span key={m.id}>{m.name}</span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
            <div className="ob-provider-card">
              <strong>Custom endpoint</strong>
              <p className="ob-settings-lead">OpenAI-compatible base URL (LM Studio, llama.cpp, etc.).</p>
              <div className="ob-field">
                <label>Name</label>
                <input value={custom.name} onChange={(e) => setCustom((c) => ({ ...c, name: e.target.value }))} placeholder="My lab" />
              </div>
              <div className="ob-field">
                <label>Base URL</label>
                <input
                  value={custom.baseUrl}
                  onChange={(e) => setCustom((c) => ({ ...c, baseUrl: e.target.value }))}
                  placeholder="http://127.0.0.1:1234/v1"
                />
              </div>
              <div className="ob-field">
                <label>API key</label>
                <input
                  type="password"
                  autoComplete="off"
                  value={custom.apiKey}
                  onChange={(e) => setCustom((c) => ({ ...c, apiKey: e.target.value }))}
                  placeholder="any (required by API)"
                />
              </div>
              <div className="ob-field">
                <label>Add model</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    value={custom.modelId}
                    placeholder="model-id"
                    onChange={(e) => setCustom((c) => ({ ...c, modelId: e.target.value }))}
                  />
                  <input
                    value={custom.modelName}
                    placeholder="Display name"
                    onChange={(e) => setCustom((c) => ({ ...c, modelName: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="ob-btn ghost"
                    onClick={() => {
                      const id = custom.modelId.trim();
                      if (!id) return;
                      setCustom((c) => ({
                        ...c,
                        modelId: '',
                        modelName: '',
                        models: [...c.models, { id, name: c.modelName.trim() || id }],
                      }));
                    }}
                  >
                    Add
                  </button>
                </div>
                <div className="ob-model-chips" style={{ marginTop: 8 }}>
                  {custom.models.map((m) => (
                    <span key={m.id}>
                      {m.name}{' '}
                      <button
                        type="button"
                        style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer' }}
                        onClick={() => setCustom((c) => ({ ...c, models: c.models.filter((x) => x.id !== m.id) }))}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className="ob-btn primary"
                disabled={busy || !custom.name.trim() || !custom.baseUrl.trim() || !custom.apiKey.trim()}
                onClick={() => void saveCustom()}
              >
                Save custom provider
              </button>
            </div>
          </div>
        ) : null}
        {section === 'about' ? (
          <div className="ob-settings-section">
            <h2>About</h2>
            <Blob shape="cloud" color={OPENBOT_BRAND_COLOR} eyes="dashes" size="lg" animate={false} />
            <p className="ob-settings-lead">
              OpenBot — created by Paul Dimov. Persistent AI bots with isolated virtual computers on your machine. Model
              API keys stay on the server; the browser never receives provider credentials. Local models use Ollama on
              your PC.
            </p>
            <p className="ob-history">© Paul Dimov. Approvals and Computers live in the left rail shortcuts.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
