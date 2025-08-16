import { useState } from "react";
import type { DocMeta } from "../lib/api";

type Props = {
  docs: DocMeta[];
  setDocs: (d: DocMeta[]) => void;
  selected: string[];
  setSelected: (s: string[]) => void;
  onUpload: (files: File[]) => Promise<DocMeta[]>;
};

export default function DocUploader({
  docs,
  setDocs,
  selected,
  setSelected,
  onUpload,
}: Props) {
  const [pending, setPending] = useState<File[]>([]);

  async function handleUpload() {
    if (!pending.length) { alert("Pick one or more files first."); return; }
    const res = await onUpload(pending);
    setDocs(res);
    setSelected(res.map((d) => d.id));
  }

  return (
    <div>
      <input
        type="file"
        multiple
        onChange={(e) => setPending(Array.from(e.target.files || []))}
      />
      <button onClick={handleUpload}>Ingest</button>
      <ul>
        {docs.map((d) => (
          <li key={d.id}>
            <label>
              <input
                type="checkbox"
                checked={selected.includes(d.id)}
                onChange={(e) => {
                  if (e.target.checked) setSelected([...selected, d.id]);
                  else setSelected(selected.filter((x) => x !== d.id));
                }}
              />{" "}
              {d.name} ({d.chars} chars)
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
