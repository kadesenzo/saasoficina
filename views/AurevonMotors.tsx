import React, { useState, useEffect, useMemo } from 'react';
import {
  CarFront,
  Plus,
  Search,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  Wrench,
  Users,
  CheckCircle2,
  X,
  MessageCircle,
  Sparkles,
  Tag
} from 'lucide-react';
import {
  DealershipExpense,
  DealershipLead,
  DealershipSale,
  DealershipVehicle,
  Employee,
  FinancialTransaction,
  PaymentMethod,
  TransactionType,
  UserSession
} from '../types';
import {
  appendAuditLog,
  readWorkshopData,
  writeWorkshopData
} from '../src/utils/workshopHelpers';
import { getVehicleDaysInStock } from '../src/utils/aurevonMonitor';

interface AurevonMotorsProps {
  session?: UserSession | null;
  syncData?: (key: string, data: any) => Promise<void>;
}

const EXPENSE_CATEGORIES: DealershipExpense['category'][] = [
  'REFORMA',
  'MECANICA',
  'FUNILARIA',
  'ESTETICA',
  'DOCUMENTACAO',
  'OUTRO'
];

export const AurevonMotors: React.FC<AurevonMotorsProps> = ({ session, syncData }) => {
  const tenant = session?.username || 'rafael';
  const activeUsername = session?.realUsername || session?.activeUser || 'Operador';

  const [tab, setTab] = useState<'ESTOQUE' | 'VENDAS' | 'LEADS'>('ESTOQUE');
  const [vehicles, setVehicles] = useState<DealershipVehicle[]>([]);
  const [sales, setSales] = useState<DealershipSale[]>([]);
  const [leads, setLeads] = useState<DealershipLead[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | DealershipVehicle['status']>('TODOS');

  // Modals
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [expenseTarget, setExpenseTarget] = useState<DealershipVehicle | null>(null);
  const [saleTarget, setSaleTarget] = useState<DealershipVehicle | null>(null);
  const [showAddLead, setShowAddLead] = useState(false);

  // Forms
  const [vehForm, setVehForm] = useState({
    brand: '',
    model: '',
    year: String(new Date().getFullYear()),
    plate: '',
    color: '',
    km: 45000,
    fuel: 'Flex',
    purchasePrice: 45000,
    askingPrice: 58000,
    fipePrice: 59000,
    entryDate: new Date().toISOString().slice(0, 10),
    status: 'DISPONIVEL' as DealershipVehicle['status'],
    notes: ''
  });

  const [expForm, setExpForm] = useState<{
    description: string;
    category: DealershipExpense['category'];
    amount: number;
  }>({
    description: '',
    category: 'REFORMA',
    amount: 0
  });

  const [saleForm, setSaleForm] = useState({
    clientName: '',
    clientPhone: '',
    salesperson: activeUsername,
    salePrice: 0,
    commissionRate: 2,
    paymentMethod: PaymentMethod.PIX
  });

  const [leadForm, setLeadForm] = useState({
    clientName: '',
    phone: '',
    desiredModel: '',
    maxBudget: 65000,
    salesperson: activeUsername,
    notes: ''
  });

  const persist = async (key: string, value: any) => {
    writeWorkshopData(tenant, key, value);
    if (syncData) {
      await syncData(key, value);
    }
  };

  const loadData = () => {
    setVehicles(readWorkshopData<DealershipVehicle[]>(tenant, 'motors_vehicles', []));
    setSales(readWorkshopData<DealershipSale[]>(tenant, 'motors_sales', []));
    setLeads(readWorkshopData<DealershipLead[]>(tenant, 'motors_leads', []));
    setEmployees(readWorkshopData<Employee[]>(tenant, 'employees', []));
    setTransactions(readWorkshopData<FinancialTransaction[]>(tenant, 'transactions', []));
  };

  useEffect(() => {
    loadData();
    window.addEventListener('kaen_storage_updated', loadData);
    return () => window.removeEventListener('kaen_storage_updated', loadData);
  }, [tenant]);

  const getExpensesTotal = (v: DealershipVehicle) =>
    (v.expenses || []).reduce((acc, e) => acc + (e.amount || 0), 0);

  // KPIs
  const kpis = useMemo(() => {
    const activeStock = vehicles.filter((v) => v.status !== 'VENDIDO');
    const capitalImobilizado = activeStock.reduce(
      (sum, v) => sum + (v.purchasePrice || 0) + getExpensesTotal(v),
      0
    );
    const stalled60 = activeStock.filter((v) => getVehicleDaysInStock(v) >= 60);
    const stalled30 = activeStock.filter((v) => getVehicleDaysInStock(v) >= 30);
    const totalRealProfit = sales.reduce((sum, s) => sum + (s.grossProfit || 0), 0);
    const totalSalesVolume = sales.reduce((sum, s) => sum + (s.salePrice || 0), 0);

    return {
      activeCount: activeStock.length,
      availableCount: activeStock.filter((v) => v.status === 'DISPONIVEL').length,
      capitalImobilizado,
      stalled60Count: stalled60.length,
      stalled30Count: stalled30.length,
      totalRealProfit,
      totalSalesVolume
    };
  }, [vehicles, sales]);

  const filteredVehicles = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return vehicles
      .filter((v) => {
        if (statusFilter !== 'TODOS' && v.status !== statusFilter) return false;
        if (!q) return true;
        return (
          v.brand.toLowerCase().includes(q) ||
          v.model.toLowerCase().includes(q) ||
          v.plate.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => getVehicleDaysInStock(b) - getVehicleDaysInStock(a));
  }, [vehicles, statusFilter, searchTerm]);

  const salespersonRanking = useMemo(() => {
    const map: Record<
      string,
      { name: string; count: number; volume: number; profit: number; commission: number }
    > = {};
    for (const s of sales) {
      const k = s.salesperson || 'Equipe';
      if (!map[k]) {
        map[k] = { name: k, count: 0, volume: 0, profit: 0, commission: 0 };
      }
      map[k].count += 1;
      map[k].volume += s.salePrice || 0;
      map[k].profit += s.grossProfit || 0;
      map[k].commission += s.commissionValue || 0;
    }
    return Object.values(map).sort((a, b) => b.volume - a.volume);
  }, [sales]);

  const findMatchingVehiclesForLead = (lead: DealershipLead) => {
    const tokens = lead.desiredModel
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (tokens.length === 0) return [];
    return vehicles.filter((v) => {
      if (v.status === 'VENDIDO') return false;
      const full = `${v.brand} ${v.model} ${v.year}`.toLowerCase();
      const textMatch = tokens.some((tk) => full.includes(tk));
      const budgetMatch = !lead.maxBudget || v.askingPrice <= lead.maxBudget * 1.1;
      return textMatch && budgetMatch;
    });
  };

  // Handlers
  const handleCreateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehForm.brand.trim() || !vehForm.model.trim() || !vehForm.plate.trim()) return;

    const created: DealershipVehicle = {
      id: `mveh-${Date.now()}`,
      brand: vehForm.brand.trim().toUpperCase(),
      model: vehForm.model.trim().toUpperCase(),
      year: vehForm.year.trim(),
      plate: vehForm.plate.trim().toUpperCase(),
      color: vehForm.color.trim(),
      km: Number(vehForm.km || 0),
      fuel: vehForm.fuel,
      purchasePrice: Number(vehForm.purchasePrice || 0),
      askingPrice: Number(vehForm.askingPrice || 0),
      fipePrice: Number(vehForm.fipePrice || 0) || undefined,
      expenses: [],
      status: vehForm.status,
      entryDate: vehForm.entryDate || new Date().toISOString().slice(0, 10),
      notes: vehForm.notes.trim() || undefined
    };

    const next = [created, ...vehicles];
    setVehicles(next);
    await persist('motors_vehicles', next);
    appendAuditLog(tenant, activeUsername, 'MOTORS_CADASTRO_VEICULO', `${created.brand} ${created.model}`, `Placa ${created.plate} • Compra R$ ${created.purchasePrice.toFixed(2)}`);

    setShowAddVehicle(false);
    setVehForm({
      brand: '',
      model: '',
      year: String(new Date().getFullYear()),
      plate: '',
      color: '',
      km: 45000,
      fuel: 'Flex',
      purchasePrice: 45000,
      askingPrice: 58000,
      fipePrice: 59000,
      entryDate: new Date().toISOString().slice(0, 10),
      status: 'DISPONIVEL',
      notes: ''
    });
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseTarget || !expForm.description.trim() || expForm.amount <= 0) return;

    const newExp: DealershipExpense = {
      id: `mexp-${Date.now()}`,
      description: expForm.description.trim(),
      category: expForm.category,
      amount: Number(expForm.amount),
      date: new Date().toISOString().slice(0, 10)
    };

    const next = vehicles.map((v) =>
      v.id === expenseTarget.id
        ? { ...v, expenses: [...(v.expenses || []), newExp] }
        : v
    );
    setVehicles(next);
    await persist('motors_vehicles', next);
    appendAuditLog(tenant, activeUsername, 'MOTORS_DESPESA_VEICULO', expenseTarget.plate, `${newExp.category}: ${newExp.description} (R$ ${newExp.amount.toFixed(2)})`);

    setExpenseTarget(null);
    setExpForm({ description: '', category: 'REFORMA', amount: 0 });
  };

  const openSaleModal = (v: DealershipVehicle) => {
    setSaleTarget(v);
    setSaleForm({
      clientName: '',
      clientPhone: '',
      salesperson: activeUsername,
      salePrice: v.askingPrice,
      commissionRate: 2,
      paymentMethod: PaymentMethod.PIX
    });
  };

  const handleConfirmSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saleTarget || !saleForm.clientName.trim() || saleForm.salePrice <= 0) return;

    const totalExp = getExpensesTotal(saleTarget);
    const grossProfit = Number(saleForm.salePrice) - saleTarget.purchasePrice - totalExp;
    const commissionValue = (Number(saleForm.salePrice) * Number(saleForm.commissionRate || 0)) / 100;
    const today = new Date().toISOString().slice(0, 10);

    const newSale: DealershipSale = {
      id: `msale-${Date.now()}`,
      vehicleId: saleTarget.id,
      vehicleModel: `${saleTarget.brand} ${saleTarget.model} ${saleTarget.year}`,
      vehiclePlate: saleTarget.plate,
      clientName: saleForm.clientName.trim(),
      clientPhone: saleForm.clientPhone.trim() || undefined,
      salesperson: saleForm.salesperson.trim() || activeUsername,
      purchasePrice: saleTarget.purchasePrice,
      totalExpenses: totalExp,
      salePrice: Number(saleForm.salePrice),
      grossProfit,
      commissionRate: Number(saleForm.commissionRate || 0),
      commissionValue,
      paymentMethod: saleForm.paymentMethod,
      saleDate: today
    };

    const nextVehicles = vehicles.map((v) =>
      v.id === saleTarget.id
        ? { ...v, status: 'VENDIDO' as const, soldDate: today }
        : v
    );
    const nextSales = [newSale, ...sales];

    const newTx: FinancialTransaction = {
      id: `tx-motors-${Date.now()}`,
      type: TransactionType.INCOME,
      category: 'Venda Motors',
      amount: newSale.salePrice,
      method: saleForm.paymentMethod,
      description: `Venda ${newSale.vehicleModel} (${newSale.vehiclePlate}) - ${newSale.clientName}`,
      relatedId: newSale.id,
      date: new Date().toISOString()
    };
    const nextTx = [newTx, ...transactions];

    setVehicles(nextVehicles);
    setSales(nextSales);
    setTransactions(nextTx);

    await persist('motors_vehicles', nextVehicles);
    await persist('motors_sales', nextSales);
    await persist('transactions', nextTx);

    appendAuditLog(
      tenant,
      activeUsername,
      'MOTORS_VENDA_VEICULO',
      `${newSale.vehiclePlate} - ${newSale.clientName}`,
      `Venda R$ ${newSale.salePrice.toFixed(2)} | Lucro Real R$ ${grossProfit.toFixed(2)} | Vendedor: ${newSale.salesperson}`
    );

    setSaleTarget(null);
  };

  const handleAddLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadForm.clientName.trim() || !leadForm.desiredModel.trim()) return;

    const created: DealershipLead = {
      id: `mlead-${Date.now()}`,
      clientName: leadForm.clientName.trim(),
      phone: leadForm.phone.trim(),
      desiredModel: leadForm.desiredModel.trim(),
      maxBudget: Number(leadForm.maxBudget || 0) || undefined,
      salesperson: leadForm.salesperson.trim() || activeUsername,
      status: 'INTERESSADO',
      lastContactAt: new Date().toISOString(),
      notes: leadForm.notes.trim() || undefined,
      createdAt: new Date().toISOString()
    };

    const next = [created, ...leads];
    setLeads(next);
    await persist('motors_leads', next);
    setShowAddLead(false);
    setLeadForm({
      clientName: '',
      phone: '',
      desiredModel: '',
      maxBudget: 65000,
      salesperson: activeUsername,
      notes: ''
    });
  };

  const handleUpdateLeadStatus = (id: string, status: DealershipLead['status']) => {
    const next = leads.map((l) =>
      l.id === id ? { ...l, status, lastContactAt: new Date().toISOString() } : l
    );
    setLeads(next);
    persist('motors_leads', next);
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto px-2 sm:px-4 pb-28 space-y-5 text-left">
      {/* HEADER */}
      <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            <CarFront size={15} className="text-[#FF2D55]" />
            <span>AUREVON Motors · Gestão de Loja de Veículos</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            Estoque, Lucro Real por Placa, Comissões & Leads
          </h1>
          <p className="text-xs text-zinc-400">
            Fórmula nativa: Lucro = Venda - Compra - Despesas · Integrado diretamente ao AUREVON AI e Financeiro.
          </p>
        </div>

        <div className="bg-black/70 border border-white/10 p-1 rounded-xl flex flex-wrap gap-1">
          {[
            { id: 'ESTOQUE', label: 'Estoque & Reformas', icon: CarFront },
            { id: 'VENDAS', label: 'Vendas & Comissões', icon: DollarSign },
            { id: 'LEADS', label: 'Leads & Match IA', icon: Users }
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id as any)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  active ? 'bg-[#FF2D55] text-white' : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon size={14} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4">
          <p className="text-[11px] font-semibold text-zinc-400">Capital Imobilizado (Pátio)</p>
          <p className="text-xl sm:text-2xl font-black font-mono tabular-nums text-white mt-1">
            R$ {kpis.capitalImobilizado.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">Compra + reformas dos não vendidos</p>
        </div>
        <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4">
          <p className="text-[11px] font-semibold text-zinc-400">Veículos na Loja</p>
          <p className="text-xl sm:text-2xl font-black font-mono tabular-nums text-white mt-1">
            {kpis.activeCount}
            <span className="text-xs text-emerald-400 font-semibold ml-2">
              {kpis.availableCount} disp.
            </span>
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">Disponíveis, preparação e reservados</p>
        </div>
        <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4">
          <p className="text-[11px] font-semibold text-zinc-400">Parados +60 dias</p>
          <p
            className={`text-xl sm:text-2xl font-black font-mono tabular-nums mt-1 ${
              kpis.stalled60Count > 0 ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {kpis.stalled60Count}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1 font-mono tabular-nums">
            {kpis.stalled30Count} veículo(s) acima de 30 dias
          </p>
        </div>
        <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4">
          <p className="text-[11px] font-semibold text-zinc-400">Lucro Real Acumulado</p>
          <p
            className={`text-xl sm:text-2xl font-black font-mono tabular-nums mt-1 ${
              kpis.totalRealProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            R$ {kpis.totalRealProfit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1 font-mono tabular-nums">
            {sales.length} venda(s) concluída(s)
          </p>
        </div>
      </div>

      {/* TAB 1: ESTOQUE & REFORMAS */}
      {tab === 'ESTOQUE' && (
        <div className="space-y-4">
          {kpis.stalled60Count > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2.5">
              <AlertTriangle size={16} className="text-amber-400 shrink-0" />
              <span>
                <strong>Inteligência de Estoque:</strong> {kpis.stalled60Count} veículo(s) ultrapassou(ram) 60 dias em pátio. Avalie ajuste de preço ou campanha comercial para liberar capital de giro.
              </span>
            </div>
          )}

          <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar por marca, modelo ou placa..."
                  className="w-full bg-black border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-[#FF2D55]"
                />
              </div>

              <div className="flex flex-wrap gap-1">
                {(['TODOS', 'DISPONIVEL', 'EM_PREPARACAO', 'RESERVADO', 'VENDIDO'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      statusFilter === st
                        ? 'bg-white text-black'
                        : 'bg-black/60 text-zinc-400 hover:text-white border border-white/10'
                    }`}
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => setShowAddVehicle(true)}
              className="px-4 py-2 rounded-xl bg-[#FF2D55] hover:bg-[#e6244b] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus size={14} /> Cadastrar Veículo
            </button>
          </div>

          {filteredVehicles.length === 0 ? (
            <div className="bg-[#0B0B0E] border border-dashed border-white/10 rounded-2xl py-14 text-center space-y-2">
              <p className="text-sm font-bold text-white">Nenhum veículo cadastrado neste filtro</p>
              <p className="text-xs text-zinc-400">
                Cadastre um veículo da loja para controlar aquisição, reformas, FIPE e margem real.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredVehicles.map((v) => {
                const expTotal = getExpensesTotal(v);
                const totalCost = v.purchasePrice + expTotal;
                const estProfit = v.askingPrice - totalCost;
                const days = getVehicleDaysInStock(v);
                const fipeDeltaPct =
                  v.fipePrice && v.fipePrice > 0
                    ? (((v.askingPrice - v.fipePrice) / v.fipePrice) * 100).toFixed(1)
                    : null;

                return (
                  <div
                    key={v.id}
                    className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 text-[11px] font-mono">
                          <span className="text-white font-bold">{v.plate}</span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-zinc-400">{v.year}</span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-zinc-400 tabular-nums">
                            {v.km.toLocaleString('pt-BR')} km
                          </span>
                        </div>
                        <h3 className="text-base font-black text-white mt-0.5">
                          {v.brand} {v.model}
                        </h3>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`text-[11px] font-bold ${
                            v.status === 'VENDIDO'
                              ? 'text-emerald-400'
                              : v.status === 'RESERVADO'
                                ? 'text-sky-400'
                                : v.status === 'EM_PREPARACAO'
                                  ? 'text-amber-400'
                                  : 'text-zinc-200'
                          }`}
                        >
                          {v.status.replace('_', ' ')}
                        </span>
                        <p
                          className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                            days >= 60 && v.status !== 'VENDIDO'
                              ? 'text-red-400 font-bold'
                              : days >= 30 && v.status !== 'VENDIDO'
                                ? 'text-amber-400'
                                : 'text-zinc-500'
                          }`}
                        >
                          {days} dias em estoque
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/5 text-xs">
                      <div>
                        <span className="text-[10px] text-zinc-500 block">Compra</span>
                        <span className="font-mono tabular-nums text-zinc-200">
                          R$ {v.purchasePrice.toLocaleString('pt-BR')}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-500 block">Despesas ({v.expenses.length})</span>
                        <span className="font-mono tabular-nums text-amber-300">
                          R$ {expTotal.toLocaleString('pt-BR')}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-500 block">Preço Venda</span>
                        <span className="font-mono tabular-nums text-white font-bold">
                          R$ {v.askingPrice.toLocaleString('pt-BR')}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-500 block">Margem Est.</span>
                        <span
                          className={`font-mono tabular-nums font-bold ${
                            estProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          R$ {estProfit.toLocaleString('pt-BR')}
                        </span>
                      </div>
                    </div>

                    {fipeDeltaPct !== null && (
                      <p className="text-[11px] text-zinc-400 font-mono tabular-nums">
                        FIPE: R$ {v.fipePrice!.toLocaleString('pt-BR')} ({Number(fipeDeltaPct) > 0 ? `+${fipeDeltaPct}%` : `${fipeDeltaPct}%`})
                      </p>
                    )}

                    {v.status !== 'VENDIDO' && (
                      <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                        <button
                          onClick={() => setExpenseTarget(v)}
                          className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Wrench size={13} /> + Despesa
                        </button>
                        <button
                          onClick={() => openSaleModal(v)}
                          className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Tag size={13} /> Registrar Venda
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: VENDAS & COMISSÕES */}
      {tab === 'VENDAS' && (
        <div className="space-y-4">
          {/* SALESPERSON COMMISSION RANKING */}
          <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp size={16} className="text-[#FF2D55]" />
              <h2 className="text-sm font-bold text-white">Comissões & Desempenho por Vendedor</h2>
            </div>

            {salespersonRanking.length === 0 ? (
              <p className="text-xs text-zinc-500 py-3">Nenhuma venda registrada ainda.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400">
                      <th className="py-2 pr-3 font-semibold">Vendedor</th>
                      <th className="py-2 pr-3 font-semibold">Vendas</th>
                      <th className="py-2 pr-3 font-semibold">Volume Vendido</th>
                      <th className="py-2 pr-3 font-semibold">Lucro Real Gerado</th>
                      <th className="py-2 pr-3 font-semibold">Comissão Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {salespersonRanking.map((row) => (
                      <tr key={row.name}>
                        <td className="py-2.5 pr-3 font-bold text-white">{row.name}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-zinc-300">{row.count}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-zinc-200">
                          R$ {row.volume.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-emerald-400 font-bold">
                          R$ {row.profit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-[#FF2D55] font-bold">
                          R$ {row.commission.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* SALES HISTORY */}
          <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-white">Histórico de Vendas & Lucro Real</h2>
            {sales.length === 0 ? (
              <p className="text-xs text-zinc-500 py-4">
                Quando um veículo for vendido na aba Estoque, o cálculo completo e lançamento no financeiro aparecerão aqui.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400">
                      <th className="py-2 pr-3 font-semibold">Data</th>
                      <th className="py-2 pr-3 font-semibold">Veículo / Placa</th>
                      <th className="py-2 pr-3 font-semibold">Comprador</th>
                      <th className="py-2 pr-3 font-semibold">Vendedor</th>
                      <th className="py-2 pr-3 font-semibold">Compra + Desp.</th>
                      <th className="py-2 pr-3 font-semibold">Venda</th>
                      <th className="py-2 pr-3 font-semibold">Lucro Real</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {sales.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                          {new Date(s.saleDate).toLocaleDateString('pt-BR')}
                        </td>
                        <td className="py-2.5 pr-3 text-white font-semibold">
                          {s.vehicleModel} <span className="font-mono text-zinc-400">({s.vehiclePlate})</span>
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-300">{s.clientName}</td>
                        <td className="py-2.5 pr-3 text-zinc-300">{s.salesperson}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-zinc-400">
                          R$ {(s.purchasePrice + s.totalExpenses).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-white font-bold">
                          R$ {s.salePrice.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </td>
                        <td
                          className={`py-2.5 pr-3 font-mono tabular-nums font-bold ${
                            s.grossProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          R$ {s.grossProfit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: LEADS & MATCH AUTOMÁTICO */}
      {tab === 'LEADS' && (
        <div className="space-y-4">
          <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">Leads Comerciais & Cruzamento Automático de Estoque</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Sempre que houver um carro disponível compatível com o interesse e orçamento do cliente, o match aparece automaticamente.
              </p>
            </div>
            <button
              onClick={() => setShowAddLead(true)}
              className="px-4 py-2 rounded-xl bg-[#FF2D55] hover:bg-[#e6244b] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus size={14} /> Novo Lead
            </button>
          </div>

          {leads.length === 0 ? (
            <div className="bg-[#0B0B0E] border border-dashed border-white/10 rounded-2xl py-12 text-center text-xs text-zinc-400">
              Nenhum lead cadastrado ainda. Registre compradores interessados para cruzar automaticamente com o estoque da loja.
            </div>
          ) : (
            <div className="space-y-3">
              {leads.map((lead) => {
                const matches = findMatchingVehiclesForLead(lead);
                const cleanPhone = (lead.phone || '').replace(/\D/g, '');
                return (
                  <div
                    key={lead.id}
                    className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-bold text-white">
                          <span>{lead.clientName}</span>
                          {lead.phone && (
                            <span className="font-mono text-zinc-400 font-normal">· {lead.phone}</span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-300 mt-0.5">
                          Procura: <strong>{lead.desiredModel}</strong>
                          {lead.maxBudget ? ` · Teto R$ ${lead.maxBudget.toLocaleString('pt-BR')}` : ''}
                          {' · '}Vendedor: {lead.salesperson}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={lead.status}
                          onChange={(e) => handleUpdateLeadStatus(lead.id, e.target.value as any)}
                          className="bg-black border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        >
                          <option value="INTERESSADO">Interessado</option>
                          <option value="VISITA_AGENDADA">Visita Agendada</option>
                          <option value="PROPOSTA_ENVIADA">Proposta Enviada</option>
                          <option value="FECHADO">Fechado</option>
                          <option value="PERDIDO">Perdido</option>
                        </select>
                        {cleanPhone && (
                          <a
                            href={`https://api.whatsapp.com/send?phone=55${cleanPhone}&text=${encodeURIComponent(
                              `Olá ${lead.clientName}, temos uma novidade sobre ${lead.desiredModel} aqui na loja!`
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-2 rounded-lg bg-[#25D366] text-black font-bold"
                            title="Chamar no WhatsApp"
                          >
                            <MessageCircle size={14} />
                          </a>
                        )}
                      </div>
                    </div>

                    {matches.length > 0 && (
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1">
                        <p className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                          <Sparkles size={13} /> {matches.length} veículo(s) compatível(is) no pátio agora:
                        </p>
                        <div className="flex flex-wrap gap-2 text-xs text-zinc-200">
                          {matches.map((m) => (
                            <span key={m.id} className="font-mono text-[11px] bg-black/40 px-2.5 py-1 rounded border border-white/10">
                              {m.brand} {m.model} {m.year} ({m.plate}) · R$ {m.askingPrice.toLocaleString('pt-BR')}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL: ADD VEHICLE */}
      {showAddVehicle && (
        <div className="fixed inset-0 z-[250] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateVehicle}
            className="w-full max-w-lg bg-[#0D0D10] border border-white/10 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Cadastrar Veículo na Loja</h3>
              <button type="button" onClick={() => setShowAddVehicle(false)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Marca</label>
                <input required value={vehForm.brand} onChange={(e) => setVehForm({ ...vehForm, brand: e.target.value })} placeholder="Ex: HONDA" className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Modelo</label>
                <input required value={vehForm.model} onChange={(e) => setVehForm({ ...vehForm, model: e.target.value })} placeholder="Ex: CIVIC TOURING" className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Placa</label>
                <input required value={vehForm.plate} onChange={(e) => setVehForm({ ...vehForm, plate: e.target.value })} placeholder="ABC1D23" className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono uppercase" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Ano</label>
                <input required value={vehForm.year} onChange={(e) => setVehForm({ ...vehForm, year: e.target.value })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Valor de Compra (R$)</label>
                <input type="number" required value={vehForm.purchasePrice} onChange={(e) => setVehForm({ ...vehForm, purchasePrice: Number(e.target.value) })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Preço de Venda Pedido (R$)</label>
                <input type="number" required value={vehForm.askingPrice} onChange={(e) => setVehForm({ ...vehForm, askingPrice: Number(e.target.value) })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Tabela FIPE (R$)</label>
                <input type="number" value={vehForm.fipePrice} onChange={(e) => setVehForm({ ...vehForm, fipePrice: Number(e.target.value) })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Data de Entrada</label>
                <input type="date" value={vehForm.entryDate} onChange={(e) => setVehForm({ ...vehForm, entryDate: e.target.value })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Quilometragem</label>
                <input type="number" value={vehForm.km} onChange={(e) => setVehForm({ ...vehForm, km: Number(e.target.value) })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Status Inicial</label>
                <select value={vehForm.status} onChange={(e) => setVehForm({ ...vehForm, status: e.target.value as any })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white">
                  <option value="DISPONIVEL">Disponível</option>
                  <option value="EM_PREPARACAO">Em Preparação</option>
                  <option value="RESERVADO">Reservado</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddVehicle(false)} className="px-4 py-2 rounded-xl bg-zinc-900 text-xs text-zinc-300 cursor-pointer">Cancelar</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#FF2D55] text-xs font-bold text-white cursor-pointer">Salvar Veículo</button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD EXPENSE */}
      {expenseTarget && (
        <div className="fixed inset-0 z-[250] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleAddExpense} className="w-full max-w-md bg-[#0D0D10] border border-white/10 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Lançar Despesa · {expenseTarget.brand} {expenseTarget.model} ({expenseTarget.plate})
              </h3>
              <button type="button" onClick={() => setExpenseTarget(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Categoria</label>
                <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value as any })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white">
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Descrição</label>
                <input required value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} placeholder="Ex: Polimento técnico + troca de pastilhas" className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Valor (R$)</label>
                <input type="number" min={1} step="0.01" required value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setExpenseTarget(null)} className="px-4 py-2 rounded-xl bg-zinc-900 text-xs text-zinc-300 cursor-pointer">Cancelar</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#FF2D55] text-xs font-bold text-white cursor-pointer">Adicionar Despesa</button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: REGISTER SALE */}
      {saleTarget && (
        <div className="fixed inset-0 z-[250] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleConfirmSale} className="w-full max-w-md bg-[#0D0D10] border border-white/10 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Fechar Venda · {saleTarget.brand} {saleTarget.model}
              </h3>
              <button type="button" onClick={() => setSaleTarget(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-black/60 border border-white/10 text-xs space-y-1 font-mono tabular-nums">
              <div className="flex justify-between text-zinc-400">
                <span>Compra + Despesas:</span>
                <span>R$ {(saleTarget.purchasePrice + getExpensesTotal(saleTarget)).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between text-emerald-400 font-bold">
                <span>Lucro Real Estimado:</span>
                <span>R$ {(saleForm.salePrice - saleTarget.purchasePrice - getExpensesTotal(saleTarget)).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Cliente Comprador</label>
                <input required value={saleForm.clientName} onChange={(e) => setSaleForm({ ...saleForm, clientName: e.target.value })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-zinc-400 font-semibold">Vendedor</label>
                  <input required list="motors-staff-list" value={saleForm.salesperson} onChange={(e) => setSaleForm({ ...saleForm, salesperson: e.target.value })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white" />
                  <datalist id="motors-staff-list">
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 font-semibold">Pagamento</label>
                  <select value={saleForm.paymentMethod} onChange={(e) => setSaleForm({ ...saleForm, paymentMethod: e.target.value as PaymentMethod })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white">
                    {Object.values(PaymentMethod).map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-zinc-400 font-semibold">Preço Final de Venda (R$)</label>
                  <input type="number" required value={saleForm.salePrice} onChange={(e) => setSaleForm({ ...saleForm, salePrice: Number(e.target.value) })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 font-semibold">Comissão (%)</label>
                  <input type="number" step="0.1" value={saleForm.commissionRate} onChange={(e) => setSaleForm({ ...saleForm, commissionRate: Number(e.target.value) })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSaleTarget(null)} className="px-4 py-2 rounded-xl bg-zinc-900 text-xs text-zinc-300 cursor-pointer">Cancelar</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer">
                <CheckCircle2 size={14} /> Confirmar Venda
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD LEAD */}
      {showAddLead && (
        <div className="fixed inset-0 z-[250] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleAddLead} className="w-full max-w-md bg-[#0D0D10] border border-white/10 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Novo Lead / Interessado</h3>
              <button type="button" onClick={() => setShowAddLead(false)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Nome do Cliente</label>
                <input required value={leadForm.clientName} onChange={(e) => setLeadForm({ ...leadForm, clientName: e.target.value })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-zinc-400 font-semibold">WhatsApp</label>
                  <input value={leadForm.phone} onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })} placeholder="(13) 99999-9999" className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 font-semibold">Orçamento Máx (R$)</label>
                  <input type="number" value={leadForm.maxBudget} onChange={(e) => setLeadForm({ ...leadForm, maxBudget: Number(e.target.value) })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono" />
                </div>
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Veículo Procurado</label>
                <input required value={leadForm.desiredModel} onChange={(e) => setLeadForm({ ...leadForm, desiredModel: e.target.value })} placeholder="Ex: Honda Civic ou SUV até 80 mil" className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white" />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Vendedor Responsável</label>
                <input value={leadForm.salesperson} onChange={(e) => setLeadForm({ ...leadForm, salesperson: e.target.value })} className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddLead(false)} className="px-4 py-2 rounded-xl bg-zinc-900 text-xs text-zinc-300 cursor-pointer">Cancelar</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#FF2D55] text-xs font-bold text-white cursor-pointer">Salvar Lead</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default AurevonMotors;
