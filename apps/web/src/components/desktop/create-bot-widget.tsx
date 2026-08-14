'use client';

import { Blob, BlobPicker, type BlobAvatar } from '@openbot/ui';

export function CreateBotWidget(props: {
  name: string;
  title: string;
  description: string;
  avatar: BlobAvatar;
  accent: string;
  error: string | null;
  creating: boolean;
  onName: (v: string) => void;
  onTitle: (v: string) => void;
  onDescription: (v: string) => void;
  onIdentity: (next: { avatar: BlobAvatar; accent: string }) => void;
  onCancel: () => void;
  onCreate: () => void;
}) {
  return (
    <div
      className="ob-create-bot"
      style={{ ['--ob-create-accent' as string]: props.accent }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="ob-create-bot-glow" aria-hidden />
      <div className="ob-create-bot-inner">
        <div className="ob-create-bot-hero">
          <Blob
            shape={props.avatar.shape}
            color={props.accent}
            eyes={props.avatar.eyes}
            size={120}
            animate={false}
            morph
            particles
          />
          <div className="ob-create-bot-copy">
            <p className="ob-create-bot-eyebrow">New teammate</p>
            <h2>Create a bot</h2>
            <p className="ob-create-bot-lead">
              Give it a name, a short story, and a blob — then put it to work.
            </p>
          </div>
        </div>

        <div className="ob-create-bot-card">
          <BlobPicker
            avatar={props.avatar}
            accent={props.accent}
            onChange={props.onIdentity}
            chrome
          />

          <div className="ob-create-bot-fields">
            <div className="ob-field">
              <label htmlFor="ob-create-name">Name</label>
              <input
                id="ob-create-name"
                autoFocus
                value={props.name}
                onChange={(e) => props.onName(e.target.value)}
                placeholder="e.g. Research assistant"
                disabled={props.creating}
              />
            </div>
            <div className="ob-field">
              <label htmlFor="ob-create-title">Title (optional)</label>
              <input
                id="ob-create-title"
                value={props.title}
                onChange={(e) => props.onTitle(e.target.value)}
                placeholder="Short role line"
                disabled={props.creating}
              />
            </div>
            <div className="ob-field">
              <label htmlFor="ob-create-desc">Description</label>
              <textarea
                id="ob-create-desc"
                value={props.description}
                onChange={(e) => props.onDescription(e.target.value)}
                placeholder="What should this bot help with?"
                disabled={props.creating}
              />
            </div>
            {props.error ? <p className="ob-create-error">{props.error}</p> : null}
          </div>
        </div>

        <div className="ob-create-actions">
          <button type="button" className="ob-btn" disabled={props.creating} onClick={props.onCancel}>
            Cancel
          </button>
          <button type="button" className="ob-btn primary" disabled={props.creating} onClick={props.onCreate}>
            {props.creating ? 'Creating…' : 'Create bot'}
          </button>
        </div>
      </div>
    </div>
  );
}
