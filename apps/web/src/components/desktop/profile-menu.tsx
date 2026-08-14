'use client';

import { Blob, DEFAULT_PROFILE_ACCENT, DEFAULT_PROFILE_AVATAR } from '@openbot/ui';
import { OPENBOT_FEEDBACK_URL, openExternal } from '@/lib/links';
import { updateActionVisible, type OpenBotUpdateStatus } from '@/lib/desktop-update';
import {
  IconChevronUp,
  IconCloudUpload,
  IconGear,
  IconHelp,
  IconInfo,
  IconLogout,
  IconMegaphone,
} from './icons';
import type { Me } from './types';

export function ProfileMenu(props: {
  me: Me | null;
  open: boolean;
  collapsed?: boolean;
  updateStatus?: OpenBotUpdateStatus;
  onToggle: () => void;
  onSettings: () => void;
  onAbout: () => void;
  onHelp: () => void;
  onLogout: () => void;
  onDownloadUpdate?: () => void;
}) {
  const name = props.me?.name || 'Account';
  const showUpdate = props.updateStatus ? updateActionVisible(props.updateStatus) : false;
  const updateTitle =
    props.updateStatus?.state === 'downloading'
      ? `Downloading update${props.updateStatus.percent != null ? ` (${props.updateStatus.percent}%)` : ''}…`
      : props.updateStatus?.version
        ? `Update ready — OpenBot ${props.updateStatus.version}`
        : 'Update ready';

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
          {showUpdate ? (
            <button
              type="button"
              onClick={() => {
                props.onDownloadUpdate?.();
              }}
            >
              <IconCloudUpload /> Download update
            </button>
          ) : null}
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
          />
        )}
        {props.collapsed ? null : (
          <>
            <span className="ob-profile-name">{name}</span>
            {showUpdate ? (
              <span
                className="ob-update-badge"
                role="button"
                tabIndex={0}
                title={updateTitle}
                aria-label={updateTitle}
                onClick={(e) => {
                  e.stopPropagation();
                  props.onDownloadUpdate?.();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    props.onDownloadUpdate?.();
                  }
                }}
              >
                <IconCloudUpload size={12} />
              </span>
            ) : null}
            <IconChevronUp />
          </>
        )}
        {props.collapsed && showUpdate ? (
          <span
            className="ob-update-badge ob-update-badge-collapsed"
            role="button"
            tabIndex={0}
            title={updateTitle}
            aria-label={updateTitle}
            onClick={(e) => {
              e.stopPropagation();
              props.onDownloadUpdate?.();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                props.onDownloadUpdate?.();
              }
            }}
          >
            <IconCloudUpload size={11} />
          </span>
        ) : null}
      </button>
    </div>
  );
}
