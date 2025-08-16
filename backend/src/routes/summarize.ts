// backend/src/routes/summarize.ts
import type { Request, Response } from "express";

export async function postSummarize(req: Request, res: Response) {
  try {
    const {
      model,
      system_prompt,
      manuscript,
      temperature = 0.2,
      max_tokens = 600,
    } = req.body ?? {};

    if (!model) return res.status(400).json({ error: "missing_model" });
    if (!system_prompt) return res.status(400).json({ error: "missing_system_prompt" });
    if (!manuscript) return res.status(400).json({ error: "missing_manuscript" });

    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({ error: "OPENAI_API_KEY_not_set" });
    }

    const base = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
    const endpoint = `${base}/chat/completions`;

    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        ...(process.env.OPENAI_ORG ? { "OpenAI-Organization": process.env.OPENAI_ORG } : {}),
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens,
        stream: false,
        messages: [
          { role: "system", content: system_prompt },
          // Keep it simple: user content is the whole manuscript
          { role: "user", content: manuscript },
        ],
      }),
    });

    if (!upstream.ok) {
      const text = await upstream.text().catch(() => "");
      return res
        .status(upstream.status || 502)
        .json({ error: "upstream_error", status: upstream.status, statusText: upstream.statusText, body: text });
    }

    const json = await upstream.json();
    const summary: string =
      json?.choices?.[0]?.message?.content ??
      "";

    res.json({ summary });
  } catch (err) {
    console.error("Summarize handler crashed:", err);
    res.status(500).json({ error: "handler_crashed", detail: String(err) });
  }
}
