import Dexie, { type Table } from 'dexie';
import type {
  AccreditedUser,
  AppSettings,
  ClientRecord,
  LogIntake,
  ProductionBatch,
  SaleOrder,
  StockItem,
  WoodSpeciesRecord,
} from '../types/sawmill';
import {
  DEFAULT_EXCHANGE_RATE,
  WOOD_SPECIES_CATALOG,
  calcLogVolumeM3,
  calcWasteM3,
  calcYieldPct,
} from '../utils/calculations';

class SawmillDexieDB extends Dexie {
  settings!: Table<AppSettings, string>;
  logIntakes!: Table<LogIntake, string>;
  productions!: Table<ProductionBatch, string>;
  stockItems!: Table<StockItem, string>;
  sales!: Table<SaleOrder, string>;
  accreditedUsers!: Table<AccreditedUser, string>;
  clients!: Table<ClientRecord, string>;
  woodSpecies!: Table<WoodSpeciesRecord, string>;

  constructor() {
    super('SerraoKwanzaVerdeDB');
    this.version(1).stores({
      settings: 'id',
      logIntakes: 'id, loteCode, especie, dataEntrada, syncStatus',
      productions: 'id, loteCode, especie, dataProducao, syncStatus',
      stockItems: 'id, sku, especie, syncStatus',
      sales: 'id, faturaCode, especie, clienteNome, dataVenda, syncStatus',
    });
    this.version(2).stores({
      settings: 'id',
      logIntakes: 'id, loteCode, especie, dataEntrada, syncStatus',
      productions: 'id, loteCode, especie, dataProducao, syncStatus',
      stockItems: 'id, sku, especie, syncStatus',
      sales: 'id, faturaCode, especie, clienteNome, dataVenda, syncStatus',
      accreditedUsers: 'id, email, role, estado, syncStatus',
    });
    this.version(3).stores({
      settings: 'id',
      logIntakes: 'id, loteCode, especie, dataEntrada, syncStatus',
      productions: 'id, loteCode, especie, dataProducao, syncStatus',
      stockItems: 'id, sku, especie, syncStatus',
      sales: 'id, faturaCode, especie, clienteNome, dataVenda, syncStatus',
      accreditedUsers: 'id, email, role, estado, syncStatus',
      clients: 'id, nome, nif, cidade, syncStatus',
      woodSpecies: 'id, nome, syncStatus',
    });
  }
}

export const db = new SawmillDexieDB();

const SEED_DONE_KEY = 'skv_initial_seed_v1';

export async function getAppSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('default');
  if (existing) {
    if (existing.sawmillName.toLowerCase().includes('kwanza')) {
      const migrated = { ...existing, sawmillName: 'Zcarp Gest' };
      await db.settings.put(migrated);
      return migrated;
    }
    return existing;
  }
  const initial: AppSettings = {
    id: 'default',
    sawmillName: 'Zcarp Gest',
    exchangeRate: DEFAULT_EXCHANGE_RATE,
    lastSyncIso: null,
  };
  await db.settings.put(initial);
  return initial;
}

export async function updateAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getAppSettings();
  const next: AppSettings = { ...current, ...patch, id: 'default' };
  await db.settings.put(next);
  return next;
}

export async function ensureDefaultAccreditedUsers(): Promise<void> {
  const existing = await db.accreditedUsers.toArray();
  const hasActiveAdmin = existing.some(
    (u) => u.role === 'Administrador' && u.estado === 'Ativo'
  );
  if (existing.length > 0 && hasActiveAdmin) return;

  const nowIso = new Date().toISOString();
  if (!hasActiveAdmin) {
    await db.accreditedUsers.put({
      id: 'usr_admin_principal',
      nome: 'Administrador Zcarp',
      email: 'acfernandes.ia@gmail.com',
      role: 'Administrador',
      estado: 'Ativo',
      pinEnabled: false,
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    });
  }

  if (existing.length === 0) {
    await db.accreditedUsers.put({
      id: 'usr_gestor_serracao',
      nome: 'Gestor de Produção',
      email: 'producao@zcarpgest.ao',
      role: 'Gestor de Produção',
      estado: 'Ativo',
      pinEnabled: true,
      localPin: '1234',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    });
  }
}

