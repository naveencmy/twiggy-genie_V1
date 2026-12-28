"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Globe,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Utensils,
  X,
} from "lucide-react";
import type {
  Cart,
  ChatMessage,
  Dish,
  SuggestedPrompt,
  ToolTrace,
  UserProfile,
} from "@/lib/types";
import { MenuItemCard } from "@/components/ui/menu-item-card";
import AITextLoading from "@/components/ui/ai-text-loading";
import { PromptSuggestions } from "@/components/ui/fancy-prompt-suggestions";
import { sanitizeAssistantText } from "@/lib/sanitize";

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface ChatPaneProps {
  messages: ChatMessage[];
  suggestedPrompts: SuggestedPrompt[];
  isLoadingPrompts: boolean;
  isStreaming: boolean;
  user: UserProfile | null;
  cart: Cart | null;
  pendingDishId: string | null;
  onSendMessage: (text: string) => void;
  onStopStreaming: () => void;
  onRetryMessage: (messageId: string) => void;
  onAddDish: (dish: Dish) => void;
  onUpdateDishQty: (dishId: string, nextQty: number) => void;
  onOpenProfile: () => void;
}

const VOICE_LANGUAGES = [
  { code: "en-IN", label: "EN" },
  { code: "ta-IN", label: "தமிழ்" },
  { code: "hi-IN", label: "हिन्दी" },
] as const;

function formatLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getHumanPillLabel(trace: ToolTrace): string {
  const raw = trace.summary.trim();
  // Ensure no snake_case tool names leak into default view
  if (raw.includes(trace.toolName) || /[a-z]+_[a-z]+/.test(raw)) {
    const out = trace.sanitizedOutput ?? {};
    const matched = Array.isArray(out.matchedAllergens)
      ? (out.matchedAllergens as string[])
      : [];
    if (trace.status === "blocked") {
      return matched.length > 0
        ? `Blocked for your safety · ${formatLabel(matched[0])} allergy`
        : "Blocked by your dietary safety guardrail";
    }
    if (trace.status === "running") {
      return "Checking kitchens & safety filters…";
    }
    return "Verified against your dietary profile";
  }
  return raw;
}

