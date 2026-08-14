'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  IconBell,
  IconCopyId,
  IconDuplicate,
  IconEyeOff,
  IconPencil,
  IconPin,
  IconTrash,
} from './icons';

export type BotContextMenuState = {
  agentId: string;
  x: number;
  y: number;
  pinned: boolean;
  unread: boolean;
};

export function BotContextMenu(props: {
  menu: BotContextMenuState;
  onClose: () => void;
  onPin: () => void;
  onUnread: () => void;
  onEditProfile: () => void;
  onDuplicate: () => void;
  onCopyId: () => void;
  onHide: () => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: props.menu.x, top: props.menu.y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pad = 8;
    const rect = el.getBoundingClientRect();
    let left = props.menu.x;
    let top = props.menu.y;
    if (left + rect.width > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - rect.width - pad);
    if (top + rect.height > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - rect.height - pad);
    setPos({ left, top });
  }, [props.menu.x, props.menu.y, props.menu.agentId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose();
    };
    const onPointer = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) props.onClose();
    };
    const onScroll = () => props.onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointer, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [props]);

  return (
    <div
      ref={ref}
      className="ob-ctx-menu"
      style={{ left: pos.left, top: pos.top }}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button type="button" role="menuitem" onClick={props.onPin}>
        <IconPin /> {props.menu.pinned ? 'Unpin' : 'Pin'}
      </button>
      <button type="button" role="menuitem" onClick={props.onUnread}>
        <IconBell /> {props.menu.unread ? 'Mark as read' : 'Mark as unread'}
      </button>
      <div className="ob-ctx-sep" />
      <button type="button" role="menuitem" onClick={props.onEditProfile}>
        <IconPencil /> Edit profile
      </button>
      <button type="button" role="menuitem" onClick={props.onDuplicate}>
        <IconDuplicate /> Duplicate
      </button>
      <button type="button" role="menuitem" onClick={props.onCopyId}>
        <IconCopyId /> Copy bot ID
      </button>
      <div className="ob-ctx-sep" />
      <button type="button" role="menuitem" onClick={props.onHide}>
        <IconEyeOff /> Hide from sidebar
      </button>
      <button type="button" role="menuitem" className="danger" onClick={props.onDelete}>
        <IconTrash /> Delete
      </button>
    </div>
  );
}
