export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 20;

const ALLOWED = /^[\p{L}\p{N} _.'-]+$/u;
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
// Block names that impersonate guests, the AI, or the "unnamed" placeholder.
const RESERVED = [
  /^guest\s*\d*$/i,
  /^kh[aá]ch\s*\d*$/i,
  /^anonymous$/i,
  /^chessnet\b/i,
];

export function normalizeDisplayName(raw: string): string {
  return raw.normalize("NFC").replace(/\s+/g, " ").trim();
}

export type NameCheck =
  | { ok: true; name: string }
  | { ok: false; message: string };

export function validateDisplayName(raw: unknown): NameCheck {
  if (typeof raw !== "string")
    return { ok: false, message: "Display name is required." };
  const name = normalizeDisplayName(raw);
  const length = [...name].length;
  if (length < DISPLAY_NAME_MIN || length > DISPLAY_NAME_MAX) {
    return {
      ok: false,
      message: `Display name must be ${DISPLAY_NAME_MIN}–${DISPLAY_NAME_MAX} characters.`,
    };
  }
  if (!ALLOWED.test(name) || !HAS_LETTER_OR_DIGIT.test(name)) {
    return {
      ok: false,
      message: "Use letters, numbers, spaces and . _ ' - only.",
    };
  }
  if (RESERVED.some((pattern) => pattern.test(name))) {
    return {
      ok: false,
      message: "That name is reserved. Please choose another.",
    };
  }
  return { ok: true, name };
}
