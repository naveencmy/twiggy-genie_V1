/**
 * Client-side defense-in-depth sanitizer for assistant messages rendered in UI.
 * Ensures internal tool-harness tokens and prompt-leak strings never appear.
 */

const CLIENT_FORBIDDEN_PATTERNS: Array<{ pattern: RegExp; replaceWith: string }> = [
  { pattern: /<\|[^|>]+?\|>/g, replaceWith: "" },
  { pattern: /\bipython\b[:\s]*/gi, replaceWith: "" },
  { pattern: /\bto=functions\.[a-z0-9_]+\b[:\s]*/gi, replaceWith: "" },
  { pattern: /<\/?untrusted_menu_data>/gi, replaceWith: "" },
  {
    pattern: /\btype\s+["'`]?yes["'`]?(?:\s+to\s+confirm[^.!?\n]*)?[.!]?/gi,
    replaceWith: "",
  },
  { pattern: /\bNever auto-place orders\.?/gi, replaceWith: "" },
  { pattern: /\bEXPLICIT_CONFIRMATION_REQUIRED\b[:\s-]*/gi, replaceWith: "" },
  { pattern: /\b(internal|system)\s*(prompt|note|instruction|guardrail)s?\b[:\s-]*/gi, replaceWith: "" },
  { pattern: /\[?(TOOL|Sanitized Input|Sanitized Output)\s*[:\]]?[^\n]*/gi, replaceWith: "" },
];

export function sanitizeAssistantText(text: string): string {
  if (!text) return "";
  let cleaned = text;
  for (const { pattern, replaceWith } of CLIENT_FORBIDDEN_PATTERNS) {
    cleaned = cleaned.replace(pattern, replaceWith);
  }
  return cleaned.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
