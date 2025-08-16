// src/components/Editor.tsx
import { useEffect } from "react";
import { EditorContent, useEditor, type Editor as TiptapEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

type Props = {
  initial?: string;                    // optional initial content (plain text)
  onReady?: (editor: TiptapEditor) => void; // gives parent access to the editor instance
};

export default function Editor({ initial = "", onReady }: Props) {
  const editor = useEditor({
    extensions: [StarterKit],
    // initialize as simple HTML paragraph; avoid constant setContent loops
    content: initial ? `<p>${escapeHtml(initial)}</p>` : "<p></p>",
  });

  useEffect(() => {
    if (editor && onReady) onReady(editor);
  }, [editor, onReady]);

  if (!editor) return null;

  return (
    <div style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12, minHeight: 300 }}>
      <EditorContent editor={editor} />
    </div>
  );
}

// very small helper to render plaintext safely as HTML once
function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;")
    .replaceAll("\n", "<br/>");
}
