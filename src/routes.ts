import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Router } from "express";
import { z } from "zod";
import { MenuService } from "./services/menu.service";
import { OrdersService } from "./services/orders.service";
import { AppError } from "./utils/errors";
import { prestoDownloadImage } from "./config/presto";

export const routes = Router();

const menu = new MenuService();
const orders = new OrdersService();

const CACHE_DIR = path.resolve(process.cwd(), ".cache", "presto-images");
fs.mkdirSync(CACHE_DIR, { recursive: true });

function svgPlaceholder() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640">
    <rect width="100%" height="100%" fill="#10131a"/>
  </svg>`;
}

function getCachePath(u: string) {
  const hash = crypto.createHash("sha1").update(u).digest("hex");
  return path.join(CACHE_DIR, `${hash}.bin`);
}

routes.get("/health", (_req, res) => res.json({ ok: true }));

routes.get("/menu/active", async (_req, res, next) => {
  try {
    const data = await menu.getActiveMenuForUI();
    res.json(data);
  } catch (e) { next(e); }
});

routes.get("/presto-image", async (req, res) => {
  const u = String(req.query.u || "");
  if (!u) {
    res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
    res.status(200).send(svgPlaceholder());
    return;
  }

  const cachePath = getCachePath(u);

  try {
    if (fs.existsSync(cachePath)) {
      const data = fs.readFileSync(cachePath);
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.end(data);
      return;
    }

    let p = u;

    if (/^https?:\/\//i.test(p)) {
      const parsed = new URL(p);
      p = parsed.pathname + parsed.search;
    } else if (!p.startsWith("/")) {
      p = "/" + p;
    }

    const file = await prestoDownloadImage(p);

    fs.writeFileSync(cachePath, file.data);

    res.setHeader("Content-Type", file.contentType || "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.end(file.data);
  } catch (e: any) {
    console.warn("[image-fallback]", e?.message || e);
    res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
    res.status(200).send(svgPlaceholder());
  }
});

const createOrderSchema = z.object({
  donor: z.object({
    phone: z.string().min(3),
    name: z.string().optional(),
    tg: z.string().optional()
  }),
  recipient: z.object({
    phone: z.string().optional(),
    name: z.string().optional()
  }).optional(),
  gift_message: z.string().optional(),
  items: z.array(z.object({
    menu_item_id: z.string().uuid(),
    qty: z.number().int().positive()
  })).min(1)
});

routes.post("/orders", async (req, res, next) => {
  try {
    const dto = createOrderSchema.parse(req.body);
    const out = await orders.create(dto as any);
    res.json({ ok: true, ...out });
  } catch (e) { next(e); }
});

routes.post("/orders/:id/send-to-presto", async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    if (!id) throw new AppError("id is required", 400);
    const out = await orders.sendToPresto(id);
    res.json({ ok: true, ...out });
  } catch (e) { next(e); }
});

routes.get("/qr/:token", async (req, res, next) => {
  try {
    const token = String(req.params.token || "");
    if (!token) throw new AppError("Token is required", 400);
    const order = await orders.resolveByQrToken(token);
    res.json({ ok: true, order });
  } catch (e) { next(e); }
});

routes.post("/admin/sync-menu", async (_req, res, next) => {
  try {
    const r = await menu.syncMenu();
    res.json({ ok: true, ...r });
  } catch (e) { next(e); }
});
