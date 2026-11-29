import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Upload,
  X,
} from 'lucide-react';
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
  convertAoaToUsd,
  formatAoa,
  formatM3,
  formatUsdPlain,
  roundTo,
  todayIsoDate,
} from '../utils/calculations';
import { parseXlsxFile, exportSingleSheetXlsx, exportWorkbookToXlsx } from '../utils/xlsxService';
import {
  exportClientsPdf,
  exportFullOperationalPdf,
  exportStructuredPdf,
  exportWoodSpeciesPdf,
} from '../utils/pdfService';

interface ImportExportModalProps {
  isOpen: boolean;
  initialTab: 'import' | 'export';
  onClose: () => void;
  sawmillName: string;
  exchangeRate: number;
  logIntakes: LogIntake[];
  productions: ProductionBatch[];
  stockItems: StockItem[];
  sales: SaleOrder[];
  clients: ClientRecord[];
  woodSpecies: WoodSpeciesRecord[];
  onConfirmImport: (parsed: ParsedImportResult) => Promise<{ inserted: number; skipped: number }>;
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  isOpen,
  initialTab,
  onClose,
  sawmillName,
  exchangeRate,
  logIntakes,
  productions,
  stockItems,
  sales,
  clients,
  woodSpecies,
  onConfirmImport,
}) => {
  const [activeTab, setActiveTab] = useState<'import' | 'export'>(initialTab);
  const [parsed, setParsed] = useState<ParsedImportResult | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [reportScope, setReportScope] = useState<
    'resumo' | 'stock' | 'vendas' | 'toros' | 'clientes' | 'especies'
  >('resumo');
  const [currencyMode, setCurrencyMode] = useState<'dual' | 'aoa'>('dual');
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setImportFeedback(null);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    setImportFeedback(null);
    try {
      const existing = {
        logCodes: new Set(logIntakes.map((l) => l.loteCode.trim().toLowerCase())),
        prodCodes: new Set(productions.map((p) => p.loteCode.trim().toLowerCase())),
        stockSkus: new Set(stockItems.map((s) => s.sku.trim().toLowerCase())),
        saleInvoices: new Set(sales.map((v) => v.faturaCode.trim().toLowerCase())),
      };
      const res = await parseXlsxFile(file, existing);
      setParsed(res);
    } catch (err) {
      setImportFeedback(
        err instanceof Error ? `Erro ao ler ficheiro XLSX: ${err.message}` : 'Erro ao processar XLSX.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmImportClick = async () => {
    if (!parsed || parsed.validNewCount === 0) return;
    setImporting(true);
    try {
      const { inserted, skipped } = await onConfirmImport(parsed);
      setImportFeedback(
        `Importação concluída: ${inserted} registo(s) adicionado(s), ${skipped} duplicado(s) ignorado(s).`
      );
      setParsed(null);
    } finally {
      setImporting(false);
    }
  };

  const handleExportXlsx = () => {
    if (reportScope === 'clientes') {
      exportSingleSheetXlsx({
        sawmillName,
        exchangeRate,
        sheetName: 'Cadastro_Clientes',
        rows: clients.map((c) => ({
          Nome: c.nome,
          NIF: c.nif,
          Telefone: c.telefone,
          Email: c.email,
          Cidade: c.cidade,
          Endereco: c.endereco,
        })),
        fileName: `Cadastro_Clientes_${todayIsoDate()}.xlsx`,
      });
      return;
    }

    if (reportScope === 'especies') {
      exportSingleSheetXlsx({
        sawmillName,
        exchangeRate,
        sheetName: 'Cadastro_Especies',
        rows: woodSpecies.map((sp) => ({
          Especie: sp.nome,
          NomeCientifico: sp.nomeCientifico,
          'Custo Toro (AOA/m3)': sp.defaultLogCostAoaPerM3,
          'Preco Serrado (AOA/m3)': sp.defaultSawnPriceAoaPerM3,
          'Contravalor Serrado (USD/m3)': convertAoaToUsd(sp.defaultSawnPriceAoaPerM3, exchangeRate),
          'Rendimento Alvo (%)': sp.targetYieldPct,
        })),
        fileName: `Cadastro_Especies_${todayIsoDate()}.xlsx`,
      });
      return;
    }

    exportWorkbookToXlsx({
      sawmillName,
      exchangeRate,
      logIntakes,
      productions,
      stockItems,
      sales,
      clients,
      woodSpecies,
    });
  };

  const handleExportPdf = () => {
    if (reportScope === 'clientes') {
      void exportClientsPdf({
        sawmillName,
        exchangeRate,
        clients,
      });
      return;
    }

    if (reportScope === 'especies') {
      void exportWoodSpeciesPdf({
        sawmillName,
        exchangeRate,
        woodSpecies,
      });
      return;
    }

    if (reportScope === 'resumo') {
      exportFullOperationalPdf({
        sawmillName,
        exchangeRate,
        logIntakes,
        productions,
        stockItems,
        sales,
      });
      return;
    }

    if (reportScope === 'stock') {
      const totalM3 = roundTo(stockItems.reduce((a, b) => a + b.volumeM3, 0), 2);
      const totalAoa = roundTo(stockItems.reduce((a, b) => a + b.valorStockAoa, 0), 2);
      exportStructuredPdf({
        sawmillName,
        title: 'Inventário Completo de Madeira Serrada (m³)',
        subtitle: `Total em estaleiro: ${formatM3(totalM3)} • ${stockItems.length} referências`,
        exchangeRate,
        kpis: [
          { label: 'Volume Total Stock', value: formatM3(totalM3) },
          {
            label: 'Valorização (AOA)',
            value: formatAoa(totalAoa),
            subvalue:
              currencyMode === 'dual'
                ? `${formatUsdPlain(convertAoaToUsd(totalAoa, exchangeRate))} USD`
                : undefined,
          },
        ],
        head:
          currencyMode === 'dual'
            ? ['SKU', 'Espécie', 'Produto', 'Bitola (mm)', 'Peças', 'Volume (m³)', 'Valor (AOA)', 'Contravalor (USD)', 'Local']
            : ['SKU', 'Espécie', 'Produto', 'Bitola (mm)', 'Peças', 'Volume (m³)', 'Valor (AOA)', 'Local'],
        body: stockItems.map((s) =>
          currencyMode === 'dual'
            ? [
                s.sku,
                s.especie,
                s.produto,
                s.bitolaLabel,
                s.pecas,
                formatM3(s.volumeM3),
                formatAoa(s.valorStockAoa),
                formatUsdPlain(convertAoaToUsd(s.valorStockAoa, exchangeRate)),
                s.localizacao,
              ]
            : [
                s.sku,
                s.especie,
                s.produto,
                s.bitolaLabel,
                s.pecas,
                formatM3(s.volumeM3),
                formatAoa(s.valorStockAoa),
                s.localizacao,
              ]
        ),
        filename: `Inventario_Stock_${todayIsoDate()}.pdf`,
      });
      return;
    }

    if (reportScope === 'toros') {
      const totalM3 = roundTo(logIntakes.reduce((a, b) => a + b.volumeM3, 0), 2);
      const totalAoa = roundTo(logIntakes.reduce((a, b) => a + b.custoTotalAoa, 0), 2);
      exportStructuredPdf({
        sawmillName,
        title: 'Mapa de Entrada de Toros & Cubagem (m³)',
        subtitle: `Lotes registados: ${logIntakes.length} • Volume total: ${formatM3(totalM3)}`,
        exchangeRate,
        kpis: [
          { label: 'Cubagem Total', value: formatM3(totalM3) },
          {
            label: 'Custo Total (AOA)',
            value: formatAoa(totalAoa),
            subvalue:
              currencyMode === 'dual'
                ? `${formatUsdPlain(convertAoaToUsd(totalAoa, exchangeRate))} USD`
                : undefined,
          },
        ],
        head:
          currencyMode === 'dual'
            ? ['Lote', 'Espécie', 'Fornecedor', 'Dimensões', 'Cubagem (m³)', 'Total (AOA)', 'Total (USD)', 'Estado']
            : ['Lote', 'Espécie', 'Fornecedor', 'Dimensões', 'Cubagem (m³)', 'Total (AOA)', 'Estado'],
        body: logIntakes.map((l) =>
          currencyMode === 'dual'
            ? [
                l.loteCode,
                l.especie,
                l.fornecedor,
                `${l.comprimentoM}m × ${l.diametroCm}cm × ${l.quantidade}`,
                formatM3(l.volumeM3),
                formatAoa(l.custoTotalAoa),
                formatUsdPlain(convertAoaToUsd(l.custoTotalAoa, exchangeRate)),
                l.estado,
              ]
            : [
                l.loteCode,
                l.especie,
                l.fornecedor,
                `${l.comprimentoM}m × ${l.diametroCm}cm × ${l.quantidade}`,
                formatM3(l.volumeM3),
                formatAoa(l.custoTotalAoa),
                l.estado,
              ]
        ),
        filename: `Entrada_Toros_${todayIsoDate()}.pdf`,
      });
      return;
    }

    const totalM3 = roundTo(sales.reduce((a, b) => a + b.volumeM3, 0), 2);
    const totalAoa = roundTo(sales.reduce((a, b) => a + b.totalAoa, 0), 2);
    exportStructuredPdf({
      sawmillName,
      title: 'Mapa de Vendas & Faturação (AOA + USD)',
      subtitle: `Guias emitidas: ${sales.length} • Volume expedido: ${formatM3(totalM3)}`,
      exchangeRate,
      kpis: [
        { label: 'Volume Expedido', value: formatM3(totalM3) },
        {
          label: 'Faturação (AOA)',
          value: formatAoa(totalAoa),
          subvalue:
            currencyMode === 'dual'
              ? `${formatUsdPlain(convertAoaToUsd(totalAoa, exchangeRate))} USD`
              : undefined,
        },
      ],
      head:
        currencyMode === 'dual'
          ? ['Fatura', 'Cliente', 'NIF', 'Material', 'Volume (m³)', 'Total (AOA)', 'Total (USD)', 'Estado']
          : ['Fatura', 'Cliente', 'NIF', 'Material', 'Volume (m³)', 'Total (AOA)', 'Estado'],
      body: sales.map((s) =>
        currencyMode === 'dual'
          ? [
              s.faturaCode,
              s.clienteNome,
              s.clienteNif,
              s.materialDesc,
              formatM3(s.volumeM3),
              formatAoa(s.totalAoa),
              formatUsdPlain(convertAoaToUsd(s.totalAoa, exchangeRate)),
              s.estado,
            ]
          : [
              s.faturaCode,
              s.clienteNome,
              s.clienteNif,
              s.materialDesc,
              formatM3(s.volumeM3),
              formatAoa(s.totalAoa),
              s.estado,
            ]
      ),
      filename: `Vendas_Faturacao_${todayIsoDate()}.pdf`,
    });
  };

  // Build unified preview rows from parsed result
  const previewRows = parsed
    ? [
        ...parsed.logIntakes.map((r) => ({
          key: `log-${r.rowNum}`,
          rowNum: r.rowNum,
          sheet: 'Entrada Toros',
          especie: `${r.item.loteCode} • ${r.item.especie}`,
          dims: `${r.item.comprimentoM}m × ${r.item.diametroCm}cm × ${r.item.quantidade}`,
          vol: r.item.volumeM3,
          aoa: r.item.custoTotalAoa,
          isDuplicate: r.isDuplicate,
          error: r.error,
        })),
        ...parsed.productions.map((r) => ({
          key: `prod-${r.rowNum}`,
          rowNum: r.rowNum,
          sheet: 'Produção',
          especie: `${r.item.loteCode} • ${r.item.especie}`,
          dims: `${r.item.espessuraMm}×${r.item.larguraMm}mm (${r.item.rendimentoPct}%)`,
          vol: r.item.volumeSerradoM3,
          aoa: r.item.valorEstimadoAoa,
          isDuplicate: r.isDuplicate,
          error: r.error,
        })),
        ...parsed.stockItems.map((r) => ({
          key: `stk-${r.rowNum}`,
          rowNum: r.rowNum,
          sheet: 'Stock',
          especie: `${r.item.sku} • ${r.item.especie}`,
          dims: r.item.bitolaLabel,
          vol: r.item.volumeM3,
          aoa: r.item.valorStockAoa,
          isDuplicate: r.isDuplicate,
          error: r.error,
        })),
        ...parsed.sales.map((r) => ({
          key: `sale-${r.rowNum}`,
          rowNum: r.rowNum,
          sheet: 'Vendas',
          especie: `${r.item.faturaCode} • ${r.item.clienteNome}`,
          dims: r.item.materialDesc,
          vol: r.item.volumeM3,
          aoa: r.item.totalAoa,
          isDuplicate: r.isDuplicate,
          error: r.error,
        })),
      ].slice(0, 50)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-export-modal-title"
    >
      <section className="glass-surface text-light-on-surface border border-white/60 rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col my-auto">
        {/* Modal Header */}
        <header className="flex items-start justify-between gap-4 px-6 py-4 border-b border-light-outline-variant/80 glass-card">
          <div>
            <h2
              id="import-export-modal-title"
              className="font-headline text-xl font-bold text-light-on-surface"
            >
              Importar / Exportar Folhas XLSX &amp; PDF
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Pré-visualize folhas Excel (.xlsx) carregadas sem duplicar registos ou exporte relatórios em AOA e USD.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 rounded text-light-on-surface-variant hover:bg-white/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Mode Switcher Tabs */}
        <div className="px-6 pt-3 border-b border-light-outline-variant/80 glass-subtle flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`px-4 py-2 border-b-2 text-sm font-bold whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'import'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            Importar XLSX (Pré-visualização)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`px-4 py-2 border-b-2 text-sm font-bold whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'export'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            Exportar XLSX / PDF
          </button>
        </div>

        {/* Tab 1: Import XLSX */}
        {activeTab === 'import' ? (
          <div className="p-6 flex flex-col gap-4 max-h-[65vh] overflow-y-auto">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 glass-card border border-light-outline-variant/80 rounded-xl p-4">
              <div className="flex items-center gap-3">
                <FileSpreadsheet className="w-8 h-8 text-light-primary shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-sm font-bold text-light-on-surface">
                    {parsed ? parsed.fileName : 'Selecionar ficheiro Excel (.xlsx)'}
                  </div>
                  <div className="text-xs text-light-on-surface-variant">
                    {parsed
                      ? `${parsed.totalRows} linhas lidas • ${parsed.validNewCount} novas • ${parsed.duplicateCount} duplicadas • ${parsed.errorCount} erros`
                      : 'Suporta folhas Entrada_Toros, Producao_Corte, Stock_Madeira, Vendas_Clientes e Configuracoes.'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={parsing}
                className="inline-flex items-center gap-2 px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-sm font-bold text-light-primary hover:bg-light-surface-container cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{parsing ? 'A ler...' : parsed ? 'Trocar Ficheiro' : 'Carregar .xlsx'}</span>
              </button>
            </div>

            {importFeedback && (
              <div className="rounded-lg bg-success-container text-on-success-container px-4 py-3 text-sm font-bold">
                {importFeedback}
              </div>
            )}

            {parsed && parsed.detectedExchangeRate && (
              <div className="rounded-lg bg-warning-container text-on-warning-container px-4 py-2 text-xs font-bold">
                Taxa de câmbio detetada no ficheiro Excel: 1 USD = {parsed.detectedExchangeRate.toFixed(2)} Kz (será aplicada na importação).
              </div>
            )}

            {parsed && previewRows.length > 0 && (
              <div className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-3 py-2 text-xs font-bold text-light-on-surface-variant">Linha</th>
                      <th className="px-3 py-2 text-xs font-bold text-light-on-surface-variant">Folha</th>
                      <th className="px-3 py-2 text-xs font-bold text-light-on-surface-variant">Lote / Espécie</th>
                      <th className="px-3 py-2 text-xs font-bold text-light-on-surface-variant">Dimensões / Material</th>
                      <th className="px-3 py-2 text-xs font-bold text-light-on-surface-variant text-right">Volume (m³)</th>
                      <th className="px-3 py-2 text-xs font-bold text-light-on-surface-variant text-right">Valor (AOA)</th>
                      <th className="px-3 py-2 text-xs font-bold text-light-on-surface-variant text-center">Validação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant font-mono text-xs">
                    {previewRows.map((row) => (
                      <tr key={row.key} className="hover:bg-light-surface-container-low">
                        <td className="px-3 py-2 text-light-on-surface-variant">{String(row.rowNum).padStart(2, '0')}</td>
                        <td className="px-3 py-2 font-body text-light-on-surface-variant">{row.sheet}</td>
                        <td className="px-3 py-2 font-body font-bold text-light-on-surface">{row.especie}</td>
                        <td className="px-3 py-2 text-light-on-surface-variant">{row.dims}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-bold text-light-primary">
                          {formatM3(row.vol)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatAoa(row.aoa)}</td>
                        <td className="px-3 py-2 text-center font-body">
                          {row.error ? (
                            <span className="text-light-error font-bold">{row.error}</span>
                          ) : row.isDuplicate ? (
                            <span className="text-warning font-bold">Duplicado</span>
                          ) : (
                            <span className="text-success font-bold">Novo</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          /* Tab 2: Export XLSX / PDF */
          <div className="p-6 flex flex-col gap-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-light-on-surface">Tipo de Relatório</span>
                <select
                  value={reportScope}
                  onChange={(e) => setReportScope(e.target.value as typeof reportScope)}
                  className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
                >
                  <option value="resumo">Resumo Mensal de Produção &amp; Stock</option>
                  <option value="stock">Inventário Completo por Espécie (m³)</option>
                  <option value="vendas">Mapa de Vendas &amp; Faturação (AOA + USD)</option>
                  <option value="toros">Entrada de Toros &amp; Cubagem (m³)</option>
                  <option value="clientes">Cadastro de Clientes</option>
                  <option value="especies">Cadastro de Espécies de Madeira</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-light-on-surface">Moeda no Relatório</span>
                <select
                  value={currencyMode}
                  onChange={(e) => setCurrencyMode(e.target.value as typeof currencyMode)}
                  className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-sm text-light-on-surface"
                >
                  <option value="dual">Dupla Moeda (AOA + Contravalor USD)</option>
                  <option value="aoa">Apenas Kwanza (AOA / Kz)</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleExportXlsx}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-sm font-bold text-light-primary cursor-pointer"
              >
                <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
                <span>Descarregar Workbook .XLSX</span>
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-sm font-bold text-light-secondary cursor-pointer"
              >
                <FileText className="w-5 h-5" aria-hidden="true" />
                <span>Descarregar Relatório .PDF</span>
              </button>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-light-outline-variant/80 glass-subtle">
          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
            Taxa aplicada: 1 USD = {exchangeRate.toFixed(2).replace('.', ',')} Kz
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-sm font-bold text-light-on-surface hover:bg-light-surface-container cursor-pointer"
            >
              Fechar
            </button>
            {activeTab === 'import' && (
              <button
                type="button"
                disabled={!parsed || parsed.validNewCount === 0 || importing}
                onClick={handleConfirmImportClick}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>
                  {importing
                    ? 'A importar...'
                    : parsed
                      ? `Confirmar Importação (${parsed.validNewCount})`
                      : 'Confirmar Importação'}
                </span>
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  );
};
