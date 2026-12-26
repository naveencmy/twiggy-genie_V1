"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface PromptSuggestionItem {
  id: string;
  label: string;
  prompt: string;
}

export interface PromptSuggestionsProps {
  suggestions: PromptSuggestionItem[];
  onSelect: (prompt: string) => void;
  visible?: boolean;
  disabled?: boolean;
  sound?: boolean;
  className?: string;
}

export function PromptSuggestions({
  suggestions,
  onSelect,
  visible = true,
  disabled = false,
  sound = false,
  className,
}: PromptSuggestionsProps) {
  const prefersReducedMotion = useReducedMotion();

  const handleSelect = (prompt: string) => {
    if (disabled) return;
    if (sound && typeof window !== "undefined" && "AudioContext" in window) {
      try {
        const ctx = new window.AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 540;
        gain.gain.value = 0.03;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);
      } catch {
        // Ignore audio context restrictions
      }
    }
    onSelect(prompt);
  };

  // Two-row staggered split: Row 1 (up to 3 prompts), Row 2 (remaining 2 shorter prompts)
  const rowOne = suggestions.slice(0, 3);
  const rowTwo = suggestions.slice(3, 5);

  const renderRow = (items: PromptSuggestionItem[], rowOffset: number) => (
    <div className="flex flex-wrap items-center gap-2">
      {items.map((item, idx) => (
        <motion.button
          key={item.id}
          type="button"
          disabled={disabled}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: 0.18,
            delay: prefersReducedMotion ? 0 : Math.min((rowOffset + idx) * 0.04, 0.2),
          }}
          onClick={() => handleSelect(item.prompt)}
          className="cursor-pointer rounded-full border border-[#E7E5E4] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1C1917] shadow-2xs transition-colors hover:border-[#EA580C]/45 hover:bg-[#FFF7ED] hover:text-[#EA580C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
        >
          {item.label}
        </motion.button>
      ))}
    </div>
  );

  return (
    <AnimatePresence initial={false}>
      {visible && suggestions.length > 0 && (
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className={cn("flex flex-col gap-1.5", className)}
        >
          {renderRow(rowOne, 0)}
          {rowTwo.length > 0 && renderRow(rowTwo, rowOne.length)}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
