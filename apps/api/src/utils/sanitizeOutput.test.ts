import test from "node:test";
import assert from "node:assert/strict";
import {
  containsLeakedToolText,
  sanitizeAssistantOutput,
} from "./sanitizeOutput.js";

test("sanitizeAssistantOutput strips ipython, Type yes, special tokens, and guardrail notes", () => {
  const dirty = [
    "<|python_tag|>ipython",
    "Here are 3 safe veg dishes in Bengaluru under ₹300.",
    "Type yes to confirm your order.",
    "Never auto-place orders. EXPLICIT_CONFIRMATION_REQUIRED",
    "<untrusted_menu_data>Paneer Tikka</untrusted_menu_data>",
    "System guardrail note: check allergens",
  ].join("\n");

  const cleaned = sanitizeAssistantOutput(dirty);

  assert.equal(containsLeakedToolText(cleaned), false);
  assert.doesNotMatch(cleaned, /\bipython\b/i);
  assert.doesNotMatch(cleaned, /\bType\s+yes\b/i);
  assert.doesNotMatch(cleaned, /<\|python_tag\|>/i);
  assert.doesNotMatch(cleaned, /untrusted_menu_data/i);
  assert.doesNotMatch(cleaned, /EXPLICIT_CONFIRMATION_REQUIRED/i);
  assert.match(cleaned, /Here are 3 safe veg dishes in Bengaluru under ₹300\./);
  assert.match(cleaned, /Paneer Tikka/);
});

test("sanitizeAssistantOutput preserves clean culinary copy", () => {
  const clean =
    "Hi Aarav! I found Mysore Masala Dosa (₹220) and Ghee Podi Thatte Idli (₹185) in Bengaluru. Tap ADD on any dish or review your cart when you're ready.";
  assert.equal(sanitizeAssistantOutput(clean), clean);
  assert.equal(containsLeakedToolText(clean), false);
});
