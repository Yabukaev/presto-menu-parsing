import crypto from "crypto";
import QRCode from "qrcode";
import { v4 as uuidv4 } from "uuid";
import { prisma } from "../db/prisma";
import { env } from "../config/env";
import { prestoPost } from "../config/presto";
import { AppError } from "../utils/errors";

function randomCode(prefix = "MAMB", len = 6): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = prefix + "-";
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function makePromoV2(promo: string): string {
  const sig = crypto
    .createHmac("sha256", env.promoV2Secret || "change_me")
    .update(promo)
    .digest("base64url")
    .slice(0, 10);

  return `v2_${Buffer.from(promo).toString("base64url")}.${sig}`;
}

function normalizePhone(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");

  if (digits.length === 11 && digits.startsWith("8")) {
    return "+7" + digits.slice(1);
  }
  if (digits.length === 11 && digits.startsWith("7")) {
    return "+" + digits;
  }
  if (digits.length === 10 && digits.startsWith("9")) {
    return "+7" + digits;
  }

  return "+79990000000";
}

function formatMoscowDateTime(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(date);

  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

function safeJson(x: any): any {
  try { return JSON.parse(JSON.stringify(x)); } catch { return null; }
}

export class OrdersService {
  async create(dto: any) {
    const latestMenu = await prisma.menuSnapshot.findFirst({
      orderBy: { createdAt: "desc" }
    });

    if (!latestMenu) {
      throw new AppError("Menu not synced yet. Call /admin/sync-menu first.", 400);
    }

    const ids = dto.items.map((x: any) => String(x.menu_item_id));
    const menuItems = await prisma.menuItem.findMany({
      where: {
        id: { in: ids },
        snapshotId: latestMenu.id
      }
    });

    const byId = new Map(menuItems.map(x => [x.id, x]));

    for (const row of dto.items) {
      if (!byId.has(String(row.menu_item_id))) {
        throw new AppError(`Menu item not found in active snapshot: ${row.menu_item_id}`, 400);
      }
    }

    const promoCode = randomCode("MAMB", 6);
    const promoV2 = makePromoV2(promoCode);
    const qrToken = uuidv4();

    let totalCost = 0;
    const orderItemsData = dto.items.map((row: any) => {
      const mi = byId.get(String(row.menu_item_id))!;
      const qty = Number(row.qty);
      const cost = typeof mi.cost === "number" ? mi.cost : 0;
      totalCost += cost * qty;

      return {
        menuItemId: mi.id,
        qty,
        costSnapshot: typeof mi.cost === "number" ? mi.cost : null,
        nameSnapshot: mi.name,
        typeSnapshot: mi.type
      };
    });

    const order = await prisma.order.create({
      data: {
        donorPhone: normalizePhone(dto?.donor?.phone),
        donorName: dto?.donor?.name || null,
        donorTg: dto?.donor?.tg || null,

        recipientPhone: normalizePhone(dto?.recipient?.phone || dto?.donor?.phone),
        recipientName: dto?.recipient?.name || null,
        giftMessage: dto?.gift_message || null,

        promoCode,
        promoV2,
        qrToken,
        totalCost,

        pointId: latestMenu.pointId,
        priceListId: latestMenu.priceListId,
        menuSnapshotId: latestMenu.id,

        items: {
          create: orderItemsData
        }
      },
      include: {
        items: true
      }
    });

    const qrUrl = `${env.qrBaseUrl.replace(/\/$/, "")}/qr/${order.qrToken}`;
    const qr = await QRCode.toDataURL(qrUrl);

    return { order, qr };
  }

  async sendToPresto(id: string) {
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            menuItem: true
          }
        }
      }
    });

    if (!order) throw new AppError("Order not found", 404);
    if (!order.items.length) throw new AppError("Order has no items", 400);

    const pointId = order.pointId || env.presto.pointId;
    const priceListId = order.priceListId || env.presto.priceListId;

    if (!pointId) throw new AppError("PRESTO_POINT_ID is not set", 500);
    if (!priceListId) throw new AppError("PRESTO_PRICE_LIST_ID is not set", 500);

    const nomenclatures = order.items.map((it) => {
      if (!it.menuItem.prestoId) {
        throw new AppError(`Menu item ${it.menuItemId} has no prestoId`, 400);
      }
      return {
        id: it.menuItem.prestoId,
        count: it.qty,
        priceListId: Number(priceListId),
        hierarchicalId: it.menuItem.hierarchicalId || undefined,
        nomNumber: it.menuItem.nomNumber || undefined,
        externalId: it.menuItem.externalId || undefined,
        name: it.nameSnapshot || it.menuItem.name || undefined,
        cost: typeof it.costSnapshot === "number" ? it.costSnapshot : undefined
      };
    });

    const customerPhone = normalizePhone(order.recipientPhone || order.donorPhone);
    const customerName = order.recipientName || order.donorName || "Гость";

    const commentParts = [
      `MAMB SANTA`,
      `PROMO=${order.promoCode}`,
      `PROMO_V2=${order.promoV2}`
    ];

    if (order.recipientName) commentParts.push(`TO=${order.recipientName}`);
    if (order.recipientPhone) commentParts.push(`TO_PHONE=${normalizePhone(order.recipientPhone)}`);
    if (order.giftMessage) commentParts.push(`MSG=${order.giftMessage}`);

    const payload = {
      product: "delivery",
      pointId,
      priceListId,
      datetime: formatMoscowDateTime(),
      comment: commentParts.join(" | "),
      promocodeV2: order.promoV2,
      customer: {
        externalId: uuidv4(),
        name: customerName,
        phone: customerPhone,
        skipSavingCustomer: true
      },
      nomenclatures,
      delivery: {
        isPickup: true,
        paymentType: env.presto.paymentType || "cash"
      }
    };

    try {
      const resp: any = await prestoPost("/retail/order/create", payload);

      const prestoExternalId =
        resp?.externalId ||
        resp?.id ||
        resp?.orderId ||
        resp?.result?.externalId ||
        resp?.result?.id ||
        null;

      const updated = await prisma.order.update({
        where: { id: order.id },
        data: {
          status: "SENT_TO_PRESTO",
          prestoExternalId: prestoExternalId ? String(prestoExternalId) : null,
          prestoRaw: safeJson(resp)
        }
      });

      return { updated, presto: resp };
    } catch (e: any) {
      const upstream =
        e?.response?.data ||
        e?.response?.statusText ||
        e?.message ||
        "Presto error";

      throw new AppError("Presto order/create failed", 500, {
        upstream: safeJson(upstream),
        payload: safeJson(payload)
      });
    }
  }

  async resolveByQrToken(token: string) {
    const order = await prisma.order.findUnique({
      where: { qrToken: token },
      include: {
        items: {
          include: {
            menuItem: true
          }
        }
      }
    });

    if (!order) throw new AppError("Order not found", 404);
    return order;
  }
}

