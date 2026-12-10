// ─────────────────────────────────────────────────────────────────────────────
// src/integrations/eshopbox.service.ts
//
// Replaces src/integrations/shiprocket.service.ts. Same public method
// surface (createOrder, trackByAWB, cancelShipment, etc.) so callers in
// order.routes.ts / integrations.routes.ts need only a rename, not a
// rewrite — but the actual endpoints underneath are different, since
// Eshopbox is a full 3PL/WMS (they run the warehouse) rather than a
// shipping-rate aggregator like Shiprocket.
//
// CONFIDENCE LEVELS (verify against your Eshopbox workspace docs before
// relying on this in production):
//   ✅ DOCS   — createOrder and cancelOrder follow Eshopbox's published API
//               (https://eshop.gitbook.io/eshopbox-developers → Order →
//               "Create an Order" / "Cancel an Order", read 10 Dec 2026):
//                 POST https://wms.eshopbox.com/api/order
//                 POST https://wms.eshopbox.com/api/cancel-order
//               Bearer auth with the static API key from the workspace UI.
//               Neither has been run against a real workspace from this
//               code yet — hand off and cancel ONE test order before going live.
//   ⚠️ MEDIUM — tracking/webhook shapes: Eshopbox is primarily
//               webhook-driven for status updates (they push to you rather
//               than you polling), so trackByAWB/trackByOrderId here are
//               best-effort GET requests against the order-status endpoint
//               pattern their docs use elsewhere — confirm the exact path
//               in your workspace's API reference before going live
//   ❌ LOW    — getAvailableCouriers/assignAWB/schedulePickup/generateLabel:
//               Eshopbox manages courier assignment and pickup internally
//               as part of fulfillment, so these likely have no 1:1
//               equivalent. Left as thin no-ops/throws so callers fail
//               loudly instead of silently, rather than guessing endpoints
// ─────────────────────────────────────────────────────────────────────────────

import { logger } from "../utils/logger";
import { AppError } from "../utils/AppError";
import { env } from "../config/env";

// ── Types ────────────────────────────────────────────────────────────────────

/** One line of an order, as Eshopbox is told about it. All money is in rupees. */
export interface EshopboxOrderItem {
  lineNo: number;        // 1, 2, 3 … — the same numbers are sent again if the order is cancelled
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;     // what the customer pays for one, GST included
  discount: number;      // taken off this line (its share of the coupon)
  lineTotal: number;     // what the customer pays for the whole line
  productUrl: string;
  mrp?: number;
  taxPercentage?: number;
  hsnCode?: string;
  weightGrams?: number;  // left out when the catalogue has no weight — Eshopbox then uses its own product record
}

export interface CreateEshopboxOrderParams {
  orderId: string;
  orderDate: Date;
  customer: {
    name: string;
    email: string;
    phone: string;
    address: string;
    address2?: string;
    city: string;
    state: string;
    pincode: string;
    country: string;
  };
  items: EshopboxOrderItem[];
  paymentMethod: "Prepaid" | "COD";
  subtotal: number;        // the items' lineTotal added up
  shippingCharge: number;
  orderTotal: number;      // everything the customer pays: items + GST + shipping − discount
  balanceDue: number;      // cash the courier must collect — 0 when the order is already paid
}

export interface CancelEshopboxOrderParams {
  orderId: string;
  reason: string;
  items: Array<Pick<EshopboxOrderItem, "lineNo" | "sku" | "name" | "quantity">>;
}

/** Eshopbox's date format, in Indian time: "2026-12-10 11:42:55". */
export function eshopboxDate(date: Date): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 19).replace("T", " ");
}

const REQUEST_TIMEOUT_MS = 20_000;

export interface EshopboxTracking {
  awb: string;
  status: string;
  statusCode: string;
  currentLocation: string;
  deliveryDate: string | null;
  activities: Array<{ date: string; activity: string; location: string; status: string }>;
}

// ── Eshopbox Service ─────────────────────────────────────────────────────────

export class EshopboxService {
  private wmsUrl = "https://wms.eshopbox.com/api";
  private apiToken = env.ESHOPBOX_API_TOKEN;
  private externalChannelId = env.ESHOPBOX_EXTERNAL_CHANNEL_ID;

