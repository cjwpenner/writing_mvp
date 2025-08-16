// src/lib/api.ts
import { buildUserPrompt } from "./prompt";

// Loose type so the rest of your code compiles even if DocMeta shape evolves
export type DocMeta = { id: string; name?: string; [k: string]: any };

export type ContinuePayload = {
  model: string;
  temperature: number;
  max_tokens: number;
  system_prompt: string;
  user_prompt: string; // compiled via buildUserPrompt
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
  user_prompt: string; // EXACTLY what we send to the model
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

  manuscriptTail?: string; // now optional for runtime safety
  contextPack?: string;
  instruction?: string;

  metadata?: ContinuePayload["metadata"];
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

  // Coerce everything to strings so buildUserPrompt and the fingerprint don’t explode
  const mt = (manuscriptTail ?? "").toString();
  const cp = (contextPack ?? "").toString();
  const instr = (instruction ?? "").toString();

  const user_prompt = buildUserPrompt({ manuscriptTail: mt, contextPack: cp, instruction: instr });

  // Cheap fingerprint to catch accidental double-injection (only if we actually have a tail)
  if (mt.length >= 20) {
    const sig = mt.slice(0, 120).replace(/\s+/g, " ").trim().toLowerCase();
    const hay = user_prompt.replace(/\s+/g, " ").toLowerCase();
    const first = hay.indexOf(sig);
    if (first === -1) {
      console.warn("Expected manuscript tail once, found 0 times");
    } else {
      const second = hay.indexOf(sig, first + sig.length);
      if (second !== -1) {
        console.warn("Expected manuscript tail once, found multiple times");
      }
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
 * Build the exact prompt string we’ll send to the model and return it for UI display.
 */
  export async function getContextPreview(params: {
    model: string;
    temperature: number;
    max_tokens: number;
    system_prompt: string;
    manuscriptTail?: string;
    contextPack?: string;
    instruction?: string;
  }): Promise<ContextPreview> {
    const mt = (params.manuscriptTail ?? "").toString();
    const cp = (params.contextPack ?? "").toString();
    const instr = (params.instruction ?? "").toString();

    const user_prompt = buildUserPrompt({ manuscriptTail: mt, contextPack: cp, instruction: instr });

    return {
      model: params.model,
      temperature: params.temperature,
      max_tokens: params.max_tokens,
      system_prompt: params.system_prompt,
      user_prompt,
      diagnostics: { manuscript_tail: mt, context_pack: cp },
    };
  }

/* --------------------------- legacy helpers (stubs) --------------------------- */
/* These keep your imports happy. If you have backend routes for them, they’ll work.
   If not, they fail gracefully instead of face-planting the whole app.            */

/**
 * Upload and index documents. Expects a backend route at POST /api/ingest that
 * returns either { docs: DocMeta[] } or an array of DocMeta.
 */
export async function ingestDocs(files: File[], opts?: { source?: string }): Promise<DocMeta[]> {
  try {
    const fd = new FormData();
    files.forEach(f => fd.append("files", f, f.name));
    if (opts?.source) fd.append("source", opts.source);

    const r = await fetch("/api/ingest", { method: "POST", body: fd });
    if (!r.ok) throw new Error(await r.text().catch(() => r.statusText));

    const data = await r.json();
    return Array.isArray(data) ? (data as DocMeta[]) : (data.docs ?? []);
  } catch (err) {
    console.warn("ingestDocs failed or /api/ingest not implemented:", err);
    // Return empty so UI components can no-op without crashing
    return [];
  }
}

/**
 * Summarize an entire manuscript. Expects POST /api/summarize to return { summary }
 * or a string body. If the route doesn’t exist, returns "".
 */
export async function summarizeManuscript(params: {
  model: string;
  system_prompt: string;
  manuscript: string;
  temperature?: number;
  max_tokens?: number;
}): Promise<string> {
  try {
    const r = await fetch("/api/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    if (!r.ok) throw new Error(await r.text().catch(() => r.statusText));
    const data = await r.json().catch(() => null);
    if (typeof data === "string") return data;
    return data?.summary ?? "";
  } catch (err) {
    console.warn("summarizeManuscript failed or /api/summarize not implemented:", err);
    return "";
  }
}

/**
 * Reset session/server state. Expects POST /api/reset. Safe to ignore failures.
 */
export async function resetAll(): Promise<void> {
  try {
    await fetch("/api/reset", { method: "POST" });
  } catch {
    /* ignore */
  }
}

/* --------------------------------- utilities -------------------------------- */
async function safeText(res: Response): Promise<string | null> {
  try {
    return await res.text();
  } catch {
    return null;
  }
}
