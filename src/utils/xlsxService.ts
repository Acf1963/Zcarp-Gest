import * as XLSX from 'xlsx';
import type {
  ClientRecord,
  LogIntake,
  ParsedImportResult,
  ProductionBatch,
  SaleOrder,
  StockItem,
  WoodSpeciesRecord,
} from '../types/sawmill';
import {
  WOOD_SPECIES_CATALOG,
  calcLogVolumeM3,
  calcSawnVolumeM3,
  calcWasteM3,
  calcYieldPct,
  convertAoaToUsd,
  generateFirestoreSafeId,
  roundTo,
  todayIsoDate,
} from './calculations';

function normalizeKey(str: string): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    map.set(normalizeKey(k), v);
  }
  for (const cand of candidates) {
    const val = map.get(normalizeKey(cand));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
}

function toNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const cleaned = String(val ?? '')
    .replace(/\s+/g, '')
    .replace(/Kz|USD|\$|m³|cm|mm|m/gi, '')
    .replace(/\.(?=\d{3}(?:[,\.]|$))/g, '')
    .replace(',', '.');
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toIsoDate(val: unknown): string {
  if (!val) return todayIsoDate();
  if (typeof val === 'number') {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      const y = String(parsed.y).padStart(4, '0');
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return todayIsoDate();
}

function defaultSpeciesCost(species: string): number {
  const found = WOOD_SPECIES_CATALOG.find(
    (s) => s.name.toLowerCase() === species.trim().toLowerCase()
  );
  return found?.defaultLogCostAoaPerM3 ?? 120000;
}

function defaultSpeciesPrice(species: string): number {
  const found = WOOD_SPECIES_CATALOG.find(
    (s) => s.name.toLowerCase() === species.trim().toLowerCase()
  );
  return found?.defaultSawnPriceAoaPerM3 ?? 220000;
}

export async function parseXlsxFile(
  file: File,
  existing: {
    logCodes: Set<string>;
    prodCodes: Set<string>;
    stockSkus: Set<string>;
    saleInvoices: Set<string>;
  }
): Promise<ParsedImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const nowIso = new Date().toISOString();

  const result: ParsedImportResult = {
    fileName: file.name,
    detectedExchangeRate: null,
    logIntakes: [],
    productions: [],
    stockItems: [],
    sales: [],
    totalRows: 0,
    validNewCount: 0,
    duplicateCount: 0,
    errorCount: 0,
  };

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    if (!rows.length) continue;

    const normSheet = normalizeKey(sheetName);

    // Check settings / exchange rate sheet
    if (normSheet.includes('config') || normSheet.includes('cambio') || normSheet.includes('resumo')) {
      for (const row of rows) {
        const rateRaw = pickField(row, [
          'taxaCambio',
          'exchangeRate',
          'taxa_cambio',
          '1 USD',
          'cambio',
          'Valor',
        ]);
        const label = String(pickField(row, ['Parametro', 'Chave', 'Campo', 'Metric']) ?? '').toLowerCase();
        if (rateRaw !== undefined && (label.includes('cambio') || label.includes('usd') || !label)) {
          const num = toNumber(rateRaw, 0);
          if (num > 10 && num < 100000) {
            result.detectedExchangeRate = num;
          }
        }
      }
      if (normSheet.includes('config') || normSheet.includes('cambio')) {
        continue;
      }
    }

    const firstRowKeys = Object.keys(rows[0]).map(normalizeKey).join(' ');

    const isSalesSheet =
      normSheet.includes('venda') ||
      normSheet.includes('cliente') ||
      normSheet.includes('sales') ||
      firstRowKeys.includes('fatura') ||
      firstRowKeys.includes('cliente');

    const isStockSheet =
      normSheet.includes('stock') ||
      normSheet.includes('inventario') ||
      firstRowKeys.includes('bitola') ||
      firstRowKeys.includes('sku');

    const isProdSheet =
      normSheet.includes('producao') ||
      normSheet.includes('corte') ||
      firstRowKeys.includes('rendimento') ||
      firstRowKeys.includes('volumeserrado');

    const isLogSheet =
      normSheet.includes('toro') ||
      normSheet.includes('entrada') ||
      normSheet.includes('intake') ||
      firstRowKeys.includes('diametro') ||
      (!isSalesSheet && !isStockSheet && !isProdSheet);

    rows.forEach((row, index) => {
      const rowNum = index + 2;

      if (isSalesSheet) {
        const clienteNome = String(
          pickField(row, ['Cliente', 'clienteNome', 'Nome Cliente']) ?? ''
        ).trim();
        if (!clienteNome) return;

        const faturaCode = String(
          pickField(row, ['Fatura', 'faturaCode', 'Guia', 'Documento', 'Lote']) ??
            `#VD-IMP-${rowNum}`
        ).trim();
        const especie = String(pickField(row, ['Especie', 'Madeira']) ?? 'Mussivi').trim();
        const materialDesc = String(
          pickField(row, ['Material', 'materialDesc', 'Produto', 'Descricao']) ??
            `${especie} (Serrada)`
        ).trim();
        const volumeM3 = roundTo(
          toNumber(pickField(row, ['Volume', 'volumeM3', 'Volume (m3)', 'm3']), 0),
          2
        );
        const pecas = Math.max(0, Math.round(toNumber(pickField(row, ['Pecas', 'Quantidade']), 0)));
        const precoUnit = toNumber(
          pickField(row, ['PrecoUnitario', 'precoUnitarioAoa', 'Preco (Kz/m3)']),
          defaultSpeciesPrice(especie)
        );
        const rawTotal = toNumber(
          pickField(row, ['Total', 'totalAoa', 'Total (AOA)', 'Valor (Kz)']),
          0
        );
        const totalAoa = rawTotal > 0 ? roundTo(rawTotal, 2) : roundTo(volumeM3 * precoUnit, 2);
        const rawEstado = String(pickField(row, ['Estado', 'Status']) ?? 'Expedido').trim();
        const estado: SaleOrder['estado'] =
          rawEstado === 'Pago'
            ? 'Pago'
            : rawEstado === 'Aguarda Carga'
              ? 'Aguarda Carga'
              : 'Expedido';

        const item: SaleOrder = {
          id: generateFirestoreSafeId('sale'),
          faturaCode,
          dataVenda: toIsoDate(pickField(row, ['Data', 'dataVenda'])),
          clienteNome,
          clienteNif: String(pickField(row, ['NIF', 'clienteNif']) ?? '5000000000').trim(),
          clienteCidade: String(pickField(row, ['Cidade', 'clienteCidade', 'Local']) ?? 'Luanda').trim(),
          stockItemId: '',
          especie,
          materialDesc,
          volumeM3,
          pecas,
          precoUnitarioAoa: precoUnit,
          totalAoa,
          estado,
          syncStatus: 'pending',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };

        const isDuplicate = existing.saleInvoices.has(faturaCode.toLowerCase());
        const error = volumeM3 <= 0 ? 'Volume (m³) deve ser maior que zero' : undefined;
        result.sales.push({ rowNum, item, isDuplicate, error });
        result.totalRows += 1;
        if (error) result.errorCount += 1;
        else if (isDuplicate) result.duplicateCount += 1;
        else result.validNewCount += 1;
        return;
      }

      if (isStockSheet) {
        const especie = String(pickField(row, ['Especie', 'Madeira']) ?? '').trim();
        if (!especie) return;
        const produto = String(pickField(row, ['Produto', 'Tipo', 'Descricao']) ?? 'Tábuas').trim();
        const espessuraMm = toNumber(pickField(row, ['Espessura', 'espessuraMm']), 50);
        const larguraMm = toNumber(pickField(row, ['Largura', 'larguraMm']), 200);
        const comprimentoMm = toNumber(pickField(row, ['ComprimentoMm', 'comprimentoMm']), 4000);
        const pecas = Math.max(0, Math.round(toNumber(pickField(row, ['Pecas', 'Quantidade']), 0)));
        const rawVol = toNumber(pickField(row, ['Volume', 'volumeM3', 'm3']), 0);
        const volumeM3 =
          rawVol > 0 ? roundTo(rawVol, 2) : calcSawnVolumeM3(espessuraMm, larguraMm, comprimentoMm, pecas);
        const sku = String(
          pickField(row, ['SKU', 'Codigo', 'Lote']) ??
            `STK-${especie.slice(0, 3).toUpperCase()}-${espessuraMm}${larguraMm}`
        ).trim();
        const precoUnitarioAoa = toNumber(
          pickField(row, ['PrecoUnitario', 'precoUnitarioAoa', 'Preco (Kz/m3)']),
          defaultSpeciesPrice(especie)
        );
        const valorStockAoa = roundTo(
          toNumber(pickField(row, ['Valor', 'valorStockAoa', 'Total (AOA)']), volumeM3 * precoUnitarioAoa),
          2
        );
        const bitolaLabel = String(
          pickField(row, ['Bitola', 'bitolaLabel']) ??
            `${espessuraMm} × ${larguraMm} × ${comprimentoMm}`
        ).trim();

        const item: StockItem = {
          id: generateFirestoreSafeId('stk'),
          sku,
          especie,
          produto,
          espessuraMm,
          larguraMm,
          comprimentoMm,
          bitolaLabel,
          pecas,
          volumeM3,
          precoUnitarioAoa,
          valorStockAoa,
          localizacao: String(pickField(row, ['Localizacao', 'Armazem']) ?? 'Armazém A').trim(),
          syncStatus: 'pending',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };

        const isDuplicate = existing.stockSkus.has(sku.toLowerCase());
        const error = volumeM3 <= 0 ? 'Volume (m³) inválido' : undefined;
        result.stockItems.push({ rowNum, item, isDuplicate, error });
        result.totalRows += 1;
        if (error) result.errorCount += 1;
        else if (isDuplicate) result.duplicateCount += 1;
        else result.validNewCount += 1;
        return;
      }

      if (isProdSheet) {
        const especie = String(pickField(row, ['Especie', 'Madeira']) ?? '').trim();
        if (!especie) return;
        const loteCode = String(
          pickField(row, ['Lote', 'loteCode', 'Codigo']) ?? `#PR-IMP-${rowNum}`
        ).trim();
        const volumeTorosEntradaM3 = roundTo(
          toNumber(pickField(row, ['VolumeToros', 'volumeTorosEntradaM3', 'Entrada (m3)']), 1),
          2
        );
        const espessuraMm = toNumber(pickField(row, ['Espessura', 'espessuraMm']), 50);
        const larguraMm = toNumber(pickField(row, ['Largura', 'larguraMm']), 200);
        const comprimentoMm = toNumber(pickField(row, ['ComprimentoMm', 'comprimentoMm']), 4000);
        const pecas = Math.max(1, Math.round(toNumber(pickField(row, ['Pecas', 'Quantidade']), 50)));
        const rawOut = toNumber(pickField(row, ['VolumeSerrado', 'volumeSerradoM3', 'Saida (m3)']), 0);
        const volumeSerradoM3 =
          rawOut > 0 ? roundTo(rawOut, 2) : calcSawnVolumeM3(espessuraMm, larguraMm, comprimentoMm, pecas);
        const rendimentoPct = calcYieldPct(volumeSerradoM3, volumeTorosEntradaM3);
        const desperdicioSerrimM3 = calcWasteM3(volumeTorosEntradaM3, volumeSerradoM3);
        const valorEstimadoAoa = roundTo(
          toNumber(
            pickField(row, ['Valor', 'valorEstimadoAoa']),
            volumeSerradoM3 * defaultSpeciesPrice(especie)
          ),
          2
        );

        const item: ProductionBatch = {
          id: generateFirestoreSafeId('prod'),
          loteCode,
          sourceLogLoteCode: String(pickField(row, ['LoteToro', 'sourceLogLoteCode']) ?? '').trim(),
          dataProducao: toIsoDate(pickField(row, ['Data', 'dataProducao'])),
          especie,
          produto: String(pickField(row, ['Produto', 'Bitola']) ?? 'Tábuas').trim(),
          espessuraMm,
          larguraMm,
          comprimentoMm,
          pecas,
          volumeTorosEntradaM3,
          volumeSerradoM3,
          desperdicioSerrimM3,
          rendimentoPct,
          serraLinha: String(pickField(row, ['Serra', 'serraLinha']) ?? 'Serra Principal').trim(),
          valorEstimadoAoa,
          estado: String(pickField(row, ['Estado']) ?? 'Concluído').trim() === 'Em Curso' ? 'Em Curso' : 'Concluído',
          syncStatus: 'pending',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };

        const isDuplicate = existing.prodCodes.has(loteCode.toLowerCase());
        const error = volumeTorosEntradaM3 <= 0 ? 'Volume de entrada inválido' : undefined;
        result.productions.push({ rowNum, item, isDuplicate, error });
        result.totalRows += 1;
        if (error) result.errorCount += 1;
        else if (isDuplicate) result.duplicateCount += 1;
        else result.validNewCount += 1;
        return;
      }

      if (isLogSheet) {
        const especie = String(pickField(row, ['Especie', 'Espécie', 'Madeira']) ?? '').trim();
        if (!especie) return;
        const loteCode = String(
          pickField(row, ['Lote', 'loteCode', 'Codigo']) ?? `#TR-IMP-${rowNum}`
        ).trim();
        const comprimentoM = toNumber(
          pickField(row, ['Comprimento', 'Comp. (m)', 'Comprimento (m)', 'comprimentoM']),
          4.5
        );
        const diametroCm = toNumber(
          pickField(row, ['Diametro', 'Ø (cm)', 'Diametro (cm)', 'diametroCm']),
          65
        );
        const quantidade = Math.max(
          1,
          Math.round(toNumber(pickField(row, ['Quantidade', 'Qtd', 'Toros']), 1))
        );
        const rawVol = toNumber(pickField(row, ['Volume', 'Volume (m3)', 'Cubagem', 'volumeM3']), 0);
        const volumeM3 =
          rawVol > 0 ? roundTo(rawVol, 2) : calcLogVolumeM3(comprimentoM, diametroCm, quantidade);
        const custoUnit = toNumber(
          pickField(row, ['CustoUnitario', 'Custo Unit. (Kz/m3)', 'custoUnitarioAoa']),
          defaultSpeciesCost(especie)
        );
        const rawTotal = toNumber(
          pickField(row, ['CustoTotal', 'Custo Total (Kz)', 'Total (AOA)', 'custoTotalAoa']),
          0
        );
        const custoTotalAoa = rawTotal > 0 ? roundTo(rawTotal, 2) : roundTo(volumeM3 * custoUnit, 2);

        const item: LogIntake = {
          id: generateFirestoreSafeId('log'),
          loteCode,
          dataEntrada: toIsoDate(pickField(row, ['Data', 'dataEntrada'])),
          especie,
          fornecedor: String(
            pickField(row, ['Fornecedor', 'Concessao', 'Origem']) ?? 'Concessão Florestal'
          ).trim(),
          comprimentoM,
          diametroCm,
          quantidade,
          volumeM3,
          custoUnitarioAoa: custoUnit,
          custoTotalAoa,
          estado: 'Recebido',
          syncStatus: 'pending',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };

        const isDuplicate = existing.logCodes.has(loteCode.toLowerCase());
        const error =
          comprimentoM <= 0 || diametroCm <= 0 || volumeM3 <= 0
            ? 'Dimensões ou cubagem inválidas'
            : undefined;
        result.logIntakes.push({ rowNum, item, isDuplicate, error });
        result.totalRows += 1;
        if (error) result.errorCount += 1;
        else if (isDuplicate) result.duplicateCount += 1;
        else result.validNewCount += 1;
      }
    });
  }

  return result;
}

