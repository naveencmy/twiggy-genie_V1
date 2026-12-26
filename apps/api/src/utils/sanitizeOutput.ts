/**
 * Sanitizes assistant text before streaming over SSE or persisting/rendering,
 * stripping internal tool-harness tokens, prompt-leak fragments, and raw guardrail notes.
 */

const FORBIDDEN_PATTERNS: Array<{ pattern: RegExp; replaceWith: string }> = [
  // Llama / model special tokens (e.g. <|python_tag|>, <|eot_id|>, <|start_header_id|>...<|end_header_id|>)
  { pattern: /<\|[^|>]+?\|>/g, replaceWith: "" },
  // Internal python/tool harness markers
  { pattern: /\bipython\b[:\s]*/gi, replaceWith: "" },
  { pattern: /\bto=functions\.[a-z0-9_]+\b[:\s]*/gi, replaceWith: "" },
  // Prompt-injection / untrusted data wrapper tags
  { pattern: /<\/?untrusted_menu_data>/gi, replaceWith: "" },
  // "Type yes" / "Type 'yes' to confirm..." internal prompt-leak instructions
  {
    pattern: /\btype\s+["'`]?yes["'`]?(?:\s+to\s+confirm[^.!?\n]*)?[.!]?/gi,
    replaceWith: "",
  },
  // Internal checkout / guardrail / policy notes that should never surface to users
  { pattern: /\bNever auto-place orders\.?/gi, replaceWith: "" },
  { pattern: /\bEXPLICIT_CONFIRMATION_REQUIRED\b[:\s-]*/gi, replaceWith: "" },
  { pattern: /\b(internal|system)\s*(prompt|note|instruction|guardrail)s?\b[:\s-]*/gi, replaceWith: "" },
  { pattern: /\[?(TOOL|Sanitized Input|Sanitized Output)\s*[:\]]?[^\n]*/gi, replaceWith: "" },
  // Raw leaked JSON tool-call blocks
  {
    pattern: /```(?:json)?\s*\{[\s\S]*?"(?:confirmation_id|tool_calls|function)"[\s\S]*?\}\s*```/gi,
    replaceWith: "",
  },
];

export function sanitizeAssistantOutput(text: string): string {
  if (!text) return "";
  let cleaned = text;
  for (const { pattern, replaceWith } of FORBIDDEN_PATTERNS) {
    cleaned = cleaned.replace(pattern, replaceWith);
  }
  // Collapse excess horizontal spaces/newlines left behind by stripped fragments
  cleaned = cleaned
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s+|\s+$/g, "");
  return cleaned;
}

export function containsLeakedToolText(text: string): boolean {
  if (!text) return false;
  return (
    /\bipython\b/i.test(text) ||
    /\btype\s+["'`]?yes["'`]?/i.test(text) ||
    /<\|[^|>]+?\|>/.test(text) ||
    /<\/?untrusted_menu_data>/i.test(text) ||
    /\bEXPLICIT_CONFIRMATION_REQUIRED\b/i.test(text) ||
    /\bNever auto-place orders\b/i.test(text)
  );
}