function ToolTracePill({ trace }: { trace: ToolTrace }) {
  const [expanded, setExpanded] = useState(false);
  const [showTechTrace, setShowTechTrace] = useState(false);
  const [copied, setCopied] = useState(false);

  const isBlocked = trace.status === "blocked" || trace.status === "error";
  const isRunning = trace.status === "running";

  const pillClasses = isBlocked
    ? "border-rose-200 bg-rose-50/70 text-[#B91C1C]"
    : isRunning
      ? "border-[#EA580C]/30 bg-[#FFF7ED] text-[#C2410C]"
      : "border-[#15803D]/25 bg-[#F0FDF4]/80 text-[#15803D]";

  const input = trace.sanitizedInput ?? {};
  const output = trace.sanitizedOutput ?? {};

  const dishName = typeof input.dishName === "string" ? input.dishName : null;
  const city = typeof input.city === "string" ? input.city : null;
  const userDiet = typeof input.userDiet === "string" ? input.userDiet : typeof input.diet === "string" ? input.diet : null;
  const dishVegType = typeof input.dishVegType === "string" ? input.dishVegType : null;
  const matchedAllergens = Array.isArray(output.matchedAllergens)
    ? output.matchedAllergens.filter((x): x is string => typeof x === "string")
    : [];
  const excludedAllergens = Array.isArray(input.excludedAllergens)
    ? input.excludedAllergens.filter((x): x is string => typeof x === "string")
    : [];
  const dietConflict = typeof output.dietConflict === "string" ? output.dietConflict : null;
  const actionTaken =
    typeof output.actionTaken === "string"
      ? output.actionTaken
      : isBlocked
        ? "Prevented from adding to your cart"
        : typeof output.matchCount === "number"
          ? `Verified ${output.matchCount} safe options for your profile`
          : "Safety check completed";

  const technicalPayload = {
    tool: trace.toolName,
    status: trace.status,
    ...(typeof output.statusCode === "number" ? { statusCode: output.statusCode } : {}),
    durationMs: trace.durationMs,
    sanitizedInput: trace.sanitizedInput,
    sanitizedOutput: trace.sanitizedOutput,
  };

  const handleCopyTrace = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(technicalPayload, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className={`inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-left text-[14px] font-medium transition-colors hover:brightness-97 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] ${pillClasses}`}
      >
        {isRunning ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
        ) : isBlocked ? (
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span className="truncate">{getHumanPillLabel(trace)}</span>
        {typeof trace.durationMs === "number" && (
          <span className="rounded-full bg-white/75 px-2 py-0.5 font-mono text-xs text-[#57534E] tabular-nums">
            {trace.durationMs} ms
          </span>
        )}
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
            expanded ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            className="overflow-hidden"
          >
            <div
              className={`mt-2 rounded-2xl border p-4 shadow-2xs ${
                isBlocked
                  ? "border-rose-200 bg-rose-50/50"
                  : "border-[#E7E5E4] bg-white"
              }`}
            >
              <div className="mb-3 flex items-center justify-between border-b border-[#E7E5E4]/80 pb-2.5">
                <div className="flex items-center gap-2">
                  {isBlocked ? (
                    <ShieldAlert className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                  )}
                  <span className="text-[15px] font-semibold text-[#1C1917]">
                    {isBlocked ? "Safety Check Summary" : "Dietary Verification Summary"}
                  </span>
                </div>
                {typeof trace.durationMs === "number" && (
                  <span className="font-mono text-xs text-[#57534E] tabular-nums">
                    {trace.durationMs} ms
                  </span>
                )}
              </div>

              {/* 3 Clean Human-Readable Rows */}
              <dl className="divide-y divide-[#E7E5E4]/80 text-[14px]">
                {/* Row 1: Item Checked / Scope */}
                <div className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="font-medium text-[#57534E]">
                    {dishName ? "Item Checked" : "Search Scope"}
                  </dt>
                  <dd className="font-semibold text-[#1C1917]">
                    {dishName
                      ? dishName
                      : [city, userDiet ? `${formatLabel(userDiet)} profile` : null]
                          .filter(Boolean)
                          .join(" · ") || "Active menu"}
                  </dd>
                </div>

                {/* Row 2: Conflict Found / Filters Applied */}
                <div className="flex flex-col gap-1.5 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="font-medium text-[#57534E]">
                    {isBlocked ? "Conflict Found" : "Safety Filters"}
                  </dt>
                  <dd className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                    {isBlocked ? (
                      <>
                        {matchedAllergens.map((allergen) => (
                          <span
                            key={allergen}
                            className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-[#B91C1C]"
                          >
                            Contains {formatLabel(allergen)}
                          </span>
                        ))}
                        {(dietConflict || (dishVegType && userDiet && dishVegType !== userDiet)) && (
                          <span className="inline-flex items-center rounded-full bg-rose-100/80 px-2.5 py-0.5 text-xs font-medium text-[#B91C1C]">
                            {dietConflict
                              ? formatLabel(dietConflict)
                              : `${formatLabel(dishVegType ?? "")} (conflicts with ${formatLabel(userDiet ?? "")})`}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        {userDiet && (
                          <span className="inline-flex items-center rounded-full bg-[#F0FDF4] px-2.5 py-0.5 text-xs font-semibold text-[#15803D]">
                            {formatLabel(userDiet)} Only
                          </span>
                        )}
                        {excludedAllergens.map((allergen) => (
                          <span
                            key={allergen}
                            className="inline-flex items-center rounded-full bg-[#FAF8F5] px-2.5 py-0.5 text-xs font-medium text-[#57534E] ring-1 ring-[#E7E5E4]"
                          >
                            No {formatLabel(allergen)}
                          </span>
                        ))}
                      </>
                    )}
                  </dd>
                </div>

                {/* Row 3: Action Taken */}
                <div className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="font-medium text-[#57534E]">Action Taken</dt>
                  <dd className="inline-flex items-center gap-1.5 font-medium text-[#15803D]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{actionTaken}</span>
                  </dd>
                </div>
              </dl>

              {/* Evaluator / Developer Mode Progressive Disclosure */}
              <div className="mt-2 flex justify-end border-t border-[#E7E5E4]/80 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTechTrace((prev) => !prev)}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#57534E] transition-colors hover:bg-white hover:text-[#1C1917]"
                >
                  <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{showTechTrace ? "Hide technical trace" : "View technical trace </>"}</span>
                </button>
              </div>

              <AnimatePresence initial={false}>
                {showTechTrace && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.18 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-2 rounded-xl border border-[#E7E5E4] bg-[#FAF8F5] p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                          MCP Technical Trace
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyTrace}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-white px-2 py-1 font-mono text-[11px] font-medium text-[#1C1917] ring-1 ring-[#E7E5E4] hover:bg-[#FAF8F5]"
                        >
                          {copied ? (
                            <>
                              <Check className="h-3 w-3 text-[#15803D]" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>Copy JSON</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-[#1C1917]">
                        {JSON.stringify(technicalPayload, null, 2)}
                      </pre>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function buildQuickChips(city: string): SuggestedPrompt[] {
  const safeCity = city.trim() || "Bengaluru";
  return [
    {
      id: "qc_veg",
      label: "Safe veg under ₹300",
      prompt: `Find safe veg dishes in ${safeCity} under ₹300`,
    },
    {
      id: "qc_peanut",
      label: "Peanut-free dinner",
      prompt: `Show me a peanut-free dinner option in ${safeCity}`,
    },
    {
      id: "qc_tiffin",
      label: "South Indian breakfast",
      prompt: `Find South Indian dosa or idli options in ${safeCity}`,
    },
    {
      id: "qc_track",
      label: "Track active order",
      prompt: "Track my active order",
    },
    {
      id: "qc_diet",
      label: "Update diet preferences",
      prompt: "__OPEN_PROFILE__",
    },
  ];
}

function ToolStepsDisclosure({ traces }: { traces: ToolTrace[] }) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || traces.length === 0) return null;

  const hasBlocked = traces.some((t) => t.status === "blocked" || t.status === "error");
  const isRunning = traces.some((t) => t.status === "running");
  const label = isRunning
    ? "Checking kitchens..."
    : hasBlocked
      ? "Safety check applied"
      : `Checked ${traces.length} ${traces.length === 1 ? "step" : "steps"}`;

  return (
    <div className="w-full">
      <div className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E4] bg-white/90 px-3 py-1 text-xs font-medium text-[#57534E]">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="inline-flex cursor-pointer items-center gap-1.5 hover:text-[#1C1917]"
        >
          {isRunning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#EA580C]" aria-hidden="true" />
          ) : hasBlocked ? (
            <ShieldAlert className="h-3.5 w-3.5 text-[#DC2626]" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
          )}
          <span>{label}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss step summary"
          className="ml-1 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[#57534E]/70 hover:bg-[#FAF8F5] hover:text-[#1C1917]"
        >
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="mt-2 space-y-2 overflow-hidden"
          >
            {traces.map((trace) => (
              <ToolTracePill key={trace.id} trace={trace} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function FormattedCopy({ text }: { text: string }) {
  const safeText = sanitizeAssistantText(text);
  // Lightweight inline bold formatting without dangerouslySetInnerHTML
  const segments = safeText.split(/(\*\*[^*]+\*\*)/g);
  return (
    <p className="whitespace-pre-wrap text-base leading-relaxed text-[#1C1917]">
      {segments.map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={i} className="font-semibold text-[#1C1917]">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </p>
  );
}

export function ChatPane({
  messages,
  suggestedPrompts,
  isStreaming,
  user,
  cart,
  pendingDishId,
  onSendMessage,
  onStopStreaming,
  onRetryMessage,
  onAddDish,
  onUpdateDishQty,
  onOpenProfile,
}: ChatPaneProps) {
  const [input, setInput] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [voiceLangIdx, setVoiceLangIdx] = useState(0);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput("");
    setVoiceNotice(null);
    onSendMessage(trimmed);
  };

  const toggleVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRecognitionCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setVoiceNotice("Voice input isn't supported in this browser. You can type your craving below.");
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = VOICE_LANGUAGES[voiceLangIdx].code;
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i][0]?.transcript ?? "";
      }
      setInput(transcript.trim());
    };
    recognition.onerror = () => {
      setIsListening(false);
      setVoiceNotice("Could not capture audio. Please check microphone permissions.");
    };
    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setVoiceNotice(null);
    setIsListening(true);
    recognition.start();
  };

  const cycleVoiceLang = () => {
    setVoiceLangIdx((prev) => (prev + 1) % VOICE_LANGUAGES.length);
  };

  const getCartQty = (dishId: string) =>
    cart?.items.find((item) => item.dishId === dishId)?.quantity ?? 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Scrollable Conversation Area */}
      <div className="editorial-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        {messages.length === 0 ? (
          <div className="flex max-w-xl flex-col items-start justify-center py-6 text-left sm:py-10">
            <Image
              src="/brand/mascot.jpg"
              alt="Twiggy Genie mascot"
              width={56}
              height={56}
              unoptimized
              className="h-14 w-14 rounded-2xl border border-[#E7E5E4] object-cover shadow-xs"
            />

            <h1 className="mt-4 text-3xl font-bold tracking-tight text-[#1C1917] sm:text-4xl">
              {user
                ? `What are you craving in ${user.city}, ${user.name.split(" ")[0]}?`
                : "What sounds delicious today?"}
            </h1>
            <p className="mt-2.5 max-w-xl text-base leading-relaxed text-[#57534E]">
              Every recommendation is automatically checked against your dietary preference and
              allergies before it reaches your plate.
            </p>

            {/* Quick Diet Profile Summary */}
            {user && (
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#15803D]/25 bg-[#F0FDF4] px-3 py-1.5 text-sm font-medium text-[#15803D]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{user.diet.toUpperCase()} Safety Active</span>
                </span>
                {user.allergens.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E4] bg-white px-3 py-1.5 text-sm font-medium text-[#1C1917]">
                    No {user.allergens.join(", ")}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="inline-flex min-h-12 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold text-[#EA580C] hover:bg-[#EA580C]/8"
                >
                  Edit preferences
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                {msg.role === "user" ? (
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm border border-[#E7E5E4] bg-[#F3EFE8] px-4 py-3 text-base leading-relaxed text-[#1C1917] shadow-2xs sm:max-w-[75%]">
                    {msg.content}
                  </div>
                ) : (
                  <div className="flex w-full flex-col gap-3">
                    {/* Assistant Text or Transient AITextLoading */}
                    {msg.content ? (
                      <div className="rounded-2xl rounded-tl-sm border border-[#E7E5E4] bg-white px-4 py-3.5 shadow-2xs">
                        <FormattedCopy text={msg.content} />
                      </div>
                    ) : msg.isStreaming ? (
                      <div className="flex items-center gap-3 py-1">
                        <Image
                          src="/genie-loading.gif"
                          alt="Twiggy Genie is preparing your response"
                          width={56}
                          height={36}
                          unoptimized
                          className="h-9 w-14 shrink-0 rounded-xl bg-[#FAF8F5] object-contain"
                        />
                        <AITextLoading
                          texts={[
                            "Checking kitchens...",
                            "Verifying allergies...",
                            "Preparing your plate...",
                          ]}
                        />
                      </div>
                    ) : null}

                    {/* Clean Animated Retry State */}
                    {msg.error && (
                      <div
                        role="status"
                        className="flex items-center justify-between gap-3 py-1"
                      >
                        <div className="flex items-center gap-3">
                          <Image
                            src="/brand/loading-genie.webp"
                            alt="Twiggy Genie reconnecting"
                            width={64}
                            height={40}
                            unoptimized
                            className="h-10 w-16 shrink-0 rounded-xl bg-[#1C1917] object-contain p-1"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#1C1917]">
                              Reconnecting to Twiggy Genie…
                            </p>
                            <p className="text-xs text-[#57534E]">{msg.error.message}</p>
                          </div>
                        </div>
                        {msg.error.recoverable && (
                          <button
                            type="button"
                            onClick={() => onRetryMessage(msg.id)}
                            className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#FAF8F5] px-3.5 text-xs font-semibold text-[#1C1917] ring-1 ring-[#E7E5E4] transition-colors hover:bg-[#FFF7ED] hover:text-[#EA580C]"
                          >
                            <RefreshCw className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden="true" />
                            <span>Retry</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Inline Menu Item Cards Grid (deduplicated by restaurant + normalized dish name) */}
                    {msg.dishes && msg.dishes.length > 0 && (
                      <div className="mt-1 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {msg.dishes
                          .filter((dish, idx, arr) => {
                            const key = `${dish.restaurantId}:${dish.name.trim().toLowerCase()}`;
                            return (
                              arr.findIndex(
                                (other) =>
                                  `${other.restaurantId}:${other.name.trim().toLowerCase()}` === key
                              ) === idx
                            );
                          })
                          .map((dish) => {
                          const qty = getCartQty(dish.id);
                          const matchedAllergen = dish.allergens.find((a) =>
                            user?.allergens.includes(a)
                          );
                          const dietBlocked =
                            (user?.diet === "veg" && dish.vegType !== "veg") ||
                            (user?.diet === "jain" && !dish.jainFriendly) ||
                            (user?.diet === "vegan" &&
                              (dish.vegType !== "veg" || dish.allergens.includes("dairy"))) ||
                            (user?.diet === "eggetarian" && dish.vegType === "nonveg");
                          const isBlocked = Boolean(matchedAllergen || dietBlocked);
                          const blockReason = matchedAllergen
                            ? `Contains ${formatLabel(matchedAllergen)} (blocked by your profile)`
                            : dietBlocked
                              ? `Conflicts with your ${formatLabel(user?.diet ?? "")} profile`
                              : undefined;

                          return (
                            <MenuItemCard
                              key={dish.id}
                              id={dish.id}
                              name={dish.name}
                              restaurant={dish.restaurantName ?? "Partner Kitchen"}
                              price={dish.price}
                              originalPrice={dish.originalPrice}
                              portion={dish.portion ?? "Serves 1"}
                              prepTime={`${dish.prepMinutes}–${dish.prepMinutes + 8} mins`}
                              imageUrl={dish.imageUrl ?? ""}
                              slug={dish.slug}
                              imageKey={dish.imageKey}
                              category={dish.category}
                              proteinG={dish.proteinG}
                              calories={dish.calories}
                              isVeg={dish.vegType === "veg"}
                              allergens={dish.allergens}
                              isBlocked={isBlocked}
                              blockReason={blockReason}
                              quantity={qty}
                              budgetLimit={user?.budgetPerMeal}
                              spiceLevel={dish.spiceLevel}
                              userAllergens={user?.allergens}
                              isBusy={pendingDishId === dish.id}
                              onQuantityChange={(_id, nextQty) => {
                                if (qty === 0 && nextQty === 1) {
                                  onAddDish(dish);
                                } else {
                                  onUpdateDishQty(dish.id, nextQty);
                                }
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Morphing Prompt Bar (Keyboard-Safe) */}
      <div className="shrink-0 border-t border-[#E7E5E4]/80 bg-[#FAF8F5]/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-md sm:px-6">
        <div className="mx-auto max-w-3xl space-y-2">
          {/* Single Bottom-Only Two-Row PromptSuggestions Bar */}
          <PromptSuggestions
            suggestions={
              suggestedPrompts.length > 0
                ? suggestedPrompts
                : buildQuickChips(user?.city ?? "Bengaluru")
            }
            visible={!isStreaming}
            disabled={isStreaming}
            sound={false}
            onSelect={(prompt) => {
              if (prompt === "__OPEN_PROFILE__") {
                onOpenProfile();
                return;
              }
              onSendMessage(prompt);
            }}
          />

          {voiceNotice && (
            <p className="mb-2 flex items-center gap-1.5 text-sm text-[#57534E]" role="status">
              <Utensils className="h-4 w-4 text-[#EA580C]" aria-hidden="true" />
              <span>{voiceNotice}</span>
            </p>
          )}

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-1.5 rounded-full border border-[#E7E5E4] bg-white p-1.5 shadow-sm transition-all focus-within:border-[#EA580C] focus-within:ring-4 focus-within:ring-[#EA580C]/12"
          >
            {/* Voice Language Toggle */}
            <button
              type="button"
              onClick={cycleVoiceLang}
              title="Switch voice input language"
              aria-label={`Voice language: ${VOICE_LANGUAGES[voiceLangIdx].label}. Tap to switch`}
              className="hidden min-h-12 cursor-pointer items-center gap-1 rounded-full px-3 text-xs font-semibold text-[#57534E] transition-colors hover:bg-[#FAF8F5] hover:text-[#1C1917] sm:inline-flex"
            >
              <Globe className="h-4 w-4" aria-hidden="true" />
              <span>{VOICE_LANGUAGES[voiceLangIdx].label}</span>
            </button>

            {/* Voice Input Button */}
            <button
              type="button"
              onClick={toggleVoiceInput}
              aria-label={isListening ? "Stop voice input" : "Start voice input"}
              aria-pressed={isListening}
              className={`flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                isListening
                  ? "bg-[#FFF7ED] text-[#EA580C]"
                  : "text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#1C1917]"
              }`}
            >
              {isListening ? (
                <div className="flex items-center gap-0.5" aria-hidden="true">
                  {[0, 1, 2].map((bar) => (
                    <motion.span
                      key={bar}
                      animate={{ height: ["8px", "18px", "8px"] }}
                      transition={{
                        repeat: Infinity,
                        duration: 0.7,
                        delay: bar * 0.15,
                      }}
                      className="w-1 rounded-full bg-[#EA580C]"
                    />
                  ))}
                  <MicOff className="sr-only" />
                </div>
              ) : (
                <Mic className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={
                isListening
                  ? `Listening (${VOICE_LANGUAGES[voiceLangIdx].label})…`
                  : "Ask for dosas, Jain curries, or spice levels…"
              }
              aria-label="Ask Twiggy Genie for food recommendations"
              className="min-w-0 flex-1 bg-transparent px-2 text-base text-[#1C1917] placeholder:text-[#57534E]/75 focus:outline-none"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                aria-label="Stop generating"
                className="inline-flex h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#1C1917] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1C1917]/90"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send message"
                className="inline-flex h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#EA580C] px-4 text-sm font-semibold text-white shadow-xs transition-all hover:bg-[#C2410C] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[#E7E5E4] disabled:text-[#57534E]"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
