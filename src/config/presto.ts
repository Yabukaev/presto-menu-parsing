import axios, { AxiosInstance } from "axios";
import { env } from "./env";
import { AppError } from "../utils/errors";

type AuthState = { token: string; sid?: string; fetchedAt: number };
let auth: AuthState | null = null;

function prestoClient(timeout = 30000): AxiosInstance {
  return axios.create({
    baseURL: env.presto.apiBase,
    timeout
  });
}

async function authService(): Promise<AuthState> {
  const now = Date.now();
  if (auth && now - auth.fetchedAt < 50 * 60 * 1000) return auth;

  if (!env.presto.appId || !env.presto.appSecret || !env.presto.secretKey) {
    throw new AppError(
      "Presto keys are not set in .env (PRESTO_APP_ID / PRESTO_APP_SECRET / PRESTO_SECRET_KEY)",
      500
    );
  }

  const r = await axios.post(
    env.presto.authUrl,
    {
      app_client_id: env.presto.appId,
      app_secret: env.presto.appSecret,
      secret_key: env.presto.secretKey
    },
    {
      headers: { "Content-Type": "application/json; charset=utf-8" },
      timeout: 30000
    }
  );

  const token = r.data?.token || r.data?.access_token;
  const sid = r.data?.sid;

  if (!token) throw new AppError("Presto auth: token missing in response", 500, r.data);
  auth = { token, sid, fetchedAt: now };
  return auth;
}

export async function prestoGet<T = any>(url: string, params?: any): Promise<T> {
  const a = await authService();
  const client = prestoClient(30000);
  const headers: any = { "X-SBISAccessToken": a.token };
  if (a.sid) headers["Cookie"] = `sid=${a.sid}`;
  const r = await client.get(url, { headers, params });
  return r.data as T;
}

export async function prestoPost<T = any>(url: string, data?: any): Promise<T> {
  const a = await authService();
  const client = prestoClient(30000);
  const headers: any = {
    "X-SBISAccessToken": a.token,
    "Content-Type": "application/json"
  };
  if (a.sid) headers["Cookie"] = `sid=${a.sid}`;
  const r = await client.post(url, data, { headers });
  return r.data as T;
}

export async function prestoDownloadImage(path: string): Promise<{ data: Buffer; contentType?: string }> {
  const a = await authService();

  let finalPath = path;
  if (finalPath.startsWith("/img?")) {
    finalPath = "/retail" + finalPath;
  }
  if (!finalPath.startsWith("/retail/img?")) {
    throw new AppError("Only /retail/img paths are allowed", 400, { path: finalPath });
  }

  const client = prestoClient(60000);

  const r = await client.get(finalPath, {
    headers: {
      "X-SBISAccessToken": a.token
    },
    responseType: "arraybuffer",
    maxRedirects: 5
  });

  return {
    data: Buffer.from(r.data),
    contentType: (r.headers?.["content-type"] as string | undefined) || undefined
  };
}
