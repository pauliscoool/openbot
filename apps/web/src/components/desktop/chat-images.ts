const PREFIX = 'openbot.msgImage.';

export type ChatImage = { name: string; dataUrl: string };

export function storeChatImage(taskId: string, image: ChatImage) {
  try {
    sessionStorage.setItem(`${PREFIX}${taskId}`, JSON.stringify(image));
  } catch {
    /* quota / private mode */
  }
}

export function loadChatImage(taskId: string): ChatImage | null {
  try {
    const raw = sessionStorage.getItem(`${PREFIX}${taskId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ChatImage;
    if (!parsed?.dataUrl) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Marker appended to objectives so we know an image was attached (data stays client-side). */
export const IMAGE_ATTACH_RE = /\n\n\(Image attached: (.+)\)$/;

export function stripImageAttachNote(objective: string): string {
  return objective.replace(IMAGE_ATTACH_RE, '').trim();
}