export function exportWorkbookToXlsx(params: {
  sawmillName: string;
  exchangeRate: number;
  logIntakes: LogIntake[];
  productions: ProductionBatch[];
  stockItems: StockItem[];
  sales: SaleOrder[];
  clients?: ClientRecord[];
  woodSpecies?: WoodSpeciesRecord[];
  fileName?: string;
}): void {
  const { sawmillName, exchangeRate, logIntakes, productions, stockItems, sales } = params;
  const wb = XLSX.utils.book_new();

  const totalLogM3 = roundTo(logIntakes.reduce((a, b) => a + b.volumeM3, 0), 2);
  const totalProdOutM3 = roundTo(productions.reduce((a, b) => a + b.volumeSerradoM3, 0), 2);
  const totalStockM3 = roundTo(stockItems.reduce((a, b) => a + b.volumeM3, 0), 2);
  const totalStockAoa = roundTo(stockItems.reduce((a, b) => a + b.valorStockAoa, 0), 2);
  const totalSalesM3 = roundTo(sales.reduce((a, b) => a + b.volumeM3, 0), 2);
  const totalSalesAoa = roundTo(sales.reduce((a, b) => a + b.totalAoa, 0), 2);

  // Sheet 1: Resumo & Metadados Cambiais
  const summaryRows = [
    { Parametro: 'Serração', Valor: sawmillName, Unidade: '' },
    { Parametro: 'Data de Emissão', Valor: todayIsoDate(), Unidade: 'ISO' },
    { Parametro: 'Taxa de Câmbio (1 USD = X Kz)', Valor: exchangeRate, Unidade: 'AOA/USD' },
    { Parametro: 'Volume Entrada de Toros', Valor: totalLogM3, Unidade: 'm³' },
    { Parametro: 'Volume Madeira Serrada (Produção)', Valor: totalProdOutM3, Unidade: 'm³' },
    { Parametro: 'Stock Disponível', Valor: totalStockM3, Unidade: 'm³' },
    { Parametro: 'Valorização do Stock (AOA)', Valor: totalStockAoa, Unidade: 'Kz' },
    {
      Parametro: 'Valorização do Stock (USD)',
      Valor: convertAoaToUsd(totalStockAoa, exchangeRate),
      Unidade: 'USD',
    },
    { Parametro: 'Volume Vendido', Valor: totalSalesM3, Unidade: 'm³' },
    { Parametro: 'Faturação Total (AOA)', Valor: totalSalesAoa, Unidade: 'Kz' },
    {
      Parametro: 'Faturação Total (USD)',
      Valor: convertAoaToUsd(totalSalesAoa, exchangeRate),
      Unidade: 'USD',
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Resumo_Cambial');

  // Sheet 2: Entrada_Toros
  const logRows = logIntakes.map((r) => ({
    Lote: r.loteCode,
    Data: r.dataEntrada,
    Especie: r.especie,
    Fornecedor: r.fornecedor,
    'Comprimento (m)': r.comprimentoM,
    'Diametro (cm)': r.diametroCm,
    Quantidade: r.quantidade,
    'Volume (m3)': r.volumeM3,
    'Custo Unitario (AOA/m3)': r.custoUnitarioAoa,
    'Custo Total (AOA)': r.custoTotalAoa,
    'Contravalor (USD)': convertAoaToUsd(r.custoTotalAoa, exchangeRate),
    Estado: r.estado,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logRows), 'Entrada_Toros');

  // Sheet 3: Producao_Corte
  const prodRows = productions.map((r) => ({
    Lote: r.loteCode,
    LoteToro: r.sourceLogLoteCode,
    Data: r.dataProducao,
    Especie: r.especie,
    Produto: r.produto,
    'Espessura (mm)': r.espessuraMm,
    'Largura (mm)': r.larguraMm,
    'Comprimento (mm)': r.comprimentoMm,
    Pecas: r.pecas,
    'Entrada Toros (m3)': r.volumeTorosEntradaM3,
    'Madeira Serrada (m3)': r.volumeSerradoM3,
    'Desperdicio Serrim (m3)': r.desperdicioSerrimM3,
    'Rendimento (%)': r.rendimentoPct,
    Serra: r.serraLinha,
    'Valor Estimado (AOA)': r.valorEstimadoAoa,
    'Contravalor (USD)': convertAoaToUsd(r.valorEstimadoAoa, exchangeRate),
    Estado: r.estado,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(prodRows), 'Producao_Corte');

  // Sheet 4: Stock_Madeira
  const stockRows = stockItems.map((r) => ({
    SKU: r.sku,
    Especie: r.especie,
    Produto: r.produto,
    'Bitola (mm)': r.bitolaLabel,
    Pecas: r.pecas,
    'Volume (m3)': r.volumeM3,
    'Preco Unitario (AOA/m3)': r.precoUnitarioAoa,
    'Valor Stock (AOA)': r.valorStockAoa,
    'Contravalor (USD)': convertAoaToUsd(r.valorStockAoa, exchangeRate),
    Localizacao: r.localizacao,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stockRows), 'Stock_Madeira');

  // Sheet 5: Vendas_Clientes
  const saleRows = sales.map((r) => ({
    Fatura: r.faturaCode,
    Data: r.dataVenda,
    Cliente: r.clienteNome,
    NIF: r.clienteNif,
    Cidade: r.clienteCidade,
    Especie: r.especie,
    Material: r.materialDesc,
    Pecas: r.pecas,
    'Volume (m3)': r.volumeM3,
    'Preco Unitario (AOA/m3)': r.precoUnitarioAoa,
    'Total (AOA)': r.totalAoa,
    'Contravalor (USD)': convertAoaToUsd(r.totalAoa, exchangeRate),
    Estado: r.estado,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(saleRows), 'Vendas_Clientes');

  if (params.clients && params.clients.length > 0) {
    const clientRows = params.clients.map((c) => ({
      Nome: c.nome,
      NIF: c.nif,
      Telefone: c.telefone,
      Email: c.email,
      Cidade: c.cidade,
      Endereco: c.endereco,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(clientRows), 'Clientes_Cadastrados');
  }

  if (params.woodSpecies && params.woodSpecies.length > 0) {
    const speciesRows = params.woodSpecies.map((sp) => ({
      Especie: sp.nome,
      NomeCientifico: sp.nomeCientifico,
      'Custo Toro (AOA/m3)': sp.defaultLogCostAoaPerM3,
      'Preco Serrado (AOA/m3)': sp.defaultSawnPriceAoaPerM3,
      'Rendimento Alvo (%)': sp.targetYieldPct,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(speciesRows), 'Especies_Florestais');
  }

  const outName = params.fileName || `Zcarp_Gest_${todayIsoDate()}.xlsx`;
  XLSX.writeFile(wb, outName);
}

export function exportSingleSheetXlsx(params: {
  sawmillName: string;
  exchangeRate: number;
  sheetName: string;
  rows: Array<Record<string, string | number>>;
  fileName: string;
  extraSheets?: Array<{
    sheetName: string;
    rows: Array<Record<string, string | number>>;
  }>;
}): void {
  const { sawmillName, exchangeRate, sheetName, rows, fileName, extraSheets } = params;
  const wb = XLSX.utils.book_new();

  const metaRows = [
    { Parametro: 'Serração', Valor: sawmillName },
    { Parametro: 'Data de Emissão', Valor: todayIsoDate() },
    { Parametro: 'Taxa de Câmbio (1 USD = X Kz)', Valor: exchangeRate },
    { Parametro: 'Mapa Exportado', Valor: sheetName },
    { Parametro: 'Total de Registos', Valor: rows.length },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(metaRows), 'Resumo_Mapa');

  const safeDataRows = rows.length > 0 ? rows : [{ Aviso: 'Sem registos para os filtros atuais' }];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(safeDataRows), sheetName.slice(0, 31));

  if (extraSheets) {
    for (const extra of extraSheets) {
      const safeExtra =
        extra.rows.length > 0 ? extra.rows : [{ Aviso: 'Sem registos disponíveis' }];
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(safeExtra),
        extra.sheetName.slice(0, 31)
      );
    }
  }

  XLSX.writeFile(wb, fileName);
}
