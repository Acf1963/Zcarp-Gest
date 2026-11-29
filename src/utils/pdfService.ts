import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ClientRecord,
  LogIntake,
  ProductionBatch,
  SaleOrder,
  StockItem,
  WoodSpeciesRecord,
} from '../types/sawmill';
import {
  convertAoaToUsd,
  formatAoa,
  formatDatePt,
  formatM3,
  formatPct,
  formatUsdPlain,
  roundTo,
  todayIsoDate,
} from './calculations';

export interface PdfReportKpi {
  label: string;
  value: string;
  subvalue?: string;
}

const LOGO_PUBLIC_PATH = `${import.meta.env.BASE_URL}assets/aistudio/Lgtp_ZC_01_36e3ef70.jpg`;
let cachedLogoDataUrl: string | null = null;
let logoLoadPromise: Promise<string | null> | null = null;

export async function loadLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  if (logoLoadPromise) return logoLoadPromise;

  logoLoadPromise = (async () => {
    try {
      if (typeof fetch === 'undefined' || typeof FileReader === 'undefined') {
        return null;
      }
      const res = await fetch(LOGO_PUBLIC_PATH);
      if (!res.ok) return null;
      const blob = await res.blob();
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () =>
          resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (dataUrl) {
        cachedLogoDataUrl = dataUrl;
      }
      return dataUrl;
    } catch {
      return null;
    } finally {
      logoLoadPromise = null;
    }
  })();

  return logoLoadPromise;
}

export function preloadPdfLogo(): void {
  void loadLogoDataUrl();
}

