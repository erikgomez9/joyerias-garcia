import type { Product } from "@/types";

/** Índice de código de barras y SKU para no recorrer todo el inventario en cada escaneo. */
export function indexProductsByScan(products: Product[]) {
  const index = new Map<string, Product>();
  for (const product of products) {
    if (product.barcode) index.set(product.barcode, product);
    if (product.sku) index.set(`sku:${product.sku.toUpperCase()}`, product);
  }
  return index;
}

export function findProductInIndex(
  index: Map<string, Product>,
  raw: string
): Product | null {
  const code = raw.trim();
  if (!code) return null;
  return index.get(code) ?? index.get(`sku:${code.toUpperCase()}`) ?? null;
}

/** Escáner USB suele enviar el código + Enter; también sirve pegar SKU/barra. */
export function findProductByScan(
  products: Product[],
  raw: string
): Product | null {
  return findProductInIndex(indexProductsByScan(products), raw);
}
