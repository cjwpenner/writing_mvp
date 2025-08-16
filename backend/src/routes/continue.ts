import type { Request, Response } from "express";

export async function postContinue(req: Request, res: Response) {
  const { model, temperature, max_tokens, system_prompt, user_prompt } = req.body ?? {};
  if (!model || !system_prompt || !user_prompt) {
    res.status(400).json({ error: "Missing model/system_prompt/user_prompt" });
    return;
  }
  if (!process.env.OPENAI_API_KEY) {
    res.status(500).send("OPENAI_API_KEY not set");
    return;
  }

  // Use native fetch (Node 18+). We request a streaming response.
const base = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
const endpoint = `${base}/chat/completions`;

const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${process.env.OPENAI_API_KEY!}`,
  };
  // Optional org/project headers if you use them
  if (process.env.OPENAI_ORG) headers["OpenAI-Organization"] = process.env.OPENAI_ORG;
  // if you’re using OpenRouter, you might also set Referer/Title headers here

  const upstream = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      temperature,
      max_tokens,
      stream: true,
      messages: [
        { role: "system", content: system_prompt },
        { role: "user", content: user_prompt }
      ]
    })
  });

  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text().catch(() => "");
    res.status(502).send(`Upstream error: ${upstream.status} ${upstream.statusText} ${text}`);
    return;
  }

  res.setHeader("Content-Type", "text/plain; charset=utf-8");

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    // SSE events are separated by double newlines; we can safely split on single newlines and handle partials via buffer.
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? ""; // keep the tail for next chunk

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;

      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") {
        // upstream ended; let the loop finish and close response
        continue;
      }

      try {
        const json = JSON.parse(data);
        const delta = json?.choices?.[0]?.delta?.content ?? "";
        if (delta) res.write(delta);
      } catch {
        // If OpenAI ever burps a non-JSON line, ignore it.
      }
    }
  }

  res.end();
}