export async function exportStructuredPdf(params: {
  sawmillName: string;
  title: string;
  subtitle: string;
  exchangeRate: number;
  kpis: PdfReportKpi[];
  head: string[];
  body: Array<Array<string | number>>;
  filename: string;
  landscape?: boolean;
}): Promise<void> {
  const { sawmillName, title, subtitle, exchangeRate, kpis, head, body, filename, landscape = true } =
    params;

  const logoDataUrl = await loadLogoDataUrl();

  const doc = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Brand header bar (#042F1A)
  doc.setFillColor(4, 47, 26);
  doc.rect(0, 0, pageWidth, 26, 'F');

  let textStartX = 14;
  if (logoDataUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(14, 4, 18, 18, 2, 2, 'F');
      doc.addImage(logoDataUrl, 'JPEG', 15, 5, 16, 16);
      textStartX = 36;
    } catch {
      textStartX = 14;
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(sawmillName, textStartX, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(title, textStartX, 18);

  const issueText = `Emissão: ${formatDatePt(todayIsoDate())}  |  Câmbio: 1 USD = ${exchangeRate.toFixed(2)} Kz`;
  doc.text(issueText, pageWidth - 14, 14, { align: 'right' });

  // Subtitle
  doc.setTextColor(69, 71, 69);
  doc.setFontSize(9.5);
  doc.text(subtitle, 14, 34);

  // Summary KPI Cards
  let startY = 39;
  if (kpis.length > 0) {
    const gap = 4;
    const totalW = pageWidth - 28;
    const boxW = (totalW - gap * (kpis.length - 1)) / kpis.length;
    kpis.forEach((kpi, idx) => {
      const x = 14 + idx * (boxW + gap);
      doc.setFillColor(250, 248, 245);
      doc.setDrawColor(211, 205, 194);
      doc.roundedRect(x, startY, boxW, 18, 2, 2, 'FD');

      doc.setTextColor(93, 95, 92);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(kpi.label.toUpperCase(), x + 3, startY + 5.5);

      doc.setTextColor(26, 28, 26);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.text(kpi.value, x + 3, startY + 11.5);

      if (kpi.subvalue) {
        doc.setTextColor(127, 85, 51);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.text(kpi.subvalue, x + 3, startY + 16);
      }
    });
    startY += 24;
  }

  autoTable(doc, {
    startY,
    head: [head],
    body: body.length > 0 ? body : [[...head.map((_, i) => (i === 0 ? 'Sem registos' : '—'))]],
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [26, 28, 26],
      lineColor: [211, 205, 194],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [4, 47, 26],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [245, 242, 236],
    },
    margin: { left: 14, right: 14, bottom: 16 },
    didDrawPage: () => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(120, 122, 118);
      doc.text(
        `${sawmillName} • Documento gerado em ${formatDatePt(todayIsoDate())}`,
        14,
        pageHeight - 8
      );
      const pageCount = doc.getNumberOfPages();
      doc.text(`Página ${pageCount}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
    },
  });

  doc.save(filename);
}

export async function exportFullOperationalPdf(params: {
  sawmillName: string;
  exchangeRate: number;
  logIntakes: LogIntake[];
  productions: ProductionBatch[];
  stockItems: StockItem[];
  sales: SaleOrder[];
}): Promise<void> {
  const { sawmillName, exchangeRate, logIntakes, productions, stockItems, sales } = params;
  const totalStockM3 = roundTo(stockItems.reduce((a, b) => a + b.volumeM3, 0), 2);
  const totalStockAoa = roundTo(stockItems.reduce((a, b) => a + b.valorStockAoa, 0), 2);
  const totalSalesM3 = roundTo(sales.reduce((a, b) => a + b.volumeM3, 0), 2);
  const totalSalesAoa = roundTo(sales.reduce((a, b) => a + b.totalAoa, 0), 2);
  const totalInM3 = roundTo(productions.reduce((a, b) => a + b.volumeTorosEntradaM3, 0), 2);
  const totalOutM3 = roundTo(productions.reduce((a, b) => a + b.volumeSerradoM3, 0), 2);
  const avgYield = totalInM3 > 0 ? roundTo((totalOutM3 / totalInM3) * 100, 1) : 0;

  await exportStructuredPdf({
    sawmillName,
    title: 'Relatório Executivo — Produção, Stock e Faturação (AOA / USD)',
    subtitle: `Toros recebidos: ${logIntakes.length} lotes • Produção serrada: ${formatM3(totalOutM3)} • Rendimento global: ${formatPct(avgYield)}`,
    exchangeRate,
    kpis: [
      {
        label: 'Stock Disponível',
        value: formatM3(totalStockM3),
        subvalue: `${stockItems.reduce((a, b) => a + b.pecas, 0)} peças`,
      },
      {
        label: 'Valorização do Stock',
        value: formatAoa(totalStockAoa),
        subvalue: `${formatUsdPlain(convertAoaToUsd(totalStockAoa, exchangeRate))} USD`,
      },
      {
        label: 'Volume Expedido',
        value: formatM3(totalSalesM3),
        subvalue: `${sales.length} guias emitidas`,
      },
      {
        label: 'Faturação Total',
        value: formatAoa(totalSalesAoa),
        subvalue: `${formatUsdPlain(convertAoaToUsd(totalSalesAoa, exchangeRate))} USD`,
      },
    ],
    head: ['Fatura', 'Data', 'Cliente / NIF', 'Material', 'Volume', 'Total (AOA)', 'Total (USD)', 'Estado'],
    body: sales.map((s) => [
      s.faturaCode,
      formatDatePt(s.dataVenda),
      `${s.clienteNome} (${s.clienteNif})`,
      s.materialDesc,
      formatM3(s.volumeM3),
      formatAoa(s.totalAoa),
      formatUsdPlain(convertAoaToUsd(s.totalAoa, exchangeRate)),
      s.estado,
    ]),
    filename: `Zcarp_Gest_Relatorio_${todayIsoDate()}.pdf`,
  });
}

export async function exportDeliveryNotePdf(
  sale: SaleOrder,
  exchangeRate: number,
  sawmillName: string
): Promise<void> {
  const usdTotal = convertAoaToUsd(sale.totalAoa, exchangeRate);
  await exportStructuredPdf({
    sawmillName,
    title: `Guia de Remessa & Fatura ${sale.faturaCode}`,
    subtitle: `Cliente: ${sale.clienteNome} • NIF: ${sale.clienteNif} • Destino: ${sale.clienteCidade}`,
    exchangeRate,
    landscape: false,
    kpis: [
      { label: 'Volume Expedido', value: formatM3(sale.volumeM3), subvalue: `${sale.pecas} peças` },
      { label: 'Total (AOA)', value: formatAoa(sale.totalAoa), subvalue: `Estado: ${sale.estado}` },
      {
        label: 'Contravalor (USD)',
        value: `${formatUsdPlain(usdTotal)} USD`,
        subvalue: `1 USD = ${exchangeRate.toFixed(2)} Kz`,
      },
    ],
    head: [
      'Fatura',
      'Data',
      'Espécie',
      'Material',
      'Peças',
      'Volume (m³)',
      'Unitário (Kz/m³)',
      'Total (AOA)',
      'Total (USD)',
    ],
    body: [
      [
        sale.faturaCode,
        formatDatePt(sale.dataVenda),
        sale.especie,
        sale.materialDesc,
        sale.pecas,
        formatM3(sale.volumeM3),
        formatAoa(sale.precoUnitarioAoa),
        formatAoa(sale.totalAoa),
        formatUsdPlain(usdTotal),
      ],
    ],
    filename: `Guia_Remessa_${sale.faturaCode.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`,
  });
}

export async function exportClientsPdf(params: {
  sawmillName: string;
  exchangeRate: number;
  clients: ClientRecord[];
}): Promise<void> {
  const { sawmillName, exchangeRate, clients } = params;
  const citiesCount = new Set(clients.map((c) => c.cidade.trim()).filter(Boolean)).size;
  await exportStructuredPdf({
    sawmillName,
    title: 'Cadastro de Clientes',
    subtitle: `${clients.length} cliente(s) registado(s) em ${citiesCount} cidade(s) / localidade(s)`,
    exchangeRate,
    kpis: [
      { label: 'Clientes Cadastrados', value: String(clients.length) },
      { label: 'Localidades', value: String(citiesCount) },
      { label: 'Data de Emissão', value: formatDatePt(todayIsoDate()) },
    ],
    head: ['Nome / Razão Social', 'NIF', 'Telefone', 'Email', 'Cidade', 'Endereço'],
    body: clients.map((c) => [
      c.nome,
      c.nif || '—',
      c.telefone || '—',
      c.email || '—',
      c.cidade || '—',
      c.endereco || '—',
    ]),
    filename: `Cadastro_Clientes_${todayIsoDate()}.pdf`,
  });
}

export async function exportWoodSpeciesPdf(params: {
  sawmillName: string;
  exchangeRate: number;
  woodSpecies: WoodSpeciesRecord[];
}): Promise<void> {
  const { sawmillName, exchangeRate, woodSpecies } = params;
  const avgTargetYield =
    woodSpecies.length > 0
      ? roundTo(woodSpecies.reduce((acc, sp) => acc + sp.targetYieldPct, 0) / woodSpecies.length, 1)
      : 0;

  await exportStructuredPdf({
    sawmillName,
    title: 'Cadastro de Espécies de Madeira',
    subtitle: `${woodSpecies.length} espécie(s) florestal(is) com custos base, preços e rendimento alvo`,
    exchangeRate,
    kpis: [
      { label: 'Espécies Cadastradas', value: String(woodSpecies.length) },
      { label: 'Rendimento Alvo Médio', value: formatPct(avgTargetYield) },
      { label: 'Taxa de Câmbio', value: `1 USD = ${exchangeRate.toFixed(2)} Kz` },
    ],
    head: [
      'Espécie',
      'Nome Científico',
      'Custo Toro (AOA/m³)',
      'Preço Serrado (AOA/m³)',
      'Serrado (USD/m³)',
      'Rendimento Alvo',
    ],
    body: woodSpecies.map((sp) => [
      sp.nome,
      sp.nomeCientifico || '—',
      formatAoa(sp.defaultLogCostAoaPerM3),
      formatAoa(sp.defaultSawnPriceAoaPerM3),
      `${formatUsdPlain(convertAoaToUsd(sp.defaultSawnPriceAoaPerM3, exchangeRate))} USD`,
      formatPct(sp.targetYieldPct),
    ]),
    filename: `Cadastro_Especies_${todayIsoDate()}.pdf`,
  });
}
