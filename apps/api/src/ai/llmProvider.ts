/**
 * Multi-provider OpenAI-compatible LLM adapter with ordered failover:
 *   1. Primary: Groq (GROQ_BASE_URL, GROQ_FAST_MODEL / GROQ_MODEL)
 *   2. Secondary Fallback: Cloudflare Workers AI Gateway (if configured & not in cooldown)
 *
 * Implements per-provider HTTP 429 cooldown tracking and redacted error logging.
 */

export type ProviderId = "groq" | "cloudflare";
export type ModelTier = "fast" | "synthesis";

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmCompletionOptions {
  tier: ModelTier;
  messages: LlmMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}

export interface LlmCompletionResult {
  provider: ProviderId;
  model: string;
  content: string;
  promptTokens: number;
  completionTokens: number;
}

const DEFAULT_COOLDOWN_MS = 60_000;
const DISABLED_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const providerCooldownUntil = new Map<ProviderId, number>();
let loggedCloudflare404 = false;

export function setProviderCooldown(provider: ProviderId, durationMs = DEFAULT_COOLDOWN_MS): void {
  providerCooldownUntil.set(provider, Date.now() + durationMs);
}

export function clearProviderCooldowns(): void {
  providerCooldownUntil.clear();
}

export function isProviderInCooldown(provider: ProviderId): boolean {
  const until = providerCooldownUntil.get(provider);
  if (!until) return false;
  if (Date.now() >= until) {
    providerCooldownUntil.delete(provider);
    return false;
  }
  return true;
}

function redactErrorText(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/gsk_[A-Za-z0-9]+/g, "gsk_[REDACTED]")
    .slice(0, 300);
}

interface ProviderConfig {
  id: ProviderId;
  endpoint: string;
  model: string;
  headers: Record<string, string>;
}

function getOrderedProviders(tier: ModelTier): ProviderConfig[] {
  const providers: ProviderConfig[] = [];

  const groqKey = process.env.GROQ_API_KEY?.trim();
  const groqBase = (process.env.GROQ_BASE_URL?.trim() || "https://api.groq.com/openai/v1").replace(
    /\/$/,
    ""
  );
  if (groqKey) {
    const model =
      tier === "fast"
        ? process.env.GROQ_FAST_MODEL?.trim() || "openai/gpt-oss-20b"
        : process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
    providers.push({
      id: "groq",
      endpoint: `${groqBase}/chat/completions`,
      model,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${groqKey}`,
      },
    });
  }

  const rawCfGatewayUrl = process.env.CLOUDFLARE_AI_GATEWAY_URL?.trim().replace(/\/$/, "");
  const cfToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (rawCfGatewayUrl && cfToken) {
    const cfEndpoint = rawCfGatewayUrl.endsWith("/chat/completions")
      ? rawCfGatewayUrl
      : rawCfGatewayUrl.endsWith("/compat")
        ? `${rawCfGatewayUrl}/chat/completions`
        : `${rawCfGatewayUrl}/compat/chat/completions`;
    providers.push({
      id: "cloudflare",
      endpoint: cfEndpoint,
      model: process.env.CLOUDFLARE_MODEL?.trim() || "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfToken}`,
        "cf-aig-authorization": `Bearer ${cfToken}`,
        "cf-aig-gateway-id": "twiggy-genie",
      },
    });
  }

  return providers;
}

export async function completeWithFailover(
  options: LlmCompletionOptions
): Promise<LlmCompletionResult> {
  const providers = getOrderedProviders(options.tier);
  if (providers.length === 0) {
    throw new Error("NO_LLM_PROVIDER_CONFIGURED");
  }

  let lastErrorCode = "LLM_UNAVAILABLE";

  for (const provider of providers) {
    if (isProviderInCooldown(provider.id)) {
      continue;
    }

    const body: Record<string, unknown> = {
      model: provider.model,
      messages: options.messages,
      temperature: options.temperature ?? 0.2,
      max_tokens: options.maxTokens ?? 1024,
    };

    if (options.jsonMode) {
      body.response_format = { type: "json_object" };
    }

    try {
      let response = await fetch(provider.endpoint, {
        method: "POST",
        headers: provider.headers,
        body: JSON.stringify(body),
      });

      // Reasoning models (e.g. openai/gpt-oss-120b) can return 400 json_validate_failed
      // if response_format=json_object is strict; retry once without response_format.
      if (response.status === 400 && options.jsonMode) {
        const errPreview = await response.text().catch(() => "");
        if (errPreview.includes("json_validate_failed")) {
          delete body.response_format;
          response = await fetch(provider.endpoint, {
            method: "POST",
            headers: provider.headers,
            body: JSON.stringify(body),
          });
        } else {
          const errBody = redactErrorText(errPreview);
          console.warn(
            `[llmProvider] ${provider.id} HTTP 400 (${provider.model}): ${errBody}`
          );
          lastErrorCode = "HTTP_400";
          continue;
        }
      }

      if (response.status === 429) {
        const retryAfter = Number(response.headers.get("retry-after") ?? "60");
        const cooldownMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : DEFAULT_COOLDOWN_MS;
        setProviderCooldown(provider.id, cooldownMs);
        console.warn(
          `[llmProvider] ${provider.id} returned 429 (cooldown ${Math.round(cooldownMs / 1000)}s)`
        );
        lastErrorCode = "RATE_LIMITED";
        continue;
      }

      if (!response.ok) {
        const errBody = redactErrorText(await response.text().catch(() => ""));
        if (provider.id === "cloudflare" && response.status === 404) {
          setProviderCooldown("cloudflare", DISABLED_COOLDOWN_MS);
          if (!loggedCloudflare404) {
            loggedCloudflare404 = true;
            console.warn(
              `[llmProvider] Disabling Cloudflare fallback (404 at ${provider.endpoint})`
            );
          }
          lastErrorCode = "HTTP_404";
          continue;
        }
        // Cloudflare 10,000-neuron exhaustion / 4006 quota error
        if (errBody.includes("4006") || errBody.toLowerCase().includes("quota")) {
          setProviderCooldown(provider.id, DEFAULT_COOLDOWN_MS);
        }
        console.warn(
          `[llmProvider] ${provider.id} HTTP ${response.status} (${provider.model}): ${errBody}`
        );
        lastErrorCode = `HTTP_${response.status}`;
        continue;
      }

      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
        result?: { response?: string };
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };

      const content =
        json.choices?.[0]?.message?.content ??
        json.result?.response ??
        "";

      if (!content.trim()) {
        lastErrorCode = "EMPTY_RESPONSE";
        continue;
      }

      return {
        provider: provider.id,
        model: provider.model,
        content: content.trim(),
        promptTokens: json.usage?.prompt_tokens ?? 0,
        completionTokens: json.usage?.completion_tokens ?? 0,
      };
    } catch (err) {
      const msg = err instanceof Error ? redactErrorText(err.message) : "Network error";
      console.warn(`[llmProvider] ${provider.id} request failed: ${msg}`);
      lastErrorCode = "NETWORK_ERROR";
    }
  }

  throw new Error(lastErrorCode);
}
