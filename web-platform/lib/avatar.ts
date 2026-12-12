import type { Color, PieceSymbol } from "chess.js";
import { pieceSrc } from "@/lib/pieces";

/** Background colors for preset avatars. The index is stored, not the hex. */
export const AVATAR_COLORS = [
  "#dcdcdc",
  "#f2c14e",
  "#f78154",
  "#4d9078",
  "#5fa8d3",
  "#b497d6",
  "#e5989b",
  "#8d99ae",
] as const;

export const AVATAR_PIECES = [
  "wK",
  "wQ",
  "wR",
  "wB",
  "wN",
  "wP",
  "bK",
  "bQ",
  "bR",
  "bB",
  "bN",
  "bP",
] as const;
export type AvatarPiece = (typeof AVATAR_PIECES)[number];

export interface PresetAvatar {
  piece: AvatarPiece;
  color: number;
}

// Stored in user.image: null = default avatar, "piece:wN:3" = preset.
const PRESET_RE = /^piece:([wb][KQRBNP]):([0-9])$/;

export const encodePreset = ({ piece, color }: PresetAvatar) =>
  `piece:${piece}:${color}`;

export function parseAvatar(value: unknown): PresetAvatar | null {
  if (typeof value !== "string") return null;
  const match = PRESET_RE.exec(value);
  if (!match) return null;
  const color = Number(match[2]);
  if (color >= AVATAR_COLORS.length) return null;
  return { piece: match[1] as AvatarPiece, color };
}

/** null (default avatar) or a valid preset. Anything else is rejected. */
export function isValidAvatarValue(value: unknown): value is string | null {
  return value === null || parseAvatar(value) !== null;
}

/** Same user id always gets the same default avatar. */
export function defaultAvatar(userId: string): PresetAvatar {
  let hash = 5381;
  for (let i = 0; i < userId.length; i += 1) {
    hash = ((hash * 33) ^ userId.charCodeAt(i)) >>> 0;
  }
  return {
    piece: AVATAR_PIECES[hash % AVATAR_PIECES.length],
    color: Math.floor(hash / AVATAR_PIECES.length) % AVATAR_COLORS.length,
  };
}

export function resolveAvatar(user: { id: string; image?: string | null }) {
  const preset = parseAvatar(user.image) ?? defaultAvatar(user.id);
  const type = preset.piece[1].toLowerCase() as PieceSymbol;
  return {
    src: pieceSrc(preset.piece[0] as Color, type),
    background: AVATAR_COLORS[preset.color],
  };
}
