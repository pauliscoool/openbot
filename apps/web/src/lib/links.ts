/** Public feedback / new-issue URL for this repository. */
export const OPENBOT_FEEDBACK_URL = 'https://github.com/pauliscoool/openbot/issues/new';

export function openExternal(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer');
}
