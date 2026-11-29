export type NavSection =
  | 'dashboard'
  | 'intake'
  | 'production'
  | 'stock'
  | 'species'
  | 'sales'
  | 'reports'
  | 'settings';

export type SyncBadgeState = 'online' | 'offline' | 'syncing';

export type RecordSyncStatus = 'synced' | 'pending';

export type UserRole = 'Administrador' | 'Gestor de Produção' | 'Operador de Stock';
export type UserStatus = 'Ativo' | 'Suspenso';

export interface AccreditedUser {
  id: string;
  nome: string;
  email: string;
  role: UserRole;
  estado: UserStatus;
  pinEnabled: boolean;
  localPin?: string;
  syncStatus: RecordSyncStatus;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ActiveSession {
  mode: 'google' | 'local';
  uid?: string;
  nome: string;
  email: string;
  role: UserRole;
}

export type LogIntakeStatus = 'Recebido' | 'Em Corte' | 'Processado';
export type ProductionStatus = 'Em Curso' | 'Concluído';
export type SaleStatus = 'Aguarda Carga' | 'Expedido' | 'Pago';

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  CODE_MAX: 64,
  NAME_MAX: 120,
  SPECIES_MAX: 64,
  CITY_MAX: 80,
  NIF_MAX: 32,
  MATERIAL_MAX: 140,
} as const;

export interface LogIntake {
  id: string;
  loteCode: string;
  dataEntrada: string;
  especie: string;
  fornecedor: string;
  comprimentoM: number;
  diametroCm: number;
  quantidade: number;
  volumeM3: number;
  custoUnitarioAoa: number;
  custoTotalAoa: number;
  estado: LogIntakeStatus;
  syncStatus: RecordSyncStatus;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ProductionBatch {
  id: string;
  loteCode: string;
  sourceLogLoteCode: string;
  dataProducao: string;
  especie: string;
  produto: string;
  espessuraMm: number;
  larguraMm: number;
  comprimentoMm: number;
  pecas: number;
  volumeTorosEntradaM3: number;
  volumeSerradoM3: number;
  desperdicioSerrimM3: number;
  rendimentoPct: number;
  serraLinha: string;
  valorEstimadoAoa: number;
  estado: ProductionStatus;
  syncStatus: RecordSyncStatus;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface StockItem {
  id: string;
  sku: string;
  especie: string;
  produto: string;
  espessuraMm: number;
  larguraMm: number;
  comprimentoMm: number;
  bitolaLabel: string;
  pecas: number;
  volumeM3: number;
  precoUnitarioAoa: number;
  valorStockAoa: number;
  localizacao: string;
  syncStatus: RecordSyncStatus;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface SaleOrder {
  id: string;
  faturaCode: string;
  dataVenda: string;
  clienteNome: string;
  clienteNif: string;
  clienteCidade: string;
  stockItemId: string;
  especie: string;
  materialDesc: string;
  volumeM3: number;
  pecas: number;
  precoUnitarioAoa: number;
  totalAoa: number;
  estado: SaleStatus;
  syncStatus: RecordSyncStatus;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ClientRecord {
  id: string;
  nome: string;
  nif: string;
  telefone: string;
  email: string;
  cidade: string;
  endereco: string;
  syncStatus: RecordSyncStatus;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface WoodSpeciesRecord {
  id: string;
  nome: string;
  nomeCientifico: string;
  defaultLogCostAoaPerM3: number;
  defaultSawnPriceAoaPerM3: number;
  targetYieldPct: number;
  syncStatus: RecordSyncStatus;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface AppSettings {
  id: string;
  sawmillName: string;
  exchangeRate: number;
  lastSyncIso: string | null;
}

export type ImportTargetSheet =
  | 'Entrada_Toros'
  | 'Producao_Corte'
  | 'Stock_Madeira'
  | 'Vendas_Clientes';

export interface ParsedImportResult {
  fileName: string;
  detectedExchangeRate: number | null;
  logIntakes: Array<{ rowNum: number; item: LogIntake; isDuplicate: boolean; error?: string }>;
  productions: Array<{ rowNum: number; item: ProductionBatch; isDuplicate: boolean; error?: string }>;
  stockItems: Array<{ rowNum: number; item: StockItem; isDuplicate: boolean; error?: string }>;
  sales: Array<{ rowNum: number; item: SaleOrder; isDuplicate: boolean; error?: string }>;
  totalRows: number;
  validNewCount: number;
  duplicateCount: number;
  errorCount: number;
}
