import React, { useMemo, useState } from 'react';
import { Calendar, FileSpreadsheet, FileText, PieChart, Trees, Wallet } from 'lucide-react';
import type {
  ClientRecord,
  LogIntake,
  ProductionBatch,
  SaleOrder,
  StockItem,
  WoodSpeciesRecord,
} from '../../types/sawmill';
import {
  convertAoaToUsd,
  formatAoa,
  formatM3,
  formatPct,
  formatUsd,
  formatUsdPlain,
  roundTo,
  todayIsoDate,
} from '../../utils/calculations';
import { exportSingleSheetXlsx, exportWorkbookToXlsx } from '../../utils/xlsxService';
import {
  exportClientsPdf,
  exportFullOperationalPdf,
  exportStructuredPdf,
  exportWoodSpeciesPdf,
} from '../../utils/pdfService';

interface ReportsViewProps {
  sawmillName: string;
  exchangeRate: number;
  logIntakes: LogIntake[];
  productions: ProductionBatch[];
  stockItems: StockItem[];
  sales: SaleOrder[];
  clients: ClientRecord[];
  woodSpecies: WoodSpeciesRecord[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  sawmillName,
  exchangeRate,
  logIntakes,
  productions,
  stockItems,
  sales,
  clients,
  woodSpecies,
}) => {
  const [period, setPeriod] = useState('all');

  const totalProdIn = useMemo(
    () => roundTo(productions.reduce((a, b) => a + b.volumeTorosEntradaM3, 0), 2),
    [productions]
  );
  const totalProdOut = useMemo(
    () => roundTo(productions.reduce((a, b) => a + b.volumeSerradoM3, 0), 2),
    [productions]
  );
  const globalYield = totalProdIn > 0 ? roundTo((totalProdOut / totalProdIn) * 100, 1) : 0;

  const totalStockValueAoa = useMemo(
    () => roundTo(stockItems.reduce((a, b) => a + b.valorStockAoa, 0), 2),
    [stockItems]
  );

  const speciesStats = useMemo(() => {
    const map = new Map<
      string,
      { species: string; inM3: number; outM3: number; stockM3: number }
    >();

    for (const p of productions) {
      const cur = map.get(p.especie) || { species: p.especie, inM3: 0, outM3: 0, stockM3: 0 };
      cur.inM3 += p.volumeTorosEntradaM3;
      cur.outM3 += p.volumeSerradoM3;
      map.set(p.especie, cur);
    }
    for (const s of stockItems) {
      const cur = map.get(s.especie) || { species: s.especie, inM3: 0, outM3: 0, stockM3: 0 };
      cur.stockM3 += s.volumeM3;
      map.set(s.especie, cur);
    }

    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        yieldPct: entry.inM3 > 0 ? roundTo((entry.outM3 / entry.inM3) * 100, 1) : 0,
      }))
      .sort((a, b) => b.yieldPct - a.yieldPct);
  }, [productions, stockItems]);

  const leadingSpecies = speciesStats[0] || {
    species: 'Mussivi',
    stockM3: 0,
    yieldPct: 0,
  };

  const handleExportProductionPdf = () => {
    exportStructuredPdf({
      sawmillName,
      title: 'Mapa de Produção, Serrim & Rendimento por Espécie',
      subtitle: `Toros processados: ${formatM3(totalProdIn)} • Madeira serrada: ${formatM3(totalProdOut)} • Rendimento: ${formatPct(globalYield)}`,
      exchangeRate,
      kpis: [
        { label: 'Entrada Toros', value: formatM3(totalProdIn) },
        { label: 'Madeira Serrada', value: formatM3(totalProdOut) },
        { label: 'Rendimento Global', value: formatPct(globalYield) },
      ],
      head: ['Lote', 'Espécie', 'Produto', 'Toros (m³)', 'Serrado (m³)', 'Serrim (m³)', 'Rendimento', 'Estado'],
      body: productions.map((p) => [
        p.loteCode,
        p.especie,
        p.produto,
        formatM3(p.volumeTorosEntradaM3),
        formatM3(p.volumeSerradoM3),
        formatM3(p.desperdicioSerrimM3),
        formatPct(p.rendimentoPct),
        p.estado,
      ]),
      filename: `Mapa_Producao_Rendimento_${todayIsoDate()}.pdf`,
    });
  };

  const handleExportFinancialPdf = () => {
    const totalSalesAoa = roundTo(sales.reduce((a, b) => a + b.totalAoa, 0), 2);
    const totalLogCostAoa = roundTo(logIntakes.reduce((a, b) => a + b.custoTotalAoa, 0), 2);
    const marginAoa = roundTo(totalSalesAoa - totalLogCostAoa, 2);

    exportStructuredPdf({
      sawmillName,
      title: 'Balancete Financeiro (AOA + Contravalor USD)',
      subtitle: 'Resumo consolidado de faturação, custos de aquisição de toros e valorização de inventário.',
      exchangeRate,
      kpis: [
        {
          label: 'Faturação (Vendas)',
          value: formatAoa(totalSalesAoa),
          subvalue: `${formatUsdPlain(convertAoaToUsd(totalSalesAoa, exchangeRate))} USD`,
        },
        {
          label: 'Custos de Toros',
          value: formatAoa(totalLogCostAoa),
          subvalue: `${formatUsdPlain(convertAoaToUsd(totalLogCostAoa, exchangeRate))} USD`,
        },
        {
          label: 'Saldo Operacional',
          value: formatAoa(marginAoa),
          subvalue: `${formatUsdPlain(convertAoaToUsd(marginAoa, exchangeRate))} USD`,
        },
        {
          label: 'Stock Valorizado',
          value: formatAoa(totalStockValueAoa),
          subvalue: `${formatUsdPlain(convertAoaToUsd(totalStockValueAoa, exchangeRate))} USD`,
        },
      ],
      head: ['Fatura', 'Cliente', 'Volume (m³)', 'Total (AOA)', 'Contravalor (USD)', 'Estado'],
      body: sales.map((s) => [
        s.faturaCode,
        s.clienteNome,
        formatM3(s.volumeM3),
        formatAoa(s.totalAoa),
        formatUsdPlain(convertAoaToUsd(s.totalAoa, exchangeRate)),
        s.estado,
      ]),
      filename: `Balancete_Financeiro_${todayIsoDate()}.pdf`,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header with Zcarp Gest Brand Logo & Period Filter */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/Lgtp_ZC_01_36e3ef70.jpg`}
            alt={`Logotipo ${sawmillName}`}
            referrerPolicy="no-referrer"
            className="w-12 h-12 object-contain rounded-xl bg-white p-1 border border-light-outline-variant shadow-sm shrink-0"
          />
          <div>
            <h1 className="font-headline text-2xl font-bold text-light-on-surface">
              Relatórios &amp; Exportação
            </h1>
            <p className="text-sm text-light-on-surface-variant mt-0.5">
              Mapas oficiais com cabeçalho e logotipo {sawmillName}, valorização de stock e exportação XLSX / PDF.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 bg-white/85 border border-light-outline-variant rounded-lg px-3 py-1.5">
            <Calendar className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
            <select
              aria-label="Período do relatório"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="border-0 bg-transparent p-0 text-xs font-bold text-light-on-surface focus:outline-none cursor-pointer"
            >
              <option value="all">Acumulado 2026</option>
              <option value="2026-11">Novembro 2026</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() =>
              exportWorkbookToXlsx({
                sawmillName,
                exchangeRate,
                logIntakes,
                productions,
                stockItems,
                sales,
                clients,
                woodSpecies,
                fileName: `Zcarp_Gest_Workbook_Completo_${todayIsoDate()}.xlsx`,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-primary hover:bg-white cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar XLSX</span>
          </button>

          <button
            type="button"
            onClick={() =>
              exportFullOperationalPdf({
                sawmillName,
                exchangeRate,
                logIntakes,
                productions,
                stockItems,
                sales,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-secondary hover:bg-white cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>
        </div>
      </section>

      {/* 3 Summary KPI Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Rendimento Global
            </h2>
            <PieChart className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-xl font-bold text-light-primary tabular-nums">
              {formatPct(globalYield)}
            </p>
            <p className="text-xs text-light-on-surface-variant mt-1">
              {formatM3(totalProdOut)} serrados de {formatM3(totalProdIn)} em toros
            </p>
          </div>
        </article>

        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Valorização do Stock
            </h2>
            <Wallet className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-base font-bold text-light-on-surface tabular-nums">
              {formatAoa(totalStockValueAoa)}
            </p>
            <p className="font-mono text-xs font-semibold text-light-secondary tabular-nums mt-0.5">
              {formatUsd(convertAoaToUsd(totalStockValueAoa, exchangeRate))}
            </p>
          </div>
        </article>

        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Espécie Líder
            </h2>
            <Trees className="w-5 h-5 text-light-secondary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-headline text-xl font-bold text-light-on-surface">
              {leadingSpecies.species}
            </p>
            <p className="text-xs text-light-on-surface-variant mt-1">
              {formatM3(leadingSpecies.stockM3)} em stock • {formatPct(leadingSpecies.yieldPct)} rendimento
            </p>
          </div>
        </article>
      </section>

      {/* Yield by Species Breakdown */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div>
          <h2 className="font-headline text-xl font-semibold text-light-on-surface">
            Rendimento de Corte por Espécie
          </h2>
          <p className="text-xs text-light-on-surface-variant">
            Percentagem de aproveitamento entre volume bruto de toro e madeira serrada.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {speciesStats.map((sp, idx) => (
            <div
              key={sp.species}
              className="glass-card border border-light-outline-variant/80 rounded-xl p-4 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-light-on-surface">{sp.species}</span>
                <span
                  className={`font-mono text-sm font-bold tabular-nums ${
                    idx < 2 ? 'text-light-primary' : 'text-light-secondary'
                  }`}
                >
                  {formatPct(sp.yieldPct)}
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-light-surface-container overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    idx < 2 ? 'bg-light-primary' : 'bg-light-secondary'
                  }`}
                  style={{ width: `${Math.min(100, sp.yieldPct)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Exportable Reports Table */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <h2 className="font-headline text-xl font-semibold text-light-on-surface">
          Mapas Disponíveis para Exportação
        </h2>

        <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="glass-subtle border-b border-light-outline-variant/80">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Relatório
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Âmbito
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Exportar
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              <tr className="hover:bg-light-surface-container-low">
                <td className="px-4 py-3 text-sm font-bold text-light-on-surface">
                  Mapa Mensal de Produção &amp; Rendimento
                </td>
                <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                  Toros vs Madeira Serrada (m³, serrim e %)
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        exportWorkbookToXlsx({
                          sawmillName,
                          exchangeRate,
                          logIntakes,
                          productions,
                          stockItems,
                          sales,
                          clients,
                          woodSpecies,
                          fileName: `Mapa_Producao_${todayIsoDate()}.xlsx`,
                        })
                      }
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-primary hover:bg-light-surface-container cursor-pointer"
                    >
                      XLSX
                    </button>
                    <button
                      type="button"
                      onClick={handleExportProductionPdf}
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-secondary hover:bg-light-surface-container cursor-pointer"
                    >
                      PDF
                    </button>
                  </div>
                </td>
              </tr>

              <tr className="hover:bg-light-surface-container-low">
                <td className="px-4 py-3 text-sm font-bold text-light-on-surface">
                  Balancete Financeiro (AOA + Contravalor USD)
                </td>
                <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                  Vendas, custos de toros, valorização e taxa cambial aplicada
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        exportWorkbookToXlsx({
                          sawmillName,
                          exchangeRate,
                          logIntakes,
                          productions,
                          stockItems,
                          sales,
                          clients,
                          woodSpecies,
                          fileName: `Balancete_Financeiro_${todayIsoDate()}.xlsx`,
                        })
                      }
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-primary hover:bg-light-surface-container cursor-pointer"
                    >
                      XLSX
                    </button>
                    <button
                      type="button"
                      onClick={handleExportFinancialPdf}
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-secondary hover:bg-light-surface-container cursor-pointer"
                    >
                      PDF
                    </button>
                  </div>
                </td>
              </tr>

              <tr className="hover:bg-light-surface-container-low">
                <td className="px-4 py-3 text-sm font-bold text-light-on-surface">
                  Relatório Executivo Completo
                </td>
                <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                  Indicadores consolidados de stock, produção e vendas (com logotipo oficial)
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        exportWorkbookToXlsx({
                          sawmillName,
                          exchangeRate,
                          logIntakes,
                          productions,
                          stockItems,
                          sales,
                          clients,
                          woodSpecies,
                          fileName: `Relatorio_Executivo_${todayIsoDate()}.xlsx`,
                        })
                      }
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-primary hover:bg-light-surface-container cursor-pointer"
                    >
                      XLSX
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportFullOperationalPdf({
                          sawmillName,
                          exchangeRate,
                          logIntakes,
                          productions,
                          stockItems,
                          sales,
                        })
                      }
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-secondary hover:bg-light-surface-container cursor-pointer"
                    >
                      PDF
                    </button>
                  </div>
                </td>
              </tr>

              <tr className="hover:bg-light-surface-container-low">
                <td className="px-4 py-3 text-sm font-bold text-light-on-surface">
                  Cadastro de Clientes
                </td>
                <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                  {clients.length} cliente(s) registado(s) com NIF, contactos, cidade e endereço
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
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
                        })
                      }
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-primary hover:bg-light-surface-container cursor-pointer"
                    >
                      XLSX
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportClientsPdf({
                          sawmillName,
                          exchangeRate,
                          clients,
                        })
                      }
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-secondary hover:bg-light-surface-container cursor-pointer"
                    >
                      PDF
                    </button>
                  </div>
                </td>
              </tr>

              <tr className="hover:bg-light-surface-container-low">
                <td className="px-4 py-3 text-sm font-bold text-light-on-surface">
                  Cadastro de Espécies de Madeira
                </td>
                <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                  {woodSpecies.length} espécie(s) registada(s) com custo de toro, preço serrado e rendimento alvo
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        exportSingleSheetXlsx({
                          sawmillName,
                          exchangeRate,
                          sheetName: 'Cadastro_Especies',
                          rows: woodSpecies.map((sp) => ({
                            Especie: sp.nome,
                            NomeCientifico: sp.nomeCientifico,
                            'Custo Toro (AOA/m3)': sp.defaultLogCostAoaPerM3,
                            'Preco Serrado (AOA/m3)': sp.defaultSawnPriceAoaPerM3,
                            'Contravalor Serrado (USD/m3)': convertAoaToUsd(
                              sp.defaultSawnPriceAoaPerM3,
                              exchangeRate
                            ),
                            'Rendimento Alvo (%)': sp.targetYieldPct,
                          })),
                          fileName: `Cadastro_Especies_${todayIsoDate()}.xlsx`,
                        })
                      }
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-primary hover:bg-light-surface-container cursor-pointer"
                    >
                      XLSX
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportWoodSpeciesPdf({
                          sawmillName,
                          exchangeRate,
                          woodSpecies,
                        })
                      }
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-secondary hover:bg-light-surface-container cursor-pointer"
                    >
                      PDF
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
