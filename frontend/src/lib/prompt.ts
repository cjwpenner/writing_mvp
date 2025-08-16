// src/lib/prompt.ts
export function buildUserPrompt(params: {
  manuscriptTail: string;
  contextPack: string;
  instruction: string;
}): string {
  const { manuscriptTail, contextPack, instruction } = params;

  return `
<MANUSCRIPT_TAIL>
${(manuscriptTail || "").trim()}
</MANUSCRIPT_TAIL>

<CONTEXT_PACK>
${(contextPack || "").trim()}
</CONTEXT_PACK>

${(instruction || "").trim()}
`.trim();
}