import express from "express";
import cors from "cors";
import path from "path";
import { routes } from "./routes";
import { env } from "./config/env";
import { toAppError } from "./utils/errors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const publicDir = path.join(__dirname, "../public");
app.use("/", express.static(publicDir, { extensions: ["html"] }));

app.use(routes);

app.use((err: any, _req: any, res: any, _next: any) => {
  const e = toAppError(err);

  if (env.nodeEnv !== "production") {
    console.error("[error]", e.message, e.details ?? "");
  }

  res.status(e.status).json({
    ok: false,
    error: e.message,
    details: env.nodeEnv !== "production" ? e.details : undefined
  });
});

app.listen(env.port, () => {
  console.log(`mambl-santa-mvp listening on :${env.port}`);
});
