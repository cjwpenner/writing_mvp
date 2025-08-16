// backend/src/server.ts
import "dotenv/config";
import express from "express";
import cors from "cors";
import { postContinue } from "./routes/continue"; // NOTE: no .js extension when using tsx
import { postSummarize } from "./routes/summarize";

const app = express();

// Basic middleware
app.use(cors()); // fine for dev; lock down later
app.use(express.json({ limit: "1mb" }));

// Log every request so you can SEE what's hitting the server
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Health route (this was missing on your instance)
app.get("/api/healthz", (_req, res) => res.status(204).end());

// Generation route
app.post("/api/continue", postContinue);

// Summarization route
app.post("/api/summarize", postSummarize); 

// Tidy up some UI warnings
app.post("/api/reset", (_req, res) => {
  // If you ever keep in-memory stuff, clear it here.
  // e.g., docsStore.clear(); storyBible = "";
  res.status(204).end();
});

// Start server
const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || "127.0.0.1";

app.listen(port, host, () => {
  console.log(`Backend listening on http://${host}:${port}`);
});
