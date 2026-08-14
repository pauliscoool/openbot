/** No git remote is configured in this checkout; default public issues URL. */
export const OPENBOT_FEEDBACK_URL = 'https://github.com/openbot/openbot/issues/new';

export function openExternal(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer');
}
