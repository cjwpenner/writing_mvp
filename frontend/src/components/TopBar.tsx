//import React from "react";

type Props = {
  model: string;
  setModel: (v: string) => void;
  temperature: number;
  setTemperature: (v: number) => void;
  maxTokens: number;
  setMaxTokens: (v: number) => void;
  onGenerate: () => void;
  onSummarize: () => void;
  onReset: () => void;          // <-- add this
};

export default function TopBar(p: Props) {
  return (
    <div
      style={{
        display: "flex",
        gap: 12,
        alignItems: "center",
        padding: 8,
        borderBottom: "1px solid #eee",
        flexWrap: "wrap",
      }}
    >
      <select value={p.model} onChange={(e) => p.setModel(e.target.value)}>
        <option value="gpt-4o-mini">gpt-4o-mini (budget)</option>
        <option value="gpt-4.1">gpt-4.1</option>
        <option value="gpt-4.5">gpt-4.5</option>
        <option value="gpt-5-2025-08-07">gpt-5-2025-08-07</option>
      </select>

      <label>
        Temp{" "}
        <input
          type="range"
          min={0}
          max={1.5}
          step={0.05}
          value={p.temperature}
          onChange={(e) => p.setTemperature(parseFloat(e.target.value))}
        />{" "}
        {p.temperature.toFixed(2)}
      </label>

      <label>
        Max tokens{" "}
        <input
          type="number"
          min={256}
          max={8192}
          step={32}
          value={p.maxTokens}
          onChange={(e) => p.setMaxTokens(parseInt(e.target.value || "0", 10))}
          style={{ width: 90 }}
        />
      </label>

      <button onClick={p.onGenerate}>✨ Generate</button>
      <button onClick={p.onSummarize}>🧭 Summarize</button>

      <div style={{ flex: 1 }} /> {/* spacer to push reset to the right */}

      <button onClick={p.onReset} title="Clear docs, story bible, and manuscript">
        🗑️ New Session
      </button>
    </div>
  );
}
