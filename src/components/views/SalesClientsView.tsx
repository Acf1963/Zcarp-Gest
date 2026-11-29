import React, { useMemo, useState } from 'react';
import {
  Banknote,
  FileSpreadsheet,
  FileText,
  Plus,
  Trash2,
  Truck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ClientRecord, SaleOrder, SaleStatus } from '../../types/sawmill';
import {
  convertAoaToUsd,
  formatAoa,
  formatDatePt,
  formatM3,
  formatUsd,
  formatUsdPlain,
  generateFirestoreSafeId,
  roundTo,
  todayIsoDate,
} from '../../utils/calculations';
import { exportSingleSheetXlsx } from '../../utils/xlsxService';
import { exportDeliveryNotePdf, exportStructuredPdf } from '../../utils/pdfService';

interface SalesClientsViewProps {
  searchQuery: string;
  exchangeRate: number;
  sawmillName: string;
  sales: SaleOrder[];
  clients: ClientRecord[];
  onOpenNewSale: () => void;
  onUpdateSaleStatus: (saleId: string, nextStatus: SaleStatus) => Promise<void>;
  onAddClient: (client: ClientRecord) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
}

export const SalesClientsView: React.FC<SalesClientsViewProps> = ({
  searchQuery,
  exchangeRate,
  sawmillName,
  sales,
  clients,
  onOpenNewSale,
  onUpdateSaleStatus,
  onAddClient,
  onDeleteClient,
}) => {
  const [showClientForm, setShowClientForm] = useState(false);
  const [nome, setNome] = useState('');
  const [nif, setNif] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [cidade, setCidade] = useState('Luanda');
  const [endereco, setEndereco] = useState('');
  const [clientError, setClientError] = useState<string | null>(null);
  const [savingClient, setSavingClient] = useState(false);

  const totalRevenueAoa = useMemo(
    () => roundTo(sales.reduce((sum, s) => sum + s.totalAoa, 0), 2),
    [sales]
  );
  const totalVolumeM3 = useMemo(
    () => roundTo(sales.reduce((sum, s) => sum + s.volumeM3, 0), 2),
    [sales]
  );

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sales;
    return sales.filter((s) =>
      `${s.clienteNome} ${s.clienteNif} ${s.clienteCidade} ${s.faturaCode} ${s.materialDesc} ${s.estado}`
        .toLowerCase()
        .includes(q)
    );
  }, [sales, searchQuery]);

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      `${c.nome} ${c.nif} ${c.telefone} ${c.email} ${c.cidade} ${c.endereco}`
        .toLowerCase()
        .includes(q)
    );
  }, [clients, searchQuery]);

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setClientError(null);
    const cleanName = nome.trim();
    const cleanNif = nif.trim() || '5000000000';
    if (cleanName.length < 2) {
      setClientError('Indique o nome ou razão social do cliente.');
      return;
    }
    if (clients.some((c) => c.nome.trim().toLowerCase() === cleanName.toLowerCase())) {
      setClientError('Já existe um cliente cadastrado com este nome.');
      return;
    }

    setSavingClient(true);
    try {
      const nowIso = new Date().toISOString();
      await onAddClient({
        id: generateFirestoreSafeId('cli'),
        nome: cleanName,
        nif: cleanNif,
        telefone: telefone.trim(),
        email: email.trim().toLowerCase(),
        cidade: cidade.trim() || 'Luanda',
        endereco: endereco.trim(),
        syncStatus: 'pending',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      });
      setNome('');
      setNif('');
      setTelefone('');
      setEmail('');
      setCidade('Luanda');
      setEndereco('');
      setShowClientForm(false);
    } finally {
      setSavingClient(false);
    }
  };

  const handleExportSalesXlsx = () => {
    exportSingleSheetXlsx({
      sawmillName,
      exchangeRate,
      sheetName: 'Vendas_Faturacao',
      rows: filteredSales.map((s) => ({
        Fatura: s.faturaCode,
        Data: s.dataVenda,
        Cliente: s.clienteNome,
        NIF: s.clienteNif,
        Cidade: s.clienteCidade,
        Especie: s.especie,
        Material: s.materialDesc,
        Pecas: s.pecas,
        'Volume (m3)': s.volumeM3,
        'Preco Unitario (AOA/m3)': s.precoUnitarioAoa,
        'Total (AOA)': s.totalAoa,
        'Contravalor (USD)': convertAoaToUsd(s.totalAoa, exchangeRate),
        Estado: s.estado,
      })),
      extraSheets: [
        {
          sheetName: 'Clientes_Cadastrados',
          rows: filteredClients.map((c) => ({
            Nome: c.nome,
            NIF: c.nif,
            Telefone: c.telefone,
            Email: c.email,
            Cidade: c.cidade,
            Endereco: c.endereco,
          })),
        },
      ],
      fileName: `Mapa_Vendas_Clientes_${todayIsoDate()}.xlsx`,
    });
  };

  const handleExportSalesPdf = () => {
    const filteredAoa = roundTo(filteredSales.reduce((a, b) => a + b.totalAoa, 0), 2);
    const filteredM3 = roundTo(filteredSales.reduce((a, b) => a + b.volumeM3, 0), 2);
    void exportStructuredPdf({
      sawmillName,
      title: 'Mapa de Vendas, Guias de Remessa & Carteira de Clientes',
      subtitle: `${filteredSales.length} venda(s) • ${filteredClients.length} cliente(s) cadastrado(s) • Volume: ${formatM3(filteredM3)}`,
      exchangeRate,
      kpis: [
        {
          label: 'Faturação Filtrada',
          value: formatAoa(filteredAoa),
          subvalue: `${formatUsdPlain(convertAoaToUsd(filteredAoa, exchangeRate))} USD`,
        },
        { label: 'Volume Expedido', value: formatM3(filteredM3), subvalue: `${filteredSales.length} guias` },
        { label: 'Clientes Cadastrados', value: String(filteredClients.length) },
      ],
      head: ['Fatura', 'Data', 'Cliente / NIF', 'Cidade', 'Material', 'Volume (m³)', 'Total (AOA)', 'Total (USD)', 'Estado'],
      body: filteredSales.map((s) => [
        s.faturaCode,
        formatDatePt(s.dataVenda),
        `${s.clienteNome} (${s.clienteNif})`,
        s.clienteCidade,
        s.materialDesc,
        formatM3(s.volumeM3),
        formatAoa(s.totalAoa),
        formatUsdPlain(convertAoaToUsd(s.totalAoa, exchangeRate)),
        s.estado,
      ]),
      filename: `Mapa_Vendas_Clientes_${todayIsoDate()}.pdf`,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h1 className="font-headline text-2xl font-bold text-light-on-surface">
            Vendas &amp; Clientes
          </h1>
          <p className="text-sm text-light-on-surface-variant mt-0.5">
            Cadastro de clientes, encomendas em m³ e emissão de guias de remessa em Kwanza e USD.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowClientForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-light-secondary text-light-on-secondary text-xs font-bold hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>Cadastrar Cliente</span>
          </button>

          <button
            type="button"
            onClick={handleExportSalesXlsx}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-primary hover:bg-white cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar XLSX</span>
          </button>

          <button
            type="button"
            onClick={handleExportSalesPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/85 border border-light-outline-variant text-xs font-bold text-light-secondary hover:bg-white cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewSale}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-bold hover:bg-light-primary-container whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Nova Venda</span>
          </button>
        </div>
      </section>

      {/* Register New Client Form */}
      {showClientForm && (
        <form
          onSubmit={handleCreateClient}
          className="glass-surface border border-light-primary/40 rounded-xl p-6 shadow-md flex flex-col gap-4"
        >
          <div className="flex items-center justify-between border-b border-light-outline-variant/70 pb-3">
            <div>
              <h2 className="font-headline text-xl font-semibold text-light-on-surface flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-light-secondary" aria-hidden="true" />
                <span>Cadastrar Novo Cliente</span>
              </h2>
              <p className="text-xs text-light-on-surface-variant mt-0.5">
                Os clientes cadastrados ficam disponíveis para preenchimento automático ao emitir novas vendas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowClientForm(false)}
              aria-label="Fechar formulário de cliente"
              className="p-1.5 rounded text-light-on-surface-variant hover:bg-white/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {clientError && (
            <div className="rounded-lg bg-light-error-container text-light-on-error-container px-4 py-2 text-xs font-bold">
              {clientError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Nome / Empresa *</span>
              <input
                type="text"
                required
                placeholder="Ex: Construtora Atlântico Lda"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">NIF</span>
              <input
                type="text"
                placeholder="5417029381"
                value={nif}
                onChange={(e) => setNif(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Telefone</span>
              <input
                type="tel"
                placeholder="+244 923 000 000"
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 font-mono text-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Email</span>
              <input
                type="email"
                placeholder="compras@cliente.ao"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Cidade / Província</span>
              <input
                type="text"
                placeholder="Luanda"
                value={cidade}
                onChange={(e) => setCidade(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-light-on-surface">Endereço / Zona</span>
              <input
                type="text"
                placeholder="Viana, Estrada de Catete"
                value={endereco}
                onChange={(e) => setEndereco(e.target.value)}
                className="rounded-lg border border-light-outline-variant bg-white/85 px-3 py-2 text-sm text-light-on-surface"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/70">
            <button
              type="button"
              onClick={() => setShowClientForm(false)}
              className="px-4 py-2 rounded-lg border border-light-outline-variant bg-white/85 text-xs font-bold text-light-on-surface cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingClient}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-xs font-bold hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              <span>{savingClient ? 'A guardar...' : 'Guardar Cliente'}</span>
            </button>
          </div>
        </form>
      )}

      {/* 3 KPIs */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Faturação Total
            </h2>
            <Banknote className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-base font-bold text-light-on-surface tabular-nums">
              {formatAoa(totalRevenueAoa)}
            </p>
            <p className="font-mono text-xs font-semibold text-light-secondary tabular-nums mt-0.5">
              {formatUsd(convertAoaToUsd(totalRevenueAoa, exchangeRate))}
            </p>
          </div>
        </article>

        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Volume Expedido
            </h2>
            <Truck className="w-5 h-5 text-light-secondary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-xl font-bold text-light-on-surface tabular-nums">
              {formatM3(totalVolumeM3)}
            </p>
            <p className="text-xs text-light-on-surface-variant mt-1">
              {sales.length} guia(s) emitida(s)
            </p>
          </div>
        </article>

        <article className="glass-card border border-light-outline-variant/80 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wide">
              Clientes Cadastrados
            </h2>
            <Users className="w-5 h-5 text-light-primary" aria-hidden="true" />
          </header>
          <div>
            <p className="font-mono text-xl font-bold text-light-on-surface tabular-nums">
              {clients.length}
            </p>
            <p className="text-xs text-light-on-surface-variant mt-1">
              Carteira sincronizada local &amp; cloud
            </p>
          </div>
        </article>
      </section>

      {/* Registered Clients Directory Table */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline text-xl font-semibold text-light-on-surface flex items-center gap-2">
            <Users className="w-5 h-5 text-light-primary" aria-hidden="true" />
            <span>Carteira de Clientes Cadastrados</span>
          </h2>
          <span className="font-mono text-xs text-light-on-surface-variant">
            {filteredClients.length} cliente(s)
          </span>
        </div>

        <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="glass-subtle border-b border-light-outline-variant/80">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Cliente &amp; NIF
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Contactos
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Localização
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-sm text-light-on-surface-variant">
                    Nenhum cliente encontrado. Clique em &ldquo;Cadastrar Cliente&rdquo; para adicionar.
                  </td>
                </tr>
              ) : (
                filteredClients.map((client) => (
                  <tr key={client.id} className="hover:bg-white/50">
                    <td className="px-4 py-3">
                      <div className="text-sm font-bold text-light-on-surface">{client.nome}</div>
                      <div className="font-mono text-xs text-light-on-surface-variant">
                        NIF: {client.nif}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                      <div className="font-mono">{client.telefone || '—'}</div>
                      <div>{client.email || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                      <div className="font-bold text-light-on-surface">{client.cidade}</div>
                      <div>{client.endereco || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteClient(client.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant bg-white/85 text-xs font-bold text-light-error hover:bg-light-error-container cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Remover</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sales & Orders Table */}
      <section className="glass-surface border border-light-outline-variant/80 rounded-xl p-4 lg:p-6 shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-xl font-semibold text-light-on-surface">
            Encomendas &amp; Guias de Remessa
          </h2>
          <span className="font-mono text-xs text-light-on-surface-variant">
            {filteredSales.length} registo(s)
          </span>
        </div>

        <div className="w-full overflow-x-auto glass-card border border-light-outline-variant/80 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead className="glass-subtle border-b border-light-outline-variant/80">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Cliente / NIF
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant">
                  Fatura &amp; Material
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Volume (m³)
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Total (AOA / USD)
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-center">
                  Estado
                </th>
                <th scope="col" className="px-4 py-2.5 text-xs font-bold text-light-on-surface-variant text-right">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-light-on-surface-variant">
                    Nenhuma venda encontrada para a pesquisa atual.
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-light-surface-container-low">
                    <td className="px-4 py-3">
                      <div className="text-sm font-bold text-light-on-surface">
                        {sale.clienteNome}
                      </div>
                      <div className="font-mono text-xs text-light-on-surface-variant">
                        NIF: {sale.clienteNif} • {sale.clienteCidade}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-sm font-semibold text-light-on-surface">
                        {sale.faturaCode}
                      </div>
                      <div className="text-xs text-light-on-surface-variant">
                        {sale.materialDesc} • {formatDatePt(sale.dataVenda)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                      {formatM3(sale.volumeM3)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                        {formatAoa(sale.totalAoa)}
                      </div>
                      <div className="font-mono text-xs text-light-secondary tabular-nums">
                        {formatUsd(convertAoaToUsd(sale.totalAoa, exchangeRate))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <select
                        aria-label={`Estado da fatura ${sale.faturaCode}`}
                        value={sale.estado}
                        disabled={sale.estado === 'Pago'}
                        onChange={(e) =>
                          onUpdateSaleStatus(sale.id, e.target.value as SaleStatus)
                        }
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold border-0 cursor-pointer ${
                          sale.estado === 'Aguarda Carga'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        <option value="Aguarda Carga">Aguarda Carga</option>
                        <option value="Expedido">Expedido</option>
                        <option value="Pago">Pago</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => exportDeliveryNotePdf(sale, exchangeRate, sawmillName)}
                        className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-primary hover:bg-light-surface-container cursor-pointer"
                      >
                        Guia PDF
                      </button>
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
