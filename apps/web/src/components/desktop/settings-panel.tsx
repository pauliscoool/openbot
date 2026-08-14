'use client';

import { useEffect, useRef, useState } from 'react';
import { Blob, DEFAULT_PROFILE_ACCENT, DEFAULT_PROFILE_AVATAR, OPENBOT_BRAND_COLOR } from '@openbot/ui';
import { api } from '@/lib/api';
import type { Me, ProviderRow } from './types';

type Section = 'profile' | 'providers' | 'about';

export function SettingsPanel(props: {
  me: Me | null;
  initialSection?: Section;
  gateMode?: boolean;
  onMe: (me: Me) => void;
  onClose: () => void;
  onContinueDemo?: () => void;
}) {
  const [section, setSection] = useState<Section>(props.initialSection ?? 'profile');
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [demo, setDemo] = useState(false);
  const [configuredCount, setConfiguredCount] = useState(0);
  const [name, setName] = useState(props.me?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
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
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(props.me?.name ?? '');
  }, [props.me?.name]);

  useEffect(() => {
    if (props.gateMode) setSection('providers');
  }, [props.gateMode]);

  async function loadProviders() {
    const r = await api<{ providers: ProviderRow[]; configuredCount: number; demo: boolean }>('/api/v1/providers');
    setProviders(r.providers);
    setConfiguredCount(r.configuredCount);
    setDemo(r.demo);
  }

  useEffect(() => {
    loadProviders().catch(() => undefined);
  }, []);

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
    setSuccess(null);
    try {
      await api(`/api/v1/providers/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ apiKey: keyDraft }),
      });
      setEditing(null);
      setKeyDraft('');
      setSuccess('API key saved.');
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to remove key');
    } finally {
      setBusy(false);
    }
  }

  async function saveCustom() {
    setBusy(true);
    setError(null);
    setSuccess(null);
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
      setSuccess('Custom provider saved.');
      await loadProviders();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save custom provider');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ob-settings-shell" onClick={(e) => e.stopPropagation()}>
      <div className="ob-settings-nav">
        <button type="button" className={section === 'profile' ? 'active' : ''} onClick={() => setSection('profile')}>
          Profile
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
        {success ? <p className="ob-settings-success">{success}</p> : null}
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
        {section === 'providers' ? (
          <div className="ob-settings-section">
            <h2>API keys &amp; providers</h2>
            <p className="ob-settings-lead">
              Keys are encrypted on the server with the OpenBot secret. The browser never stores them in localStorage.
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
              {providers.map((p) => (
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
              <p className="ob-settings-lead">OpenAI-compatible base URL. Add as many models as you want.</p>
              <div className="ob-field">
                <label>Name</label>
                <input value={custom.name} onChange={(e) => setCustom((c) => ({ ...c, name: e.target.value }))} placeholder="My lab" />
              </div>
              <div className="ob-field">
                <label>Base URL</label>
                <input
                  value={custom.baseUrl}
                  onChange={(e) => setCustom((c) => ({ ...c, baseUrl: e.target.value }))}
                  placeholder="https://api.example.com/v1"
                />
              </div>
              <div className="ob-field">
                <label>API key</label>
                <input
                  type="password"
                  autoComplete="off"
                  value={custom.apiKey}
                  onChange={(e) => setCustom((c) => ({ ...c, apiKey: e.target.value }))}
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
              API keys stay on the server; the browser never receives provider credentials.
            </p>
            <p className="ob-history">© Paul Dimov. Approvals and Computers live in the left rail shortcuts.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
