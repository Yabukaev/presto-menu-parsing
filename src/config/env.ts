import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(8080),

  DATABASE_URL: z.string().min(1),

  PRESTO_API_BASE: z.string().default("https://api.sbis.ru"),
  PRESTO_AUTH_URL: z.string().default("https://online.sbis.ru/oauth/service/"),
  PRESTO_APP_ID: z.string().optional(),
  PRESTO_APP_SECRET: z.string().optional(),
  PRESTO_SECRET_KEY: z.string().optional(),

  PRESTO_POINT_ID: z.coerce.number().default(0),
  PRESTO_PRICE_LIST_ID: z.coerce.number().optional(),
  PRESTO_MENU_SEARCH: z.string().optional(),
  PRESTO_MENU_ACTUAL_DATE: z.string().optional(),

  PRESTO_PAYMENT_TYPE: z.string().default("online"),

  QR_BASE_URL: z.string().default("http://localhost:8080"),
  PROMO_V2_SECRET: z.string().default("change_me"),

  COMPONENT_RULES: z.string().optional()
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("ENV validation error:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  nodeEnv: parsed.data.NODE_ENV,
  port: parsed.data.PORT,
  databaseUrl: parsed.data.DATABASE_URL,

  presto: {
    apiBase: parsed.data.PRESTO_API_BASE,
    authUrl: parsed.data.PRESTO_AUTH_URL,
    appId: parsed.data.PRESTO_APP_ID || "",
    appSecret: parsed.data.PRESTO_APP_SECRET || "",
    secretKey: parsed.data.PRESTO_SECRET_KEY || "",
    pointId: parsed.data.PRESTO_POINT_ID,
    priceListId: parsed.data.PRESTO_PRICE_LIST_ID,
    menuSearch: parsed.data.PRESTO_MENU_SEARCH || "",
    menuActualDate: parsed.data.PRESTO_MENU_ACTUAL_DATE || "",
    paymentType: parsed.data.PRESTO_PAYMENT_TYPE
  },

  qrBaseUrl: parsed.data.QR_BASE_URL,
  promoV2Secret: parsed.data.PROMO_V2_SECRET,
  componentRulesRaw: parsed.data.COMPONENT_RULES || ""
};
