/** Local rail preferences (pin / unread / hide) keyed by user id when available. */

export type RailPrefs = {
  pinned: string[];
  unread: string[];
  hidden: string[];
};

const EMPTY: RailPrefs = { pinned: [], unread: [], hidden: [] };

function storageKey(userId: string | null | undefined): string {
  return `openbot.railPrefs.${userId || 'local'}`;
}

export function readRailPrefs(userId: string | null | undefined): RailPrefs {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return { ...EMPTY, pinned: [], unread: [], hidden: [] };
    const parsed = JSON.parse(raw) as Partial<RailPrefs>;
    return {
      pinned: Array.isArray(parsed.pinned) ? parsed.pinned.map(String) : [],
      unread: Array.isArray(parsed.unread) ? parsed.unread.map(String) : [],
      hidden: Array.isArray(parsed.hidden) ? parsed.hidden.map(String) : [],
    };
  } catch {
    return { pinned: [], unread: [], hidden: [] };
  }
}

export function writeRailPrefs(userId: string | null | undefined, prefs: RailPrefs) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

export function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export function setPinned(list: string[], id: string, pin: boolean): string[] {
  const without = list.filter((x) => x !== id);
  return pin ? [id, ...without] : without;
}