  // ── Generic request helper ─────────────────────────────────────────────────

  private async request<T>(
    endpoint: string,
    method: "GET" | "POST" | "PUT" | "DELETE" = "GET",
    body?: unknown
  ): Promise<T> {
    if (process.env.NODE_ENV === "development") {
      return this.mockResponse<T>(endpoint, body);
    }

    if (!this.apiToken) {
      throw new AppError("Eshopbox is not configured (ESHOPBOX_API_TOKEN missing)", 500);
    }

    let res: Response;
    try {
      res = await fetch(`${this.wmsUrl}${endpoint}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiToken}`,
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new AppError(`Eshopbox did not answer (${err instanceof Error ? err.message : "network error"})`, 502);
    }

    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      throw new AppError(`Eshopbox error: ${err.message || res.statusText}`, 502);
    }

    return res.json() as Promise<T>;
  }

  // ── Create Order — POST /order, as in Eshopbox's "Create an Order" doc ──────

  async createOrder(params: CreateEshopboxOrderParams): Promise<{
    eshopboxOrderId: string;
    channelOrderId: string;
  }> {
    const address = {
      customerName: params.customer.name,
      addressLine1: params.customer.address,
      addressLine2: params.customer.address2 || "",
      city: params.customer.city,
      state: params.customer.state,
      postalCode: params.customer.pincode,
      countryCode: params.customer.country,
      countryName: params.customer.country === "IN" ? "India" : params.customer.country,
      contactPhone: params.customer.phone,
      email: params.customer.email,
    };

    const payload = {
      externalChannelID: this.externalChannelId,
      customerOrderNumber: params.orderId,
      orderDate: eshopboxDate(params.orderDate),
      isCOD: params.paymentMethod === "COD" ? "1" : "0",
      paymentType: params.paymentMethod,
      thirdPartyShipping: false, // Eshopbox arranges shipping
      // Item prices below already include GST, so there is no separate tax
      // line (Eshopbox: "if order Total is inclusive of tax then pass 0.00").
      taxAmount: 0,
      shipChargeAmount: params.shippingCharge,
      subtotal: params.subtotal,
      orderTotal: params.orderTotal,
      // What the courier collects at the door. For cash on delivery this is
      // the full order total — items, GST and shipping, less any discount.
      balanceDue: params.balanceDue,
      shippingAddress: address,
      billingAddress: address,
      items: params.items.map((item) => ({
        lineItemSequenceNumber: item.lineNo,
        itemID: item.sku,
        sellerSkuOnChannel: item.sku,
        productName: item.name,
        quantity: item.quantity,
        customerPrice: item.unitPrice,
        discount: item.discount,
        lineItemTotal: item.lineTotal,
        ...(item.mrp ? { mrp: item.mrp } : {}),
        productUrl: item.productUrl,
        productAdditionalInfo: {
          ...(item.weightGrams ? { weight: item.weightGrams } : {}), // grams
          ...(item.taxPercentage !== undefined ? { taxPercentage: item.taxPercentage } : {}),
          ...(item.hsnCode ? { hsnCode: item.hsnCode } : {}),
        },
      })),
    };

    const result = await this.request<{ id?: number | string; orderId?: string; customerOrderNumber?: string }>(
      "/order",
      "POST",
      payload
    );

    const eshopboxOrderId = String(result.id ?? result.orderId ?? "");
    logger.info(`Eshopbox order created: ${eshopboxOrderId} (${params.orderId})`);

    return { eshopboxOrderId, channelOrderId: result.customerOrderNumber || params.orderId };
  }

  // ── Track by order — MEDIUM confidence, verify path in your workspace ──────

  async trackByOrderId(orderId: string): Promise<EshopboxTracking> {
    const result = await this.request<{
      orderId: string;
      status: string;
      awbNumber?: string;
      courierName?: string;
      currentLocation?: string;
      deliveredDate?: string | null;
      trackingHistory?: Array<{ date: string; remark: string; location: string; status: string }>;
    }>(`/order/${orderId}`);

    return {
      awb: result.awbNumber || "",
      status: result.status,
      statusCode: result.status,
      currentLocation: result.currentLocation || "",
      deliveryDate: result.deliveredDate || null,
      activities: (result.trackingHistory || []).map((a) => ({
        date: a.date,
        activity: a.remark,
        location: a.location,
        status: a.status,
      })),
    };
  }

