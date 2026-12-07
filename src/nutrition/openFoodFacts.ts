/**
 * Open Food Facts (free, open database; good coverage of Mexican products). Barcode lookup and name search.
 * Requests send a generic app User-Agent only — no personal data.
 */
import { KJ_PER_KCAL } from './portion';
import type { Food } from './types';

const BASE = 'https://world.openfoodfacts.org';
const FIELDS = 'code,product_name,product_name_es,brands,nutriments,serving_size,serving_quantity';
const HEADERS = { 'User-Agent': 'NOVA/0.1 (wellness app)', Accept: 'application/json' };

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_es?: string;
  brands?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  nutriments?: Record<string, number | string | undefined>;
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Maps an OFF product to a Food; null when it has no usable energy value or name. */
export function foodFromOff(p: OffProduct, nowSec = Math.floor(Date.now() / 1000)): Food | null {
  const n = p.nutriments ?? {};
  const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) !== null ? num(n['energy_100g'])! / KJ_PER_KCAL : null);
  const name = (p.product_name_es || p.product_name || '').trim();
  if (kcal === null || !name || !p.code) return null;
  const servingG = num(p.serving_quantity);
  return {
    id: `off:${p.code}`,
    source: 'off',
    barcode: p.code,
    name,
    brand: p.brands?.split(',')[0]?.trim() || null,
    per100: {
      kcal: Math.round(kcal),
      protein: num(n['proteins_100g']) ?? 0,
      carbs: num(n['carbohydrates_100g']) ?? 0,
      fat: num(n['fat_100g']) ?? 0,
      fiber: num(n['fiber_100g']),
    },
    serving: servingG && servingG > 0 ? { grams: servingG, label: p.serving_size?.trim() || `${servingG} g` } : null,
    updatedAt: nowSec,
  };
}

/** Normalizes scanned codes: UPC-A (12 digits) is EAN-13 with a leading 0 in OFF. */
export function normalizeBarcode(code: string): string {
  const digits = code.replace(/\D/g, '');
  return digits.length === 12 ? `0${digits}` : digits;
}

export type LookupResult = { status: 'found'; food: Food } | { status: 'not_found' } | { status: 'error'; message: string };

export async function lookupBarcode(code: string, fetchFn: typeof fetch = fetch): Promise<LookupResult> {
  const ean = normalizeBarcode(code);
  try {
    const res = await fetchFn(`${BASE}/api/v2/product/${ean}.json?fields=${FIELDS}`, { headers: HEADERS });
    if (res.status === 404) return { status: 'not_found' };
    if (!res.ok) return { status: 'error', message: `HTTP ${res.status}` };
    const body = (await res.json()) as { status?: number; product?: OffProduct };
    const food = body.status === 1 && body.product ? foodFromOff({ ...body.product, code: body.product.code ?? ean }) : null;
    return food ? { status: 'found', food } : { status: 'not_found' };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

/** Name search (OFF limits search to ~10 requests/min: call on submit, not per keystroke). */
export async function searchFoods(query: string, fetchFn: typeof fetch = fetch): Promise<Food[]> {
  const q = encodeURIComponent(query.trim());
  if (!q) return [];
  const res = await fetchFn(`${BASE}/cgi/search.pl?search_terms=${q}&search_simple=1&json=1&page_size=25&fields=${FIELDS}`, {
    headers: HEADERS,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { products?: OffProduct[] };
  return (body.products ?? []).map((p) => foodFromOff(p)).filter((f): f is Food => f !== null);
}
