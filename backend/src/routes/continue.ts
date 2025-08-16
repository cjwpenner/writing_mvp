// backend/src/routes/continue.ts
import type { Request, Response } from "express";

export async function postContinue(req: Request, res: Response) {
  try {
    const { model, temperature, max_tokens, system_prompt, user_prompt } = req.body ?? {};

    if (!model) return res.status(400).json({ error: "missing_model" });
    if (!system_prompt) return res.status(400).json({ error: "missing_system_prompt" });
    if (!user_prompt) return res.status(400).json({ error: "missing_user_prompt" });

    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({ error: "OPENAI_API_KEY_not_set" });
    }

    const base = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
    const endpoint = `${base}/chat/completions`;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    };
    if (process.env.OPENAI_ORG) headers["OpenAI-Organization"] = process.env.OPENAI_ORG;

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
          { role: "user", content: user_prompt },
        ],
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const text = await upstream.text().catch(() => "");
      return res
        .status(upstream.status || 502)
        .json({ error: "upstream_error", status: upstream.status, statusText: upstream.statusText, body: text });
    }

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith("data:")) continue;
        const data = t.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const json = JSON.parse(data);
          const delta = json?.choices?.[0]?.delta?.content ?? "";
          if (delta) res.write(delta);
        } catch {
          /* ignore keep-alives */
        }
      }
    }

    res.end();
  } catch (err) {
    console.error("Handler crashed:", err);
    res.status(500).json({ error: "handler_crashed", detail: String(err) });
  }
}
