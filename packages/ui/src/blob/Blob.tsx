'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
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

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return reduced;
}

type Particle = {
  id: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  delay: number;
  duration: number;
};

function makeAmbient(colorSeed: string, count: number): Particle[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + (colorSeed.length % 7) * 0.1;
    const radius = 38 + (i % 3) * 8;
    return {
      id: `a-${i}`,
      x: 50 + Math.cos(angle) * radius,
      y: 50 + Math.sin(angle) * radius * 0.85,
      dx: Math.cos(angle + 1.2) * 6,
      dy: Math.sin(angle + 0.7) * 8,
      size: 2 + (i % 3),
      delay: (i % 5) * 0.35,
      duration: 3.2 + (i % 4) * 0.55,
    };
  });
}

function makeBurst(seed: number): Particle[] {
  return Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2 + seed * 0.17;
    const dist = 28 + (i % 4) * 10;
    return {
      id: `b-${seed}-${i}`,
      x: 50,
      y: 50,
      dx: Math.cos(angle) * dist,
      dy: Math.sin(angle) * dist,
      size: 2 + (i % 3),
      delay: (i % 5) * 0.02,
      duration: 0.42 + (i % 4) * 0.05,
    };
  });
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
  /** Soft floating specks + burst when shape or color changes. */
  particles?: boolean;
  /** When true, shape changes crossfade + scale morph (~400ms). */
  morph?: boolean;
}) {
  const shape = props.shape ?? 'cloud';
  const color = props.color ?? '#8B5CF6';
  const eyes = props.eyes ?? 'dashes';
  const px = typeof props.size === 'number' ? props.size : BLOB_SIZES[props.size ?? 'md'];
  const motion = resolveAnimate(props.animate);
  const reduced = usePrefersReducedMotion();
  const morph = Boolean(props.morph) && !reduced;
  const showParticles = Boolean(props.particles) && !reduced;
  const reactId = useId();

  const [renderShape, setRenderShape] = useState(shape);
  const [renderColor, setRenderColor] = useState(color);
  const [prevLayer, setPrevLayer] = useState<{ shape: BlobShape; color: string; key: number } | null>(null);
  const [morphing, setMorphing] = useState(false);
  const [burst, setBurst] = useState<Particle[]>([]);
  const [pulse, setPulse] = useState(false);
  const seq = useRef(0);
  const ready = useRef(false);
  const identity = useRef({ shape, color });

  useEffect(() => {
    const prev = identity.current;
    if (prev.shape === shape && prev.color === color) {
      ready.current = true;
      return;
    }
    identity.current = { shape, color };
    seq.current += 1;
    const key = seq.current;
    const changedShape = prev.shape !== shape;
    const changedColor = prev.color !== color;

    if (!ready.current) {
      ready.current = true;
      setRenderShape(shape);
      setRenderColor(color);
      return;
    }

    if (morph && changedShape) {
      setPrevLayer({ shape: prev.shape, color: prev.color, key });
      setMorphing(true);
      setRenderShape(shape);
      setRenderColor(color);
      if (showParticles) setBurst(makeBurst(key));
      setPulse(true);
      const tMorph = window.setTimeout(() => {
        setPrevLayer(null);
        setMorphing(false);
      }, 420);
      const tPulse = window.setTimeout(() => setPulse(false), 380);
      const tBurst = window.setTimeout(() => setBurst([]), 520);
      return () => {
        window.clearTimeout(tMorph);
        window.clearTimeout(tPulse);
        window.clearTimeout(tBurst);
      };
    }

    setRenderShape(shape);
    setRenderColor(color);
    if (changedColor || changedShape) {
      if (showParticles) setBurst(makeBurst(key));
      setPulse(true);
      const tPulse = window.setTimeout(() => setPulse(false), 380);
      const tBurst = window.setTimeout(() => setBurst([]), 520);
      return () => {
        window.clearTimeout(tPulse);
        window.clearTimeout(tBurst);
      };
    }
  }, [shape, color, morph, showParticles]);

  const ambient = useMemo(
    () => (showParticles ? makeAmbient(color, 7) : []),
    [showParticles, color],
  );

  const renderPath = BLOB_PATHS[renderShape];
  const renderInk = contrastInk(renderColor);

  const rootClass = [
    'ob-blob-root',
    motion === 'idle' ? 'ob-blob-idle' : '',
    motion === 'work' ? 'ob-blob-work' : '',
    morphing ? 'ob-blob-morphing' : '',
    pulse ? 'ob-blob-pulse' : '',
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
        ['--ob-blob-color' as string]: renderColor,
      }}
    >
      {showParticles ? (
        <span className="ob-blob-particles" aria-hidden>
          {ambient.map((p) => (
            <i
              key={`${reactId}-${p.id}`}
              className="ob-blob-particle ambient"
              style={{
                left: `${p.x}%`,
                top: `${p.y}%`,
                width: p.size,
                height: p.size,
                background: renderColor,
                animationDelay: `${p.delay}s`,
                animationDuration: `${p.duration}s`,
                ['--ob-px' as string]: `${p.dx}px`,
                ['--ob-py' as string]: `${p.dy}px`,
              }}
            />
          ))}
          {burst.map((p) => (
            <i
              key={`${reactId}-${p.id}`}
              className="ob-blob-particle burst"
              style={{
                left: `${p.x}%`,
                top: `${p.y}%`,
                width: p.size,
                height: p.size,
                background: color,
                animationDelay: `${p.delay}s`,
                animationDuration: `${p.duration}s`,
                ['--ob-px' as string]: `${p.dx}px`,
                ['--ob-py' as string]: `${p.dy}px`,
              }}
            />
          ))}
        </span>
      ) : null}

      <svg viewBox="-8 -8 116 116" width={px} height={px} aria-hidden overflow="visible">
        {prevLayer ? (
          <g className="ob-blob-body ob-blob-layer-out" key={`out-${prevLayer.key}`}>
            <path d={BLOB_PATHS[prevLayer.shape]} fill={prevLayer.color} />
          </g>
        ) : null}
        <g className={`ob-blob-body${prevLayer ? ' ob-blob-layer-in' : ''}`}>
          <path
            className="ob-blob-fill"
            d={renderPath}
            fill={renderColor}
            style={
              morph
                ? {
                    d: `path("${renderPath}")`,
                    transition: 'd 0.4s cubic-bezier(0.4, 0, 0.2, 1), fill 0.32s ease',
                  }
                : undefined
            }
          />
          <g className="ob-blob-gaze">
            <g className="ob-blob-eyes">
              {eyes === 'dots' ? (
                <>
                  <circle cx="38" cy="46" r="5.5" fill={renderInk} />
                  <circle cx="62" cy="46" r="5.5" fill={renderInk} />
                </>
              ) : (
                <>
                  <rect x="31" y="43" width="14" height="6" rx="3" fill={renderInk} />
                  <rect x="55" y="43" width="14" height="6" rx="3" fill={renderInk} />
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
