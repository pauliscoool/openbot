'use client';

import { useState } from 'react';
import { Blob } from './Blob';
import {
  BLOB_SHAPES,
  BLOB_SWATCHES,
  DEFAULT_BOT_ACCENT,
  DEFAULT_BOT_AVATAR,
  type BlobAvatar,
  type BlobShape,
} from './palette';

type PickerTab = 'bot' | 'generate' | 'upload';

export function BlobPicker(props: {
  avatar: BlobAvatar;
  accent: string;
  onChange: (next: { avatar: BlobAvatar; accent: string }) => void;
  /** Show Bot / Generate / Upload chrome + Reset (settings / create). */
  chrome?: boolean;
  className?: string;
}) {
  const [tab, setTab] = useState<PickerTab>('bot');
  const chrome = props.chrome !== false;

  function reset() {
    props.onChange({
      avatar: { ...DEFAULT_BOT_AVATAR, eyes: props.avatar.eyes ?? 'dashes' },
      accent: DEFAULT_BOT_ACCENT,
    });
    setTab('bot');
  }

  return (
    <div className={`ob-blob-picker${props.className ? ` ${props.className}` : ''}`}>
      {chrome ? (
        <div className="ob-blob-picker-bar">
          <div className="ob-blob-picker-tabs" role="tablist" aria-label="Avatar source">
            {(
              [
                ['bot', 'Bot'],
                ['generate', 'Generate'],
                ['upload', 'Upload'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? 'active' : ''}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="ob-blob-picker-reset" onClick={reset}>
            Reset
          </button>
        </div>
      ) : null}

      {tab === 'bot' || !chrome ? (
        <div className="ob-blob-picker-body">
          <div className="ob-blob-shape-grid" role="listbox" aria-label="Blob shape">
            {BLOB_SHAPES.map((shape) => {
              const selected = props.avatar.shape === shape;
              return (
                <button
                  key={shape}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  aria-label={shape}
                  className={`ob-blob-shape-cell${selected ? ' selected' : ''}`}
                  onClick={() =>
                    props.onChange({ avatar: { ...props.avatar, shape }, accent: props.accent })
                  }
                >
                  <Blob shape={shape} color={props.accent} eyes={props.avatar.eyes} size="md" animate={false} />
                </button>
              );
            })}
          </div>
          <div className="ob-blob-swatch-grid" role="listbox" aria-label="Blob color">
            {BLOB_SWATCHES.map((swatch) => {
              const selected = props.accent.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.name}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  aria-label={swatch.name}
                  className={`ob-blob-swatch${selected ? ' selected' : ''}`}
                  style={{ background: swatch.hex }}
                  onClick={() => props.onChange({ avatar: props.avatar, accent: swatch.hex })}
                />
              );
            })}
          </div>
        </div>
      ) : null}

      {chrome && tab === 'generate' ? (
        <div className="ob-blob-picker-stub">
          <p>Generate is coming soon. Pick a shape on the Bot tab for now.</p>
        </div>
      ) : null}

      {chrome && tab === 'upload' ? (
        <div className="ob-blob-picker-stub">
          <p>Upload is coming soon. Use a blob shape on the Bot tab for now.</p>
        </div>
      ) : null}
    </div>
  );
}

export function isBlobShape(value: string): value is BlobShape {
  return value === 'heart' || (BLOB_SHAPES as readonly string[]).includes(value);
}
