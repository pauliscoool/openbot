'use client';

import { Blob, DEFAULT_PROFILE_ACCENT, DEFAULT_PROFILE_AVATAR } from '@openbot/ui';
import { OPENBOT_FEEDBACK_URL, openExternal } from '@/lib/links';
import { IconChevronUp, IconGear, IconHelp, IconInfo, IconLogout, IconMegaphone } from './icons';
import type { Me } from './types';

export function ProfileMenu(props: {
  me: Me | null;
  open: boolean;
  collapsed?: boolean;
  onToggle: () => void;
  onSettings: () => void;
  onAbout: () => void;
  onHelp: () => void;
  onLogout: () => void;
}) {
  const name = props.me?.name || 'Account';
  return (
    <div className="ob-rail-foot" style={props.collapsed ? { borderTop: 'none', padding: 0, margin: 0 } : undefined}>
      {props.open ? (
        <div className="ob-menu ob-no-drag" onClick={(e) => e.stopPropagation()}>
          <div className="ob-usage">
            <span>Weekly usage</span>
            <div className="ob-usage-bar" title="Local desktop — no cloud quota">
              <span />
            </div>
            <span>Local</span>
          </div>
          <button type="button" onClick={props.onSettings}>
            <IconGear /> Settings
          </button>
          <button type="button" onClick={props.onAbout}>
            <IconInfo /> About
          </button>
          <button type="button" onClick={props.onHelp}>
            <IconHelp /> Help
          </button>
          <button type="button" onClick={() => openExternal(OPENBOT_FEEDBACK_URL)}>
            <IconMegaphone /> Send feedback
          </button>
          <button type="button" onClick={props.onLogout}>
            <IconLogout /> Log out
          </button>
        </div>
      ) : null}
      <button
        type="button"
        className={`ob-profile ob-no-drag${props.open ? ' open' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          props.onToggle();
        }}
        style={props.collapsed ? { justifyContent: 'center', padding: 6 } : undefined}
        title={name}
      >
        {props.me?.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="ob-pfp" src={props.me.image} alt="" />
        ) : (
          <Blob
            shape={DEFAULT_PROFILE_AVATAR.shape}
            color={DEFAULT_PROFILE_ACCENT}
            size={28}
            title={name}
            animate={false}
          />
        )}
        {props.collapsed ? null : (
          <>
            <span className="ob-profile-name">{name}</span>
            <IconChevronUp />
          </>
        )}
      </button>
    </div>
  );
}
