import QRCode from "qrcode";
import { env } from "../config/env";

export class QrService {
  async qrDataUrlForToken(token: string): Promise<string> {
    const url = `${env.qrBaseUrl.replace(/\/$/, "")}/qr/${encodeURIComponent(token)}`;
    return QRCode.toDataURL(url, { margin: 1, width: 320 });
  }
}
