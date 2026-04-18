import { prisma } from "../db/prisma";
import { env } from "../config/env";
import { prestoGet } from "../config/presto";
import { AppError } from "../utils/errors";

type Rule = { type: string; match: string };

function parseRules(raw: string): Rule[] {
  if (!raw?.trim()) return [];
  try {
    const data = JSON.parse(raw);
    if (Array.isArray(data)) return data as Rule[];
  } catch {}
  return [];
}

function detectType(name: string, rules: Rule[]): string {
  const n = (name || "").toLowerCase();

  for (const r of rules) {
    try {
      const re = new RegExp(r.match, "i");
      if (re.test(n)) return r.type;
    } catch {}
  }

  if (/шайб|основ|base|эспрессо|американо|капучино|латте|раф|чай|кофе|кукис|печенье/.test(n)) return "base";
  if (/топп|соус|нутел|cream|крем|джем|начинк|сироп/.test(n)) return "topping";
  if (/украш|крошк|маршм|посып|decor|упаковк/.test(n)) return "decor";
  return "other";
}

function normalizeRows(resp: any): any[] {
  if (Array.isArray(resp?.nomenclatures)) return resp.nomenclatures;
  if (Array.isArray(resp?.items)) return resp.items;
  if (Array.isArray(resp?.data)) return resp.data;
  if (Array.isArray(resp?.result)) return resp.result;
  if (Array.isArray(resp)) return resp;
  return [];
}

function toStoredImage(url: string | null): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/")) return url;
  return "/" + url;
}

export class MenuService {
  async syncMenu() {
    if (!env.presto.pointId) {
      throw new AppError("PRESTO_POINT_ID is not set", 500);
    }

    const rules = parseRules(env.componentRulesRaw);

    // ВАЖНО: грузим ПОЛНЫЙ КАТАЛОГ без priceListId и без фильтров
    const catalogResp: any = await prestoGet("/retail/v2/nomenclature/list", {
      pointId: env.presto.pointId,
      pageSize: 1000
    });

    const rows: any[] = normalizeRows(catalogResp);

    if (!Array.isArray(rows) || rows.length === 0) {
      throw new AppError("Catalog mode returned empty", 500, catalogResp);
    }

    const snap = await prisma.menuSnapshot.create({
      data: {
        pointId: env.presto.pointId,
        priceListId: 0,
        title: "Catalog current",
        raw: {
          mode: "catalog-no-pricelist",
          count: rows.length
        } as any
      }
    });

    const items = rows
      .filter((r: any) => r && r.name)
      .map((r: any) => ({
        snapshotId: snap.id,
        prestoId: typeof r.id === "number" ? r.id : null,
        nomNumber: typeof r.nomNumber === "string" ? r.nomNumber : null,
        externalId: typeof r.externalId === "string" ? r.externalId : null,
        hierarchicalId: typeof r.hierarchicalId === "number" ? r.hierarchicalId : null,
        name: String(r.name),
        type: detectType(String(r.name), rules),
        cost: typeof r.cost === "number" ? Math.round(r.cost) : null,
        imageUrl: toStoredImage(Array.isArray(r.images) && r.images[0] ? String(r.images[0]) : null),
        raw: r
      }));

    await prisma.menuItem.createMany({ data: items });

    return {
      snapshotId: snap.id,
      pointId: snap.pointId,
      priceListId: snap.priceListId,
      title: snap.title,
      count: items.length,
      mode: "catalog-no-pricelist"
    };
  }

  async getActiveMenuForUI() {
    const snap = await prisma.menuSnapshot.findFirst({
      orderBy: { createdAt: "desc" },
      include: { items: true }
    });

    if (!snap) {
      throw new AppError("Menu not synced yet. Call /admin/sync-menu first.", 400);
    }

    const groups: Record<string, any[]> = { base: [], topping: [], decor: [], other: [] };

    const parentMap = new Map<number, { title: string; order: number }>();
    const sectionsMap = new Map<string, { title: string; order: number; items: any[] }>();

    for (const it of snap.items) {
      const raw = it.raw as any;
      const isParent = !!raw?.isParent;
      const hId = raw?.hierarchicalId;
      const idx = typeof raw?.indexNumber === "number" ? raw.indexNumber : 999999;

      if (isParent && typeof hId === "number") {
        parentMap.set(hId, { title: it.name, order: idx });
      }
    }

    for (const it of snap.items) {
      const raw = it.raw as any;
      const isParent = !!raw?.isParent;
      if (isParent) continue;

      const uiItem = {
        id: it.id,
        name: it.name,
        type: it.type,
        cost: it.cost,
        imageUrl: it.imageUrl ? `/presto-image?u=${encodeURIComponent(it.imageUrl)}` : null,
        order: typeof raw?.indexNumber === "number" ? raw.indexNumber : 999999
      };

      (groups[it.type] ||= []).push(uiItem);

      const parentId = raw?.hierarchicalParent;
      let sectionTitle = "Без раздела";
      let sectionOrder = 999999;

      if (typeof parentId === "number" && parentMap.has(parentId)) {
        const p = parentMap.get(parentId)!;
        sectionTitle = p.title;
        sectionOrder = p.order;
      }

      if (!sectionsMap.has(sectionTitle)) {
        sectionsMap.set(sectionTitle, {
          title: sectionTitle,
          order: sectionOrder,
          items: []
        });
      }

      sectionsMap.get(sectionTitle)!.items.push(uiItem);
    }

    const sortByItemOrder = (a: any, b: any) => {
      const ao = typeof a.order === "number" ? a.order : 999999;
      const bo = typeof b.order === "number" ? b.order : 999999;
      if (ao !== bo) return ao - bo;
      return String(a.name).localeCompare(String(b.name), "ru");
    };

    for (const k of Object.keys(groups)) {
      groups[k].sort(sortByItemOrder);
    }

    const sections = Array.from(sectionsMap.values())
      .map((s) => ({
        title: s.title,
        order: s.order,
        items: s.items.sort(sortByItemOrder).map(({ order, ...rest }) => rest)
      }))
      .sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        return String(a.title).localeCompare(String(b.title), "ru");
      })
      .map(({ order, ...rest }) => rest);

    return {
      ok: true,
      snapshot: {
        id: snap.id,
        createdAt: snap.createdAt,
        pointId: snap.pointId,
        priceListId: snap.priceListId,
        title: snap.title
      },
      sections,
      groups: {
        base: groups.base.map(({ order, ...rest }) => rest),
        topping: groups.topping.map(({ order, ...rest }) => rest),
        decor: groups.decor.map(({ order, ...rest }) => rest),
        other: groups.other.map(({ order, ...rest }) => rest)
      }
    };
  }
}
