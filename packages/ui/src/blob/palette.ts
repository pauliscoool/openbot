export const BLOB_SHAPES = [
  'circle',
  'oval',
  'squircle',
  'pill',
  'triangle',
  'pebble',
  'cloud',
  'droplet',
] as const;

export type BlobShape = (typeof BLOB_SHAPES)[number];

export const BLOB_SWATCHES = [
  { name: 'violet', hex: '#8B5CF6' },
  { name: 'indigo', hex: '#6366F1' },
  { name: 'blue', hex: '#3B82F6' },
  { name: 'cyan', hex: '#22D3EE' },
  { name: 'teal', hex: '#14B8A6' },
  { name: 'green', hex: '#22C55E' },
  { name: 'lime', hex: '#84CC16' },
  { name: 'yellow', hex: '#EAB308' },
  { name: 'orange', hex: '#F97316' },
  { name: 'red', hex: '#EF4444' },
  { name: 'pink', hex: '#EC4899' },
  { name: 'slate', hex: '#94A3B8' },
] as const;

export type BlobSwatchName = (typeof BLOB_SWATCHES)[number]['name'];

export const BLOB_SIZES = {
  xs: 20,
  sm: 28,
  md: 48,
  lg: 88,
  xl: 112,
} as const;

export type BlobSize = keyof typeof BLOB_SIZES;

export type BlobEyes = 'dashes' | 'dots';

export type BlobAvatar = {
  kind: 'blob';
  shape: BlobShape;
  eyes?: BlobEyes;
};

export const DEFAULT_BOT_AVATAR: BlobAvatar = { kind: 'blob', shape: 'cloud', eyes: 'dashes' };
export const DEFAULT_BOT_ACCENT = '#8B5CF6';
/** App brand mark (installer / splash / favicon / login shell) — not the agent swatch palette. */
export const OPENBOT_BRAND_COLOR = '#7C3AED';
export const DEFAULT_PROFILE_AVATAR: BlobAvatar = { kind: 'blob', shape: 'pebble', eyes: 'dashes' };
export const DEFAULT_PROFILE_ACCENT = '#F97316';

export function contrastInk(hex: string): string {
  const raw = hex.replace('#', '');
  const n = parseInt(raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw, 16);
  if (Number.isNaN(n)) return '#1a1a1a';
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return l > 0.55 ? '#1a1a1a' : '#f5f5f5';
}

/** Map retired shape ids onto the current set (e.g. heart → droplet). */
function normalizeShape(shape: string): BlobShape | null {
  if (shape === 'heart') return 'droplet';
  if ((BLOB_SHAPES as readonly string[]).includes(shape)) return shape as BlobShape;
  return null;
}

export function parseBlobAvatar(raw: string | null | undefined): BlobAvatar {
  if (!raw) return { ...DEFAULT_BOT_AVATAR };
  try {
    const parsed = JSON.parse(raw) as Partial<BlobAvatar>;
    const shape = parsed.shape ? normalizeShape(parsed.shape) : null;
    if (parsed.kind === 'blob' && shape) {
      return {
        kind: 'blob',
        shape,
        eyes: parsed.eyes === 'dots' ? 'dots' : 'dashes',
      };
    }
  } catch {
    /* stored as a URL or letter — fall through */
  }
  return { ...DEFAULT_BOT_AVATAR };
}

export function serializeBlobAvatar(avatar: BlobAvatar): string {
  return JSON.stringify({ kind: 'blob', shape: avatar.shape, eyes: avatar.eyes ?? 'dashes' });
}

export function randomBlob(): { avatar: BlobAvatar; accent: string } {
  const shape = BLOB_SHAPES[Math.floor(Math.random() * BLOB_SHAPES.length)] ?? 'cloud';
  const swatch = BLOB_SWATCHES[Math.floor(Math.random() * BLOB_SWATCHES.length)] ?? BLOB_SWATCHES[0];
  return {
    avatar: { kind: 'blob', shape, eyes: 'dashes' },
    accent: swatch.hex,
  };
}
