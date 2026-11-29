export const DEFAULT_EXCHANGE_RATE = 925.0;

export interface SpeciesCatalogEntry {
  name: string;
  defaultLogCostAoaPerM3: number;
  defaultSawnPriceAoaPerM3: number;
  targetYieldPct: number;
}

export const WOOD_SPECIES_CATALOG: SpeciesCatalogEntry[] = [
  { name: 'Mussivi', defaultLogCostAoaPerM3: 135000, defaultSawnPriceAoaPerM3: 250000, targetYieldPct: 67.4 },
  { name: 'Girassonde', defaultLogCostAoaPerM3: 120000, defaultSawnPriceAoaPerM3: 220000, targetYieldPct: 62.8 },
  { name: 'Undianunu', defaultLogCostAoaPerM3: 110000, defaultSawnPriceAoaPerM3: 205000, targetYieldPct: 66.2 },
  { name: 'Tacula', defaultLogCostAoaPerM3: 148000, defaultSawnPriceAoaPerM3: 280000, targetYieldPct: 61.5 },
  { name: 'Tola Branca', defaultLogCostAoaPerM3: 95000, defaultSawnPriceAoaPerM3: 175000, targetYieldPct: 65.0 },
];

export function roundTo(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Cylindrical log volume (Cubagem cilíndrica de toros):
 * V = π × (D / 2)² × L × Qtd
 */
export function calcLogVolumeM3(
  comprimentoM: number,
  diametroCm: number,
  quantidade: number
): number {
  if (comprimentoM <= 0 || diametroCm <= 0 || quantidade <= 0) return 0;
  const radiusM = diametroCm / 100 / 2;
  const singleLog = Math.PI * radiusM * radiusM * comprimentoM;
  return roundTo(singleLog * quantidade, 2);
}

/**
 * Rectangular sawn timber volume:
 * V = (espessuraMm / 1000) × (larguraMm / 1000) × (comprimentoMm / 1000) × pecas
 */
export function calcSawnVolumeM3(
  espessuraMm: number,
  larguraMm: number,
  comprimentoMm: number,
  pecas: number
): number {
  if (espessuraMm <= 0 || larguraMm <= 0 || comprimentoMm <= 0 || pecas <= 0) return 0;
  const vol = (espessuraMm / 1000) * (larguraMm / 1000) * (comprimentoMm / 1000) * pecas;
  return roundTo(vol, 2);
}

/**
 * Sawing yield percentage (Rendimento de corte):
 * Rendimento (%) = (Volume Serrado / Volume Toros Entrada) × 100
 */
export function calcYieldPct(volumeSerradoM3: number, volumeTorosEntradaM3: number): number {
  if (volumeTorosEntradaM3 <= 0 || volumeSerradoM3 <= 0) return 0;
  return roundTo(Math.min(100, (volumeSerradoM3 / volumeTorosEntradaM3) * 100), 1);
}

/**
 * Sawdust / Offcut waste volume (Desperdício / Serrim):
 * Desperdício (m³) = max(0, Volume Toros - Volume Serrado)
 */
export function calcWasteM3(volumeTorosEntradaM3: number, volumeSerradoM3: number): number {
  return roundTo(Math.max(0, volumeTorosEntradaM3 - volumeSerradoM3), 2);
}

/**
 * Dual currency conversion (AOA -> USD)
 */
export function convertAoaToUsd(amountAoa: number, exchangeRate: number): number {
  if (!Number.isFinite(amountAoa) || !Number.isFinite(exchangeRate) || exchangeRate <= 0) return 0;
  return roundTo(amountAoa / exchangeRate, 2);
}

export function formatAoa(amountAoa: number): string {
  const safe = Number.isFinite(amountAoa) ? amountAoa : 0;
  return (
    safe.toLocaleString('pt-PT', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' Kz'
  );
}

export function formatUsd(amountUsd: number): string {
  const safe = Number.isFinite(amountUsd) ? amountUsd : 0;
  return (
    '≈ $' +
    safe.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) +
    ' USD'
  );
}

export function formatUsdPlain(amountUsd: number): string {
  const safe = Number.isFinite(amountUsd) ? amountUsd : 0;
  return (
    '$' +
    safe.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function formatM3(volumeM3: number): string {
  const safe = Number.isFinite(volumeM3) ? volumeM3 : 0;
  return (
    safe.toLocaleString('pt-PT', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' m³'
  );
}

export function formatPct(pct: number): string {
  const safe = Number.isFinite(pct) ? pct : 0;
  return (
    safe.toLocaleString('pt-PT', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }) + '%'
  );
}

export function generateFirestoreSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function formatDatePt(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const monthIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
  return `${parts[2]} ${months[monthIdx]} ${parts[0]}`;
}
