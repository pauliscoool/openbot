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

/** Idle blink/gaze (rail only), work spin while thinking, or static. */
export type BlobAnimate = false | 'idle' | 'work';

const STATUS_FILL: Record<BlobStatus, string> = {
  /** Active work — green badge on the rail */
  working: '#22c55e',
  waiting: '#f59e0b',
  online: '#22c55e',
  error: '#ef4444',
  offline: '#525252',
};

function resolveAnimate(value: BlobAnimate | boolean | undefined): BlobAnimate {
  if (value === true || value === 'idle') return 'idle';
  if (value === 'work') return 'work';
  return false;
}

export function Blob(props: {
  shape?: BlobShape;
  color?: string;
  eyes?: BlobEyes;
  size?: BlobSize | number;
  statusDot?: BlobStatus | null;
  title?: string;
  className?: string;
  /**
   * Motion mode. Default false (static) — idle blink only belongs on the bot rail;
   * work spins while a task is running. Boolean true maps to idle for compatibility.
   */
  animate?: BlobAnimate | boolean;
}) {
  const shape = props.shape ?? 'cloud';
  const color = props.color ?? '#8B5CF6';
  const eyes = props.eyes ?? 'dashes';
  const px = typeof props.size === 'number' ? props.size : BLOB_SIZES[props.size ?? 'md'];
  const ink = contrastInk(color);
  const d = BLOB_PATHS[shape];
  const motion = resolveAnimate(props.animate);

  const rootClass = [
    'ob-blob-root',
    motion === 'idle' ? 'ob-blob-idle' : '',
    motion === 'work' ? 'ob-blob-work' : '',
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
        placeItems: 'center',
        width: px,
        height: px,
        flexShrink: 0,
        overflow: 'visible',
      }}
    >
      {/* Padded viewBox so organic paths (cloud, heart, pebble) are not clipped */}
      <svg viewBox="-8 -8 116 116" width={px} height={px} aria-hidden overflow="visible">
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
