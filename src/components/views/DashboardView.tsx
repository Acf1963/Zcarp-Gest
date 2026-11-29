import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Calendar,
  FileSpreadsheet,
  FileText,
  Hammer,
  Package,
  Trees,
} from 'lucide-react';
import type {
  LogIntake,
  ProductionBatch,
  SaleOrder,
  StockItem,
  WoodSpeciesRecord,
} from '../../types/sawmill';
import {
  WOOD_SPECIES_CATALOG,
  convertAoaToUsd,
  formatAoa,
  formatDatePt,
  formatM3,
  formatPct,
  formatUsd,
  formatUsdPlain,
  roundTo,
  todayIsoDate,
} from '../../utils/calculations';
import { exportSingleSheetXlsx } from '../../utils/xlsxService';
import { exportStructuredPdf } from '../../utils/pdfService';

interface DashboardViewProps {
  sawmillName: string;
  searchQuery: string;
  exchangeRate: number;
  logIntakes: LogIntake[];
  productions: ProductionBatch[];
  stockItems: StockItem[];
  sales: SaleOrder[];
  woodSpecies: WoodSpeciesRecord[];
}

interface MovementRow {
  id: string;
  dateIso: string;
  code: string;
  operation: string;
  operationTone: 'primary' | 'secondary' | 'neutral';
  species: string;
  title: string;
  subtitle: string;
  volumeM3: number;
  amountAoa: number;
  status: string;
  statusTone: 'success' | 'warning';
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  sawmillName,
  searchQuery,
  exchangeRate,
  logIntakes,
  productions,
  stockItems,
  sales,
  woodSpecies,
}) => {
  const [periodFilter, setPeriodFilter] = useState<'all' | '2026-11' | '2026-10'>('all');
  const [speciesFilter, setSpeciesFilter] = useState<string>('all');

  const speciesOptions = useMemo(() => {
    const names = new Set<string>(
      woodSpecies.length > 0
        ? woodSpecies.map((s) => s.nome)
        : WOOD_SPECIES_CATALOG.map((s) => s.name)
    );
    logIntakes.forEach((l) => names.add(l.especie));
    productions.forEach((p) => names.add(p.especie));
    stockItems.forEach((s) => names.add(s.especie));
    sales.forEach((s) => names.add(s.especie));
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [woodSpecies, logIntakes, productions, stockItems, sales]);

  const totalStockM3 = useMemo(
    () => roundTo(stockItems.reduce((sum, s) => sum + s.volumeM3, 0), 2),
    [stockItems]
  );
  const totalStockPieces = useMemo(
    () => stockItems.reduce((sum, s) => sum + s.pecas, 0),
    [stockItems]
  );
  const totalLogCount = useMemo(
    () => logIntakes.reduce((sum, l) => sum + l.quantidade, 0),
    [logIntakes]
  );

  const totalIntakeM3 = useMemo(
    () => roundTo(logIntakes.reduce((sum, l) => sum + l.volumeM3, 0), 2),
    [logIntakes]
  );

  const totalProdOutM3 = useMemo(
    () => roundTo(productions.reduce((sum, p) => sum + p.volumeSerradoM3, 0), 2),
    [productions]
  );
  const totalProdInM3 = useMemo(
    () => roundTo(productions.reduce((sum, p) => sum + p.volumeTorosEntradaM3, 0), 2),
    [productions]
  );
  const avgYieldPct = useMemo(
    () => (totalProdInM3 > 0 ? roundTo((totalProdOutM3 / totalProdInM3) * 100, 1) : 0),
    [totalProdInM3, totalProdOutM3]
  );

  const totalRevenueAoa = useMemo(
    () => roundTo(sales.reduce((sum, v) => sum + v.totalAoa, 0), 2),
    [sales]
  );
  const totalRevenueUsd = convertAoaToUsd(totalRevenueAoa, exchangeRate);

  const movements = useMemo<MovementRow[]>(() => {
    const rows: MovementRow[] = [
      ...sales.map((s) => ({
        id: `sale-${s.id}`,
        dateIso: s.dataVenda,
        code: s.faturaCode,
        operation: 'Venda / Expedição',
        operationTone: 'primary' as const,
        species: s.especie,
        title: s.materialDesc,
        subtitle: `${s.clienteNome} • ${s.clienteCidade}`,
        volumeM3: s.volumeM3,
        amountAoa: s.totalAoa,
        status: s.estado,
        statusTone: s.estado === 'Aguarda Carga' ? ('warning' as const) : ('success' as const),
      })),
      ...logIntakes.map((l) => ({
        id: `log-${l.id}`,
        dateIso: l.dataEntrada,
        code: l.loteCode,
        operation: 'Entrada de Toros',
        operationTone: 'secondary' as const,
        species: l.especie,
        title: `${l.especie} (${l.quantidade} Toros)`,
        subtitle: l.fornecedor,
        volumeM3: l.volumeM3,
        amountAoa: l.custoTotalAoa,
        status: l.estado,
        statusTone: l.estado === 'Em Corte' ? ('warning' as const) : ('success' as const),
      })),
      ...productions.map((p) => ({
        id: `prod-${p.id}`,
        dateIso: p.dataProducao,
        code: p.loteCode,
        operation: 'Produção / Corte',
        operationTone: 'neutral' as const,
        species: p.especie,
        title: `${p.especie} (${p.produto})`,
        subtitle: `${p.serraLinha} • Rend. ${formatPct(p.rendimentoPct)}`,
        volumeM3: p.volumeSerradoM3,
        amountAoa: p.valorEstimadoAoa,
        status: p.syncStatus === 'pending' ? 'A Sincronizar' : p.estado,
        statusTone: p.syncStatus === 'pending' ? ('warning' as const) : ('success' as const),
      })),
    ];

    const q = searchQuery.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (speciesFilter !== 'all' && r.species.toLowerCase() !== speciesFilter.toLowerCase()) {
          return false;
        }
        if (periodFilter !== 'all' && !r.dateIso.startsWith(periodFilter)) {
          return false;
        }
        if (q) {
          const hay = `${r.code} ${r.operation} ${r.species} ${r.title} ${r.subtitle}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [sales, logIntakes, productions, speciesFilter, periodFilter, searchQuery]);

  const handleExportDashboardXlsx = () => {
    exportSingleSheetXlsx({
      sawmillName,
      exchangeRate,
      sheetName: 'Movimentos_Dashboard',
      rows: movements.map((m) => ({
        Codigo: m.code,
        Data: m.dateIso,
        Operacao: m.operation,
        Especie: m.species,
        Descricao: m.title,
        Origem_Cliente: m.subtitle,
        'Volume (m3)': m.volumeM3,
        'Valor (AOA)': m.amountAoa,
        'Contravalor (USD)': convertAoaToUsd(m.amountAoa, exchangeRate),
        Estado: m.status,
      })),
      fileName: `Mapa_Dashboard_Movimentos_${todayIsoDate()}.xlsx`,
    });
  };

  const handleExportDashboardPdf = () => {
    void exportStructuredPdf({
      sawmillName,
      title: 'Dashboard — Mapa Consolidado de Movimentos',
      subtitle: `Stock Total: ${formatM3(totalStockM3)} • Produção: ${formatM3(totalProdOutM3)} (${formatPct(avgYieldPct)}) • ${movements.length} movimento(s)`,
      exchangeRate,
      kpis: [
        { label: 'Stock Total', value: formatM3(totalStockM3), subvalue: `${totalStockPieces} peças` },
        { label: 'Entrada Toros', value: formatM3(totalIntakeM3), subvalue: `${logIntakes.length} lote(s)` },
        { label: 'Produção Serrada', value: formatM3(totalProdOutM3), subvalue: `Rend. ${formatPct(avgYieldPct)}` },
        {
          label: 'Receita Acumulada',
          value: formatAoa(totalRevenueAoa),
          subvalue: `${formatUsdPlain(totalRevenueUsd)} USD`,
        },
      ],
      head: ['Lote / Doc', 'Data', 'Operação', 'Espécie & Origem/Cliente', 'Volume (m³)', 'Valor (AOA)', 'Valor (USD)', 'Estado'],
      body: movements.map((m) => [
        m.code,
        formatDatePt(m.dateIso),
        m.operation,
        `${m.title} — ${m.subtitle}`,
        formatM3(m.volumeM3),
        formatAoa(m.amountAoa),
        formatUsdPlain(convertAoaToUsd(m.amountAoa, exchangeRate)),
        m.status,
      ]),
      filename: `Mapa_Dashboard_${todayIsoDate()}.pdf`,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Page Header + Date / Species Filter Bar */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/Lgtp_ZC_01_36e3ef70.jpg`}
            alt={`Logotipo ${sawmillName}`}
            referrerPolicy="no-referrer"
            className="w-12 h-12 object-contain rounded-xl bg-white p-1 border border-light-outline-variant shadow-sm shrink-0"
          />
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-light-primary">
              {sawmillName}
            </div>
            <h1 className="font-headline text-2xl font-bold text-light-on-surface leading-tight">
              Dashboard / Resumo
            </h1>
            <p className="text-sm text-light-on-surface-variant mt-0.5">
              Visão geral de stock em m³, rendimento de corte e faturação em Kwanza e USD.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 bg-white/85 border border-light-outline-variant rounded-lg px-3 py-1.5">
            <Calendar className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
            <select
              aria-label="Filtrar por período"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value as typeof periodFilter)}
              className="border-0 bg-transparent p-0 text-xs font-bold text-light-on-surface focus:outline-none cursor-pointer"
            >
              <option value="all">Todos os Registos</option>
              <option value="2026-11">Novembro 2026</option>
              <option value="2026-10">Outubro 2026</option>
            </select>
          </label>

          <label className="flex items-center gap-2 bg-white/85 border border-light-outline-variant rounded-lg px-3 py-1.5">
            <Trees className="w-4 h-4 text-light-secondary" aria-hidden="true" />
            <select
              aria-label="Filtrar por espécie"
              value={speciesFilter}
              onChange={(e) => setSpeciesFilter(e.target.value)}
              className="border-0 bg-transparent p-0 text-xs font-bold text-light-on-surface focus:outline-none cursor-pointer"
            >
              <option value="all">Todas as Espécies</option>
              {speciesOptions.map((spName) => (
                <option key={spName} value={spName}>
                  {spName}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleExportDashboardXlsx}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-primary hover:bg-white cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar XLSX</span>
          </button>

          <button
            type="button"
            onClick={handleExportDashboardPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-secondary hover:bg-white cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>
        </div>
      </section>

      {/* 4 KPI Cards Grid */}
      <section aria-label="Indicadores Principais" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Stock Total
            </h2>
            <Package className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-xl font-bold text-light-on-surface tabular-nums">
              {formatM3(totalStockM3)}
            </p>
            <p className="text-xs text-light-on-surface-variant mt-1">
              {totalStockPieces.toLocaleString('pt-PT')} peças serradas • {totalLogCount} toros
            </p>
          </div>
        </article>

        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Entrada de Toros
            </h2>
            <Trees className="w-5 h-5 text-light-secondary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-xl font-bold text-light-on-surface tabular-nums">
              {formatM3(totalIntakeM3)}
            </p>
            <p className="text-xs text-success font-bold mt-1">
              {logIntakes.length} lote(s) registado(s)
            </p>
          </div>
        </article>

        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Produção
            </h2>
            <Hammer className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-xl font-bold text-light-on-surface tabular-nums">
              {formatM3(totalProdOutM3)}
            </p>
            <p className="text-xs text-light-on-surface-variant mt-1">
              Rendimento médio: <span className="font-mono font-bold text-light-primary">{formatPct(avgYieldPct)}</span>
            </p>
          </div>
        </article>

        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Receita Acumulada
            </h2>
            <Banknote className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-base font-bold text-light-on-surface tabular-nums">
              {formatAoa(totalRevenueAoa)}
            </p>
            <p className="font-mono text-xs font-semibold text-light-secondary tabular-nums mt-0.5">
              {formatUsd(totalRevenueUsd)}
            </p>
          </div>
        </article>
      </section>

      {/* Recent Movements Table */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-xl font-semibold text-light-on-surface">
              Movimentos Recentes
            </h2>
            <p className="text-xs text-light-on-surface-variant">
              Entradas de toros, lotes serrados e expedições com contravalor automático em USD.
            </p>
          </div>
          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
            {movements.length} registo(s) exibido(s)
          </span>
        </div>

        <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="glass-subtle border-b border-light-outline-variant/80">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Data / Lote
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Operação
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Espécie &amp; Origem/Cliente
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Volume (m³)
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Valor (AOA / USD)
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-center">
                  Estado
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {movements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-light-on-surface-variant">
                    Nenhum movimento encontrado para os filtros atuais.
                  </td>
                </tr>
              ) : (
                movements.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-white/55 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="font-mono text-sm font-semibold text-light-on-surface">
                        {row.code}
                      </div>
                      <div className="text-xs text-light-on-surface-variant">
                        {formatDatePt(row.dateIso)}
                      </div>
                    </td>
                    <td
                      className={`px-4 py-3 text-xs font-bold ${
                        row.operationTone === 'primary'
                          ? 'text-light-primary'
                          : row.operationTone === 'secondary'
                            ? 'text-light-secondary'
                            : 'text-light-on-surface'
                      }`}
                    >
                      {row.operation}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm font-bold text-light-on-surface">{row.title}</div>
                      <div className="text-xs text-light-on-surface-variant">{row.subtitle}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                      {formatM3(row.volumeM3)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                        {formatAoa(row.amountAoa)}
                      </div>
                      <div className="font-mono text-xs text-light-secondary tabular-nums">
                        {formatUsd(convertAoaToUsd(row.amountAoa, exchangeRate))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          row.statusTone === 'warning'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
