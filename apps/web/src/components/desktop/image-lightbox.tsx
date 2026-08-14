'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IconClose, IconCopy, IconDownload } from './icons';

export type LightboxTarget = {
  src: string;
  name?: string;
  /** Thumbnail element used as FLIP origin */
  originEl: HTMLElement | null;
};

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function fitContain(nw: number, nh: number, maxW: number, maxH: number) {
  const scale = Math.min(maxW / nw, maxH / nh, 1);
  return { w: Math.max(1, nw * scale), h: Math.max(1, nh * scale) };
}

export function ImageLightbox(props: { target: LightboxTarget | null; onClose: () => void }) {
  const { target, onClose } = props;
  const imgRef = useRef<HTMLImageElement>(null);
  const [open, setOpen] = useState(false);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (!target) {
      setOpen(false);
      setNatural(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  useLayoutEffect(() => {
    if (!target || !imgRef.current || !natural) return;
    const img = imgRef.current;
    const reduced = prefersReducedMotion();
    const pad = 48;
    const maxW = Math.max(120, window.innerWidth - pad * 2);
    const maxH = Math.max(120, window.innerHeight - pad * 2 - 72);
    const end = fitContain(natural.w, natural.h, maxW, maxH);
    const endLeft = (window.innerWidth - end.w) / 2;
    const endTop = (window.innerHeight - end.h) / 2 - 12;

    const origin = target.originEl?.getBoundingClientRect();
    const start = origin
      ? { left: origin.left, top: origin.top, w: origin.width, h: origin.height }
      : { left: endLeft, top: endTop, w: end.w, h: end.h };

    img.style.left = `${start.left}px`;
    img.style.top = `${start.top}px`;
    img.style.width = `${start.w}px`;
    img.style.height = `${start.h}px`;
    img.style.borderRadius = origin ? '8px' : '12px';

    const frame = requestAnimationFrame(() => {
      setOpen(true);
      if (reduced) {
        img.style.left = `${endLeft}px`;
        img.style.top = `${endTop}px`;
        img.style.width = `${end.w}px`;
        img.style.height = `${end.h}px`;
        img.style.borderRadius = '12px';
        return;
      }
      img.style.left = `${endLeft}px`;
      img.style.top = `${endTop}px`;
      img.style.width = `${end.w}px`;
      img.style.height = `${end.h}px`;
      img.style.borderRadius = '12px';
    });
    return () => cancelAnimationFrame(frame);
  }, [target, natural]);

  if (!target) return null;

  async function copyImage() {
    try {
      const res = await fetch(target!.src);
      const blob = await res.blob();
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]);
        return;
      }
    } catch {
      /* fall through */
    }
    try {
      await navigator.clipboard?.writeText(target!.src);
    } catch {
      /* ignore */
    }
  }

  function downloadImage() {
    const a = document.createElement('a');
    a.href = target!.src;
    a.download = target!.name || 'image.png';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <div className={`ob-lightbox${open ? ' open' : ''}`} role="dialog" aria-modal="true" aria-label="Image">
      <button type="button" className="ob-lightbox-scrim" aria-label="Close" onClick={onClose} />
      <div className="ob-lightbox-stage">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          className="ob-lightbox-img"
          src={target.src}
          alt={target.name || 'Attachment'}
          draggable={false}
          onLoad={(e) => {
            const el = e.currentTarget;
            setNatural({ w: el.naturalWidth || 1, h: el.naturalHeight || 1 });
          }}
        />
      </div>
      <div className="ob-lightbox-actions">
        <button type="button" className="ob-lightbox-pill" onClick={() => void copyImage()}>
          <IconCopy size={15} />
          Copy
        </button>
        <button type="button" className="ob-lightbox-pill" onClick={downloadImage}>
          <IconDownload size={15} />
          Download
        </button>
        <button type="button" className="ob-lightbox-pill" onClick={onClose}>
          <IconClose size={15} />
          Close
        </button>
      </div>
    </div>
  );
}
