// src/App.tsx
import { useRef, useState, useEffect } from "react";
import TopBar from "./components/TopBar";
import Editor from "./components/Editor";
import Notes from "./components/Notes";
import DocUploader from "./components/DocUploader";
import StoryBible from "./components/StoryBible";
import ContextInspector from "./components/ContextInspector";
import {
  ingestDocs,
  continueStream,
  summarizeManuscript,
  getContextPreview,
  resetAll,
} from "./lib/api";
import type { DocMeta } from "./lib/api";
import type { Editor as TiptapEditor } from "@tiptap/react";

// System prompt used for generation
const SYSTEM_PROMPT =
  "You are a co-author. The USER's manuscript text is canon and overrides all other context. Continue the story in the same voice, POV, and tense. No meta commentary; output story prose only.";

// Take the last N tokens (approx) from the full text
function computeManuscriptTail(fullText: string, approxTokens = 400): string {
  if (!fullText) return "";
  const chars = Math.max(800, approxTokens * 4); // crude 4 chars/token + minimum context
  return fullText.slice(-chars);
}

// Append streamed chunk as plain text (no HTML parsing), preserving spaces.
// - single '\n'   -> hard break
// - 2+ '\n'       -> new paragraph
function appendChunkAsText(ed: TiptapEditor, chunk: string) {
  if (!chunk) return;
  chunk = chunk.replace(/\r\n/g, "\n");

  const paras = chunk.split(/\n{2,}/); // paragraphs
  paras.forEach((para, pi) => {
    const lines = para.split("\n");
    lines.forEach((line, li) => {
      if (line.length > 0) {
        ed.chain().focus().insertContent({ type: "text", text: line }).run();
      }
      if (li < lines.length - 1) {
        ed.chain().focus().setHardBreak().run();
      }
    });
    if (pi < paras.length - 1) {
      ed.chain().focus().insertContent({ type: "paragraph" }).run();
    }
  });
}

export default function App() {
  // Controls
  const [model, setModel] = useState("gpt-4o-mini");
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(1200);

  // Notes / bible
  const [notes, setNotes] = useState("");
  const [storyBible, setStoryBible] = useState("");

  // Docs + selection
  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [selectedDocs, setSelectedDocs] = useState<string[]>([]); // not used yet, but kept for UI

  // Inspector (raw JSON string)
  const [ctxPreview, setCtxPreview] = useState("");

  // TipTap editor instance (set when <Editor> calls onReady)
  const editorRef = useRef<TiptapEditor | null>(null);

  // -------- Persist/restore (optional) --------
  // Restore notes on mount
  useEffect(() => {
    const savedNotes = localStorage.getItem("mvp.notes");
    if (savedNotes !== null) setNotes(savedNotes);
  }, []);

  // Autosave every 10s
  useEffect(() => {
    const id = setInterval(() => {
      const text = editorRef.current?.getText() ?? "";
      localStorage.setItem("mvp.manuscript", text);
      localStorage.setItem("mvp.notes", notes);
    }, 10_000);
    return () => clearInterval(id);
  }, [notes]);

  // -------- Helpers / actions --------
  async function onUpload(files: File[]) {
    const res = await ingestDocs(files);
    setDocs(res);
    setSelectedDocs(res.map((d) => d.id));
    return res;
  }

  function getManuscriptText(): string {
    return editorRef.current?.getText() ?? "";
  }

  async function onGenerate() {
    const ed = editorRef.current;
    if (!ed) {
      console.warn("[Generate] editorRef is null");
      return;
    }

    // Ensure a clean boundary before new content (optional)
    const lastChar = ed.getText().slice(-1);
    if (lastChar && !/\s/.test(lastChar)) {
      ed.chain().focus().insertContent({ type: "text", text: " " }).run();
    }

    // Build the tail and context pack
    const full = ed.getText();
    const manuscriptTail = computeManuscriptTail(full, 400);
    // You can combine notes into the context if you like; for now we keep only the story bible.
    const contextPack = storyBible;

    try {
      await continueStream({
        model,
        temperature,
        max_tokens: maxTokens,
        system_prompt: SYSTEM_PROMPT,
        manuscriptTail,
        contextPack,
        instruction: "Continue with a new scene.",
        onToken: (chunk) => appendChunkAsText(ed, chunk),
      });
    } catch (e) {
      console.error("[Generate] continueStream error:", e);
    }
  }

  async function onSummarize() {
    const manuscript = getManuscriptText();
    const summary = await summarizeManuscript({
      model,
      system_prompt:
        "Summarize the manuscript into a concise story bible with characters, relationships, locations, ongoing threads, and voice. Be factual and brief.",
      manuscript,
      temperature: 0.2,
      max_tokens: 600,
    });
    setStoryBible(summary);
  }

  async function onRefreshContext() {
    const manuscript = getManuscriptText();
    const manuscriptTail = computeManuscriptTail(manuscript, 400);
    const preview = await getContextPreview({
      model,
      temperature,
      max_tokens: maxTokens,
      system_prompt: SYSTEM_PROMPT,
      manuscriptTail,
      contextPack: storyBible,
      instruction: "Continue with a new scene.",
    });
    setCtxPreview(JSON.stringify(preview, null, 2));
  }

  // -------- UI --------
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh" }}>
      <TopBar
        model={model}
        setModel={setModel}
        temperature={temperature}
        setTemperature={setTemperature}
        maxTokens={maxTokens}
        setMaxTokens={setMaxTokens}
        onGenerate={onGenerate}
        onSummarize={onSummarize}
        onReset={async () => {
          await resetAll(); // clears DOCS + STORY_BIBLE on backend (stub-safe)
          editorRef.current?.commands.setContent("");
          setNotes("");
          setStoryBible("");
          setDocs([]);
          setSelectedDocs([]);
          setCtxPreview("");
          // also clear persisted values
          localStorage.removeItem("mvp.manuscript");
          localStorage.removeItem("mvp.notes");
        }}
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 360px",
          gap: 16,
          padding: 12,
          height: "100%",
          boxSizing: "border-box",
        }}
      >
        {/* Left column: manuscript + notes */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <Editor
            initial={localStorage.getItem("mvp.manuscript") ?? ""} // prefill saved text
            onReady={(ed) => {
              editorRef.current = ed; // store the TipTap editor instance
            }}
          />
          <Notes value={notes} onChange={setNotes} />
        </div>

        {/* Right column: docs + bible + context inspector */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <DocUploader
            docs={docs}
            setDocs={setDocs}
            selected={selectedDocs}
            setSelected={setSelectedDocs}
            onUpload={onUpload}
          />
          <StoryBible value={storyBible} onChange={setStoryBible} />
          <ContextInspector value={ctxPreview} refresh={onRefreshContext} />
        </div>
      </div>
    </div>
  );
}