export async function ensureDefaultClients(): Promise<void> {
  const count = await db.clients.count();
  if (count > 0) return;

  const nowIso = new Date().toISOString();
  const initialClients: ClientRecord[] = [
    {
      id: 'cli_construtora_bengo',
      nome: 'Construtora Bengo Lda',
      nif: '5417029381',
      telefone: '+244 923 410 220',
      email: 'compras@construtorabengo.ao',
      cidade: 'Luanda',
      endereco: 'Zona Industrial de Viana, Km 18',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'cli_obras_lobito',
      nome: 'Obras Públicas Lobito',
      nif: '5488120934',
      telefone: '+244 924 881 109',
      email: 'logistica@obraslobito.ao',
      cidade: 'Benguela',
      endereco: 'Av. da Marginal, Lobito',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'cli_marcenaria_luanda_sul',
      nome: 'Marcenaria Luanda Sul',
      nif: '5401984420',
      telefone: '+244 912 330 451',
      email: 'encomendas@marcenarialuandasul.ao',
      cidade: 'Talatona',
      endereco: 'Rua da Samba, Talatona',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
  ];
  await db.clients.bulkPut(initialClients);
}

export async function ensureDefaultWoodSpecies(): Promise<void> {
  const count = await db.woodSpecies.count();
  if (count > 0) return;

  const nowIso = new Date().toISOString();
  const scientificNames: Record<string, string> = {
    Mussivi: 'Guibourtia coleosperma',
    Girassonde: 'Pterocarpus angolensis',
    Undianunu: 'Khaya anthotheca',
    Tacula: 'Pterocarpus tinctorius',
    'Tola Branca': 'Gossweilerodendron balsamiferum',
  };

  const initialSpecies: WoodSpeciesRecord[] = WOOD_SPECIES_CATALOG.map((sp) => ({
    id: `spc_${sp.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    nome: sp.name,
    nomeCientifico: scientificNames[sp.name] || '',
    defaultLogCostAoaPerM3: sp.defaultLogCostAoaPerM3,
    defaultSawnPriceAoaPerM3: sp.defaultSawnPriceAoaPerM3,
    targetYieldPct: sp.targetYieldPct,
    syncStatus: 'pending',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  }));
  await db.woodSpecies.bulkPut(initialSpecies);
}

export async function seedInitialDataIfEmpty(): Promise<void> {
  await ensureDefaultAccreditedUsers();
  await ensureDefaultClients();
  await ensureDefaultWoodSpecies();
  const alreadySeeded = typeof localStorage !== 'undefined' && localStorage.getItem(SEED_DONE_KEY);
  const [logCount, prodCount, stockCount, saleCount] = await Promise.all([
    db.logIntakes.count(),
    db.productions.count(),
    db.stockItems.count(),
    db.sales.count(),
  ]);

  if (alreadySeeded || logCount + prodCount + stockCount + saleCount > 0) {
    await getAppSettings();
    return;
  }

  const nowIso = new Date().toISOString();

  const initialLogs: LogIntake[] = [
    {
      id: 'log_tr_2026_084',
      loteCode: '#TR-2026-084',
      dataEntrada: '2026-11-26',
      especie: 'Girassonde',
      fornecedor: 'Concessão Cabinda Norte',
      comprimentoM: 4.8,
      diametroCm: 68,
      quantidade: 14,
      volumeM3: calcLogVolumeM3(4.8, 68, 14),
      custoUnitarioAoa: 120000,
      custoTotalAoa: calcLogVolumeM3(4.8, 68, 14) * 120000,
      estado: 'Em Corte',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'log_tr_2026_083',
      loteCode: '#TR-2026-083',
      dataEntrada: '2026-11-24',
      especie: 'Mussivi',
      fornecedor: 'Madeiras do Maiombe Lda',
      comprimentoM: 5.2,
      diametroCm: 74,
      quantidade: 10,
      volumeM3: calcLogVolumeM3(5.2, 74, 10),
      custoUnitarioAoa: 135000,
      custoTotalAoa: calcLogVolumeM3(5.2, 74, 10) * 135000,
      estado: 'Processado',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'log_tr_2026_082',
      loteCode: '#TR-2026-082',
      dataEntrada: '2026-11-21',
      especie: 'Undianunu',
      fornecedor: 'Concessão Uíge Sul',
      comprimentoM: 4.5,
      diametroCm: 62,
      quantidade: 12,
      volumeM3: calcLogVolumeM3(4.5, 62, 12),
      custoUnitarioAoa: 110000,
      custoTotalAoa: calcLogVolumeM3(4.5, 62, 12) * 110000,
      estado: 'Processado',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'log_tr_2026_081',
      loteCode: '#TR-2026-081',
      dataEntrada: '2026-11-18',
      especie: 'Tacula',
      fornecedor: 'Florestal Moxico Lda',
      comprimentoM: 4.9,
      diametroCm: 70,
      quantidade: 12,
      volumeM3: calcLogVolumeM3(4.9, 70, 12),
      custoUnitarioAoa: 148000,
      custoTotalAoa: calcLogVolumeM3(4.9, 70, 12) * 148000,
      estado: 'Recebido',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
  ];

  const initialProductions: ProductionBatch[] = [
    {
      id: 'prod_pr_2026_051',
      loteCode: '#PR-2026-051',
      sourceLogLoteCode: '#TR-2026-082',
      dataProducao: '2026-11-26',
      especie: 'Undianunu',
      produto: 'Vigas 100×200',
      espessuraMm: 100,
      larguraMm: 200,
      comprimentoMm: 4500,
      pecas: 125,
      volumeTorosEntradaM3: 17.0,
      volumeSerradoM3: 11.25,
      desperdicioSerrimM3: calcWasteM3(17.0, 11.25),
      rendimentoPct: calcYieldPct(11.25, 17.0),
      serraLinha: 'Serra Principal',
      valorEstimadoAoa: 2306250,
      estado: 'Concluído',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'prod_pr_2026_050',
      loteCode: '#PR-2026-050',
      sourceLogLoteCode: '#TR-2026-083',
      dataProducao: '2026-11-24',
      especie: 'Mussivi',
      produto: 'Tábuas Secas 50mm',
      espessuraMm: 50,
      larguraMm: 250,
      comprimentoMm: 4000,
      pecas: 300,
      volumeTorosEntradaM3: 22.36,
      volumeSerradoM3: 15.07,
      desperdicioSerrimM3: calcWasteM3(22.36, 15.07),
      rendimentoPct: calcYieldPct(15.07, 22.36),
      serraLinha: 'Serra Principal',
      valorEstimadoAoa: 3767500,
      estado: 'Concluído',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'prod_pr_2026_049',
      loteCode: '#PR-2026-049',
      sourceLogLoteCode: '#TR-2026-084',
      dataProducao: '2026-11-22',
      especie: 'Girassonde',
      produto: 'Vigas Estruturais 100×200',
      espessuraMm: 100,
      larguraMm: 200,
      comprimentoMm: 5000,
      pecas: 154,
      volumeTorosEntradaM3: 24.52,
      volumeSerradoM3: 15.4,
      desperdicioSerrimM3: calcWasteM3(24.52, 15.4),
      rendimentoPct: calcYieldPct(15.4, 24.52),
      serraLinha: 'Serra Fita 02',
      valorEstimadoAoa: 3388000,
      estado: 'Concluído',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'prod_pr_2026_048',
      loteCode: '#PR-2026-048',
      sourceLogLoteCode: '#TR-2026-081',
      dataProducao: '2026-11-19',
      especie: 'Tacula',
      produto: 'Pranchas Nobre 75×300',
      espessuraMm: 75,
      larguraMm: 300,
      comprimentoMm: 4000,
      pecas: 145,
      volumeTorosEntradaM3: 21.22,
      volumeSerradoM3: 13.05,
      desperdicioSerrimM3: calcWasteM3(21.22, 13.05),
      rendimentoPct: calcYieldPct(13.05, 21.22),
      serraLinha: 'Serra Principal',
      valorEstimadoAoa: 3654000,
      estado: 'Em Curso',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
  ];

  const initialStock: StockItem[] = [
    {
      id: 'stk_mus_50x250',
      sku: 'STK-MUS-50250',
      especie: 'Mussivi',
      produto: 'Tábuas Secas',
      espessuraMm: 50,
      larguraMm: 250,
      comprimentoMm: 4000,
      bitolaLabel: '50 × 250 × 4000',
      pecas: 540,
      volumeM3: 112.5,
      precoUnitarioAoa: 250000,
      valorStockAoa: 112.5 * 250000,
      localizacao: 'Armazém A',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'stk_gir_100x200',
      sku: 'STK-GIR-100200',
      especie: 'Girassonde',
      produto: 'Vigas Estruturais',
      espessuraMm: 100,
      larguraMm: 200,
      comprimentoMm: 5000,
      bitolaLabel: '100 × 200 × 5000',
      pecas: 310,
      volumeM3: 98.2,
      precoUnitarioAoa: 220000,
      valorStockAoa: 98.2 * 220000,
      localizacao: 'Estaleiro Norte',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'stk_tac_75x300',
      sku: 'STK-TAC-75300',
      especie: 'Tacula',
      produto: 'Pranchas Nobre',
      espessuraMm: 75,
      larguraMm: 300,
      comprimentoMm: 4000,
      bitolaLabel: '75 × 300 × 4000',
      pecas: 220,
      volumeM3: 74.8,
      precoUnitarioAoa: 280000,
      valorStockAoa: 74.8 * 280000,
      localizacao: 'Armazém A',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'stk_und_100x200',
      sku: 'STK-UND-100200',
      especie: 'Undianunu',
      produto: 'Vigas & Ripas',
      espessuraMm: 100,
      larguraMm: 200,
      comprimentoMm: 4500,
      bitolaLabel: '100 × 200 × 4500',
      pecas: 350,
      volumeM3: 99.1,
      precoUnitarioAoa: 205000,
      valorStockAoa: 99.1 * 205000,
      localizacao: 'Estaleiro Sul',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
  ];

  const initialSales: SaleOrder[] = [
    {
      id: 'sale_vd_2026_118',
      faturaCode: '#VD-2026-118',
      dataVenda: '2026-11-27',
      clienteNome: 'Construtora Bengo Lda',
      clienteNif: '5417029381',
      clienteCidade: 'Luanda',
      stockItemId: 'stk_mus_50x250',
      especie: 'Mussivi',
      materialDesc: 'Mussivi (Tábuas 50mm)',
      volumeM3: 18.4,
      pecas: 92,
      precoUnitarioAoa: 250000,
      totalAoa: 4600000,
      estado: 'Expedido',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'sale_vd_2026_119',
      faturaCode: '#VD-2026-119',
      dataVenda: '2026-11-26',
      clienteNome: 'Obras Públicas Lobito',
      clienteNif: '5488120934',
      clienteCidade: 'Benguela',
      stockItemId: 'stk_gir_100x200',
      especie: 'Girassonde',
      materialDesc: 'Girassonde (Vigas 100×200)',
      volumeM3: 14.5,
      pecas: 73,
      precoUnitarioAoa: 220000,
      totalAoa: 3190000,
      estado: 'Aguarda Carga',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
    {
      id: 'sale_vd_2026_117',
      faturaCode: '#VD-2026-117',
      dataVenda: '2026-11-25',
      clienteNome: 'Marcenaria Luanda Sul',
      clienteNif: '5401984420',
      clienteCidade: 'Talatona',
      stockItemId: 'stk_tac_75x300',
      especie: 'Tacula',
      materialDesc: 'Tacula (Ripas & Pranchas)',
      volumeM3: 9.8,
      pecas: 49,
      precoUnitarioAoa: 280000,
      totalAoa: 2744000,
      estado: 'Pago',
      syncStatus: 'pending',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    },
  ];

  await db.transaction(
    'rw',
    [db.settings, db.logIntakes, db.productions, db.stockItems, db.sales],
    async () => {
      await getAppSettings();
      await db.logIntakes.bulkPut(initialLogs);
      await db.productions.bulkPut(initialProductions);
      await db.stockItems.bulkPut(initialStock);
      await db.sales.bulkPut(initialSales);
    }
  );

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(SEED_DONE_KEY, '1');
  }
}

export async function insertNewItemsWithoutDuplicates(payload: {
  logIntakes?: LogIntake[];
  productions?: ProductionBatch[];
  stockItems?: StockItem[];
  sales?: SaleOrder[];
}): Promise<{ inserted: number; skipped: number }> {
  let inserted = 0;
  let skipped = 0;

  await db.transaction(
    'rw',
    [db.logIntakes, db.productions, db.stockItems, db.sales],
    async () => {
      if (payload.logIntakes?.length) {
        const existingCodes = new Set(
          (await db.logIntakes.toArray()).map((r) => r.loteCode.trim().toLowerCase())
        );
        for (const item of payload.logIntakes) {
          const key = item.loteCode.trim().toLowerCase();
          if (existingCodes.has(key)) {
            skipped += 1;
          } else {
            existingCodes.add(key);
            await db.logIntakes.put(item);
            inserted += 1;
          }
        }
      }

      if (payload.productions?.length) {
        const existingCodes = new Set(
          (await db.productions.toArray()).map((r) => r.loteCode.trim().toLowerCase())
        );
        for (const item of payload.productions) {
          const key = item.loteCode.trim().toLowerCase();
          if (existingCodes.has(key)) {
            skipped += 1;
          } else {
            existingCodes.add(key);
            await db.productions.put(item);
            inserted += 1;
          }
        }
      }

      if (payload.stockItems?.length) {
        const existingSkus = new Set(
          (await db.stockItems.toArray()).map((r) => r.sku.trim().toLowerCase())
        );
        for (const item of payload.stockItems) {
          const key = item.sku.trim().toLowerCase();
          if (existingSkus.has(key)) {
            skipped += 1;
          } else {
            existingSkus.add(key);
            await db.stockItems.put(item);
            inserted += 1;
          }
        }
      }

      if (payload.sales?.length) {
        const existingInvoices = new Set(
          (await db.sales.toArray()).map((r) => r.faturaCode.trim().toLowerCase())
        );
        for (const item of payload.sales) {
          const key = item.faturaCode.trim().toLowerCase();
          if (existingInvoices.has(key)) {
            skipped += 1;
          } else {
            existingInvoices.add(key);
            await db.sales.put(item);
            inserted += 1;
          }
        }
      }
    }
  );

  return { inserted, skipped };
}