  async trackByAWB(awb: string): Promise<EshopboxTracking> {
    // No confirmed direct AWB-lookup endpoint — Eshopbox's docs track by
    // their own orderId. If you have the customerOrderNumber (your
    // internal order ID) use trackByOrderId() instead; this throws so a
    // caller relying on AWB-only lookup fails loudly rather than silently
    // returning wrong data.
    throw new AppError(
      `trackByAWB is not implemented for Eshopbox — use trackByOrderId(orderId) instead (awb: ${awb})`,
      501
    );
  }

  // ── Cancel — POST /cancel-order, as in Eshopbox's "Cancel an Order" doc ─────
  //
  // The order is named by OUR order ID (customerOrderNumber) and every line
  // is listed with the same number it was created with. Anything other than
  // an explicit SUCCESS is treated as "not cancelled".

  async cancelOrder(params: CancelEshopboxOrderParams): Promise<void> {
    const result = await this.request<{ status?: string; message?: string }>("/cancel-order", "POST", {
      externalChannelID: this.externalChannelId,
      customerOrderNumber: params.orderId,
      reason: params.reason,
      cancellationTime: eshopboxDate(new Date()),
      items: params.items.map((item) => ({
        lineItemSequenceNumber: item.lineNo,
        itemID: item.sku,
        quantity: item.quantity,
        productName: item.name,
        remark: params.reason,
      })),
    });

    if (String(result.status || "").toUpperCase() !== "SUCCESS") {
      throw new AppError(`Eshopbox did not cancel the order: ${result.message || result.status || "no reason given"}`, 502);
    }
    logger.info(`Eshopbox order cancelled: ${params.orderId}`);
  }

  // ── Not applicable to a managed 3PL — Eshopbox handles these internally ────

  async getAvailableCouriers(): Promise<never> {
    throw new AppError(
      "getAvailableCouriers is not applicable — Eshopbox assigns couriers internally as part of fulfillment",
      501
    );
  }

  async assignAWB(): Promise<never> {
    throw new AppError("assignAWB is not applicable — Eshopbox assigns AWBs internally", 501);
  }

  async schedulePickup(): Promise<never> {
    throw new AppError("schedulePickup is not applicable — pickups are scheduled by Eshopbox internally", 501);
  }

  async generateLabel(): Promise<never> {
    throw new AppError(
      "generateLabel is not applicable here — check the Eshopbox dashboard/docs for their label endpoint",
      501
    );
  }

  // ── Shipping rate — simplified to the same free-shipping-threshold logic
  // the old calculateRate() used, since Eshopbox doesn't expose a public
  // rate-shopping API the way Shiprocket's /courier/serviceability does.

  async calculateRate(params: { orderValue: number }): Promise<number> {
    if (params.orderValue >= 499) return 0;
    return 49; // flat fallback — replace with your actual Eshopbox shipping fee schedule
  }

  // ── Mock responses for development ──────────────────────────────────────────

  private mockResponse<T>(endpoint: string, _body: unknown): Promise<T> {
    logger.info(`[ESHOPBOX MOCK] ${endpoint}`);

    const mocks: Record<string, unknown> = {
      "/cancel-order": { status: "SUCCESS" },
      "/order": { id: `EB${Date.now()}`, customerOrderNumber: `ORD-${Date.now()}` },
    };

    const key = Object.keys(mocks).find((k) => endpoint.startsWith(k));
    return Promise.resolve((key ? mocks[key] : {}) as T);
  }

  // ── Webhook parser — MEDIUM confidence on exact field names, adjust once
  // you've seen a real webhook payload from your Eshopbox workspace ─────────

  parseWebhook(body: Record<string, unknown>): {
    orderId: string;
    status: string;
    awb: string;
    location: string;
  } {
    return {
      orderId: String(body.orderId || body.customerOrderNumber || ""),
      status: String(body.status || ""),
      awb: String(body.awbNumber || ""),
      location: String(body.currentLocation || ""),
    };
  }
}

// Singleton export — matches the old `shiprocketService` naming pattern
export const eshopboxService = new EshopboxService();