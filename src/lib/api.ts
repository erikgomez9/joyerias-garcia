import type { SalesPeriod } from "@/lib/saleDateFilter";
import type {
  CatalogWebSettings,
  Client,
  ClientInput,
  OrderInput,
  OrderPaymentMethod,
  OrderRecord,
  PaymentMix,
  Product,
  ProductInput,
  PublicCatalogResponse,
  SaleRecord,
} from "@/types";
import type {
  BranchOutboundRecord,
  DamageRecord,
  WarrantyCaseRecord,
  WarrantyType,
} from "@/types";
import type { CommissionReport } from "@/types/commissions";
import type { DayCloseRecord } from "@/types/dayClose";
import type { LiveSalesReport } from "@/types/reports";
import type { SellerRecord } from "@/types/seller";
import type { QuincenaFilter } from "@/lib/quincena";

const API_BASE = import.meta.env.VITE_API_BASE ?? "/api/v1";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    cache: "no-store",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  const contentType = res.headers.get("content-type") ?? "";

  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      if (contentType.includes("text/html")) {
        message =
          "La API no respondió (¿falta VITE_API_BASE en Vercel hacia Render?).";
      }
    }
    throw new ApiError(message, res.status);
  }

  if (res.status === 204) return undefined as T;

  if (!contentType.includes("application/json")) {
    throw new ApiError(
      "La app no está leyendo la API de inventario. En Vercel configura VITE_API_BASE con la URL de Render (/api/v1) y redeploy.",
      502
    );
  }

  return res.json() as Promise<T>;
}

export async function isMongoApiAvailable(): Promise<boolean> {
  try {
    const signal =
      typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
        ? AbortSignal.timeout(60_000)
        : undefined;
    const health = await request<{ ok: boolean; mongo: string }>("/health", {
      signal,
    });
    return health.ok && health.mongo === "connected";
  } catch {
    return false;
  }
}

export const productsApi = {
  list(): Promise<Product[]> {
    return request<Product[]>("/products");
  },

  create(input: ProductInput): Promise<Product> {
    return request<Product>("/products", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  update(id: string, patch: Partial<ProductInput>): Promise<Product> {
    return request<Product>(`/products/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  adjustStock(id: string, delta: number): Promise<Product> {
    return request<Product>(`/products/${id}/stock`, {
      method: "PATCH",
      body: JSON.stringify({ delta }),
    });
  },

  remove(id: string): Promise<void> {
    return request<void>(`/products/${id}`, { method: "DELETE" });
  },
};

export const salesApi = {
  list(): Promise<SaleRecord[]> {
    return request<SaleRecord[]>("/sales");
  },

  checkout(payload: {
    payment: SaleRecord["payment"];
    paymentMix?: PaymentMix;
    seller?: string;
    priceTier?: SaleRecord["priceTier"];
    discount?: SaleRecord["discount"];
    items: {
      productId: string;
      qty: number;
      unitPrice: number;
    }[];
  }): Promise<SaleRecord> {
    return request<SaleRecord>("/sales/checkout", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

export const clientsApi = {
  list(): Promise<Client[]> {
    return request<Client[]>("/clients");
  },

  create(input: ClientInput): Promise<Client> {
    return request<Client>("/clients", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  update(id: string, patch: Partial<ClientInput>): Promise<Client> {
    return request<Client>(`/clients/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  remove(id: string): Promise<void> {
    return request<void>(`/clients/${id}`, { method: "DELETE" });
  },
};

export const ordersApi = {
  list(): Promise<OrderRecord[]> {
    return request<OrderRecord[]>("/orders");
  },

  create(input: OrderInput): Promise<OrderRecord> {
    return request<OrderRecord>("/orders", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  update(
    id: string,
    patch: Partial<
      Pick<OrderRecord, "status" | "description" | "items" | "seller">
    >
  ): Promise<OrderRecord> {
    return request<OrderRecord>(`/orders/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  addDeposit(
    id: string,
    amount: number,
    payment: OrderPaymentMethod,
    paymentMix?: PaymentMix
  ): Promise<OrderRecord> {
    return request<OrderRecord>(`/orders/${id}/deposit`, {
      method: "POST",
      body: JSON.stringify({ amount, payment, paymentMix }),
    });
  },
};

export const warrantiesApi = {
  list(): Promise<WarrantyCaseRecord[]> {
    return request<WarrantyCaseRecord[]>("/warranties");
  },

  create(payload: {
    type: WarrantyType;
    originalSaleId: string;
    originalLineIndex?: number;
    originalLineSku?: string;
    /** Piezas defectuosas de esa línea (ej. 1 de 10). */
    returnQty?: number;
    returnedProductId?: string;
    replacementProductId?: string;
    replacementQty?: number;
    chargedAmount?: number;
    refundAmount?: number;
    priceTier?: "menudeo" | "mayoreo";
    payment?: SaleRecord["payment"];
    paymentMix?: PaymentMix;
    notes?: string;
  }): Promise<{
    warranty: WarrantyCaseRecord;
    damage: DamageRecord;
    adjustmentSale: SaleRecord;
  }> {
    return request("/warranties", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

export const damagesApi = {
  list(): Promise<DamageRecord[]> {
    return request<DamageRecord[]>("/damages");
  },

  report(payload: {
    productId: string;
    qty: number;
    reason: string;
    notes?: string;
  }): Promise<{ damage: DamageRecord; product: Product }> {
    return request<{ damage: DamageRecord; product: Product }>("/damages", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

export const branchOutboundsApi = {
  list(period: SalesPeriod = "month"): Promise<BranchOutboundRecord[]> {
    const q = new URLSearchParams({ period });
    return request<BranchOutboundRecord[]>(`/branch-outbounds?${q}`);
  },

  create(payload: {
    items: { productId: string; qty: number }[];
    notes?: string;
  }): Promise<{ outbound: BranchOutboundRecord }> {
    return request("/branch-outbounds", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  cancel(id: string): Promise<{ outbound: BranchOutboundRecord }> {
    return request(`/branch-outbounds/${id}/cancel`, { method: "POST" });
  },
};

export const reportsApi = {
  live(period: SalesPeriod = "today"): Promise<LiveSalesReport> {
    const q = new URLSearchParams({ period });
    return request<LiveSalesReport>(`/reports/live?${q}`);
  },

  listDayCloses(limit = 30): Promise<DayCloseRecord[]> {
    const q = new URLSearchParams({ limit: String(limit) });
    return request(`/reports/day-closes?${q}`);
  },

  closeDay(dayKey?: string): Promise<DayCloseRecord> {
    return request("/reports/day-close", {
      method: "POST",
      body: JSON.stringify(dayKey ? { dayKey } : {}),
    });
  },
};

export const sellersApi = {
  list(): Promise<SellerRecord[]> {
    return request<SellerRecord[]>("/sellers");
  },

  create(name: string): Promise<SellerRecord> {
    return request<SellerRecord>("/sellers", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
  },

  update(
    id: string,
    patch: Partial<Pick<SellerRecord, "name" | "active">>
  ): Promise<SellerRecord> {
    return request<SellerRecord>(`/sellers/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },
};

export const commissionsApi = {
  report(quincena: QuincenaFilter | string = "current"): Promise<CommissionReport> {
    const q = new URLSearchParams({ quincena });
    return request<CommissionReport>(`/commissions/report?${q}`);
  },
};

export const catalogWebApi = {
  getSettings(): Promise<CatalogWebSettings> {
    return request<CatalogWebSettings>("/catalog-web/settings");
  },

  updateSettings(patch: Partial<CatalogWebSettings>): Promise<CatalogWebSettings> {
    return request<CatalogWebSettings>("/catalog-web/settings", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  fetchPublic(slug: string, showPrices: boolean): Promise<PublicCatalogResponse> {
    const q = new URLSearchParams({
      precios: showPrices ? "1" : "0",
      _: String(Date.now()),
    });
    return request<PublicCatalogResponse>(
      `/catalog-web/public/${encodeURIComponent(slug)}?${q}`
    );
  },
};

/** URL base que usa el navegador (útil para diagnosticar Vercel sin VITE_API_BASE). */
export function apiBaseForDiagnostics(): string {
  return API_BASE || "(vacío → /api/v1 en este dominio)";
}
