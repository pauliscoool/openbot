'use client';

import { Blob } from './Blob';
import { BLOB_SHAPES, BLOB_SWATCHES, type BlobAvatar, type BlobShape } from './palette';

export function BlobPicker(props: {
  avatar: BlobAvatar;
  accent: string;
  onChange: (next: { avatar: BlobAvatar; accent: string }) => void;
}) {
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
        {BLOB_SHAPES.map((shape) => {
          const selected = props.avatar.shape === shape;
          return (
            <button
              key={shape}
              type="button"
              onClick={() => props.onChange({ avatar: { ...props.avatar, shape }, accent: props.accent })}
              style={{
                display: 'grid',
                placeItems: 'center',
                padding: 8,
                borderRadius: 14,
                background: selected ? '#1c1c1c' : 'transparent',
                outline: selected ? '2px solid #f5f5f5' : '2px solid transparent',
                border: 'none',
                cursor: 'pointer',
              }}
              aria-label={shape}
            >
              <Blob shape={shape} color={props.accent} eyes={props.avatar.eyes} size="md" animate={false} />
            </button>
          );
        })}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
        {BLOB_SWATCHES.map((swatch) => {
          const selected = props.accent.toLowerCase() === swatch.hex.toLowerCase();
          return (
            <button
              key={swatch.name}
              type="button"
              aria-label={swatch.name}
              onClick={() => props.onChange({ avatar: props.avatar, accent: swatch.hex })}
              style={{
                width: 28,
                height: 28,
                borderRadius: 999,
                background: swatch.hex,
                border: selected ? '2px solid #f5f5f5' : '2px solid transparent',
                outline: selected ? '2px solid #0a0a0a' : 'none',
                cursor: 'pointer',
                justifySelf: 'center',
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export function isBlobShape(value: string): value is BlobShape {
  return (BLOB_SHAPES as readonly string[]).includes(value);
}
