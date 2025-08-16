import "dotenv/config";
import express from "express";
import cors from "cors";
import { postContinue } from "./routes/continue.js";

const app = express();
app.use(cors()); // open in dev; lock down later if you enjoy pain-free security reviews
app.use(express.json({ limit: "1mb" }));

app.post("/api/continue", postContinue);

const port = process.env.PORT || 8787;
app.listen(port, () => {
  console.log(`Backend listening on http://localhost:${port}`);
});