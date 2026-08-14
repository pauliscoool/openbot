import {
  BLOB_SIZES,
  contrastInk,
  type BlobEyes,
  type BlobShape,
  type BlobSize,
} from './palette';
import { BLOB_PATHS } from './shapes';
import './blob.css';

export type BlobStatus = 'working' | 'waiting' | 'online' | 'error' | 'offline';

const STATUS_FILL: Record<BlobStatus, string> = {
  /** Active work — green badge on the rail */
  working: '#22c55e',
  waiting: '#f59e0b',
  online: '#22c55e',
  error: '#ef4444',
  offline: '#525252',
};

export function Blob(props: {
  shape?: BlobShape;
  color?: string;
  eyes?: BlobEyes;
  size?: BlobSize | number;
  statusDot?: BlobStatus | null;
  title?: string;
  className?: string;
  /** Idle blink + gaze. Default true. Set false for static previews. */
  animate?: boolean;
}) {
  const shape = props.shape ?? 'cloud';
  const color = props.color ?? '#8B5CF6';
  const eyes = props.eyes ?? 'dashes';
  const px = typeof props.size === 'number' ? props.size : BLOB_SIZES[props.size ?? 'md'];
  const ink = contrastInk(color);
  const d = BLOB_PATHS[shape];
  const animate = props.animate !== false;

  const rootClass = [
    'ob-blob-root',
    animate ? 'ob-blob-animate' : '',
    props.className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={rootClass}
      title={props.title}
      style={{
        position: 'relative',
        display: 'inline-grid',
        width: px,
        height: px,
        flexShrink: 0,
      }}
    >
      <svg viewBox="0 0 100 100" width={px} height={px} aria-hidden>
        <g className="ob-blob-body">
          <path d={d} fill={color} />
          <g className="ob-blob-gaze">
            <g className="ob-blob-eyes">
              {eyes === 'dots' ? (
                <>
                  <circle cx="38" cy="46" r="5.5" fill={ink} />
                  <circle cx="62" cy="46" r="5.5" fill={ink} />
                </>
              ) : (
                <>
                  <rect x="31" y="43" width="14" height="6" rx="3" fill={ink} />
                  <rect x="55" y="43" width="14" height="6" rx="3" fill={ink} />
                </>
              )}
            </g>
          </g>
        </g>
      </svg>
      {props.statusDot ? (
        <span
          style={{
            position: 'absolute',
            right: -1,
            bottom: -1,
            width: Math.max(8, px * 0.28),
            height: Math.max(8, px * 0.28),
            borderRadius: 999,
            background: STATUS_FILL[props.statusDot],
            boxSizing: 'border-box',
            border: `2px solid var(--color-bg-base, #0a0a0a)`,
          }}
        />
      ) : null}
    </span>
  );
}
