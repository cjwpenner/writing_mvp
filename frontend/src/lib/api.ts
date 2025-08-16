// src/lib/api.ts
import { buildUserPrompt } from "./prompt";

export type ContinuePayload = {
  model: string;
  temperature: number;
  max_tokens: number;
  system_prompt: string;
  user_prompt: string; // already compiled via buildUserPrompt
  // Optional: keep non-prompt data only for logging/analytics
  metadata?: {
    selected_doc_ids?: string[];
    scene_hint?: string;
    manuscript_length?: number;
  };
};

export type ContextPreview = {
  model: string;
  temperature: number;
  max_tokens: number;
  system_prompt: string;
  user_prompt: string; // EXACTLY what we’ll send to the model
  diagnostics?: {
    manuscript_tail?: string;
    context_pack?: string;
  };
};

/**
 * Stream a continuation from the backend. The prompt is compiled on the client.
 */
export async function continueStream(params: {
  model: string;
  temperature: number;
  max_tokens: number;
  system_prompt: string;

  // raw parts used to build the user prompt
  manuscriptTail: string;
  contextPack: string;
  instruction: string;

  // optional extra metadata for logs
  metadata?: ContinuePayload["metadata"];

  // token handler
  onToken: (t: string) => void;
}): Promise<void> {
  const {
    model,
    temperature,
    max_tokens,
    system_prompt,
    manuscriptTail,
    contextPack,
    instruction,
    metadata,
    onToken,
  } = params;

  const user_prompt = buildUserPrompt({ manuscriptTail, contextPack, instruction });

  // Safety: cheap fingerprint to catch double-injection bugs before we waste tokens
  const fp = manuscriptTail.slice(0, 40);
  if (fp) {
    const re = new RegExp(fp.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    const count = (user_prompt.match(re) || []).length;
    if (count !== 1) {
      console.warn(`Expected manuscript tail once, found ${count} times`);
    }
  }

  const body: ContinuePayload = {
    model,
    temperature,
    max_tokens,
    system_prompt,
    user_prompt,
    ...(metadata ? { metadata } : {}),
  };

  const res = await fetch("/api/continue", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok || !res.body) {
    const text = await safeText(res);
    throw new Error(`continueStream failed: ${res.status} ${res.statusText} ${text ? `— ${text}` : ""}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    onToken(decoder.decode(value, { stream: true }));
  }
}

/**
 * Build the same prompt string used for /continue and return it for UI display.
 * This guarantees the preview matches reality.
 */
export async function getContextPreview(params: {
  model: string;
  temperature: number;
  max_tokens: number;
  system_prompt: string;

  manuscriptTail: string;
  contextPack: string;
  instruction: string;
}): Promise<ContextPreview> {
  const {
    model,
    temperature,
    max_tokens,
    system_prompt,
    manuscriptTail,
    contextPack,
    instruction,
  } = params;

  const user_prompt = buildUserPrompt({ manuscriptTail, contextPack, instruction });

  return {
    model,
    temperature,
    max_tokens,
    system_prompt,
    user_prompt,
    diagnostics: {
      manuscript_tail: manuscriptTail,
      context_pack: contextPack,
    },
  };
}

// Small helper to avoid throwing on double-read of error bodies
async function safeText(res: Response): Promise<string | null> {
  try {
    return await res.text();
  } catch {
    return null;
  }
}
