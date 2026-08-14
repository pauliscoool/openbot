'use client';

import { useEffect, useRef, useState } from 'react';
import { IconChevronRight, IconImage, IconPlus } from './icons';
import type { SelectableModel } from './types';

export function ComposerPlusMenu(props: {
  models: SelectableModel[];
  currentModel?: string;
  currentProvider?: string;
  onSelectModel: (providerId: string, modelId: string) => void;
  onPickImage: (file: File) => void;
}) {
  const [open, setOpen] = useState(false);
  const [modelsOpen, setModelsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setModelsOpen(false);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div className="ob-plus-wrap" ref={rootRef}>
      <button
        type="button"
        className="ob-icon-btn"
        title="Attach or pick model"
        onClick={() => {
          setOpen((v) => !v);
          setModelsOpen(false);
        }}
      >
        <IconPlus />
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) props.onPickImage(f);
          e.target.value = '';
          setOpen(false);
        }}
      />
      {open ? (
        <div className="ob-plus-menu">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
          >
            <IconImage /> Upload an image
          </button>
          <button
            type="button"
            className="ob-plus-model-btn"
            onClick={() => setModelsOpen((v) => !v)}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              Model
              <span className="ob-history" style={{ margin: 0 }}>
                {props.currentModel || 'Default'}
              </span>
            </span>
            <IconChevronRight />
          </button>
          {modelsOpen ? (
            <div className="ob-plus-flyout">
              {props.models.length === 0 ? (
                <div className="ob-history" style={{ padding: 10 }}>
                  Connect a provider in Settings to choose models.
                </div>
              ) : (
                props.models.map((m) => {
                  const selected = m.providerId === props.currentProvider && m.modelId === props.currentModel;
                  return (
                    <button
                      key={`${m.providerId}:${m.modelId}`}
                      type="button"
                      className={selected ? 'selected' : ''}
                      onClick={() => {
                        props.onSelectModel(m.providerId, m.modelId);
                        setOpen(false);
                        setModelsOpen(false);
                      }}
                    >
                      <span>{m.modelName}</span>
                      <span className="ob-history" style={{ margin: 0 }}>
                        {m.providerName}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
