import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, Users, Car, PlusSquare, Package, UserCheck,
  Settings, Wrench, DollarSign, Smartphone, X, PieChart, CalendarDays,
  BookOpen, ClipboardCheck, Truck, BarChart3, Megaphone, Star, Repeat, MessageCircle,
  Camera, Lock, Kanban, ShieldCheck, Receipt, CarFront, Layers
} from 'lucide-react';
import { UserRole } from '../types';
import { isAdminRole, isMechanicRole, isReceptionRole, isStockRole } from '../src/utils/workshopHelpers';
import { useAuth } from '../src/contexts/AuthContext';

interface SidebarProps {
  role: UserRole | string;
  isOpen: boolean;
  onClose: () => void;
  onNavigate?: () => void;
}

type SectorFilter = 'ALL' | 'ADMIN' | 'RECEPTION' | 'MECHANIC' | 'STOCK' | 'FINANCE';

interface MenuItemDef {
  name: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  path: string;
  sectors: SectorFilter[];
  moduleKey: string;
}

const Sidebar: React.FC<SidebarProps> = ({ role, isOpen, onClose, onNavigate }) => {
  const { organization, settings, isModuleEnabled } = useAuth();
  const displayName = settings?.displayName || organization?.displayName || 'Minha Oficina';
  const brandPrimary = settings?.primaryColor || '#4f46e5';
  const logoUrl = settings?.logoUrl || '';

  const canAccess = (sectors: SectorFilter[], moduleKey: string) => {
    if (!isModuleEnabled(moduleKey)) return false;
    if (sectors.includes('ALL')) return true;
    if (isAdminRole(role)) return true;
    if (role === 'Financeiro' && sectors.includes('FINANCE')) return true;
    if (isReceptionRole(role) && sectors.includes('RECEPTION')) return true;
    if (isMechanicRole(role) && sectors.includes('MECHANIC')) return true;
    if (isStockRole(role) && sectors.includes('STOCK')) return true;
    return false;
  };

  const menuItems: { category: string; items: MenuItemDef[] }[] = [
    {
      category: 'OPERAÇÃO & PÁTIO',
      items: [
        { name: 'Visão Geral da Oficina', icon: LayoutDashboard, path: '/app/dashboard', sectors: ['ADMIN', 'RECEPTION', 'STOCK', 'FINANCE'], moduleKey: 'dashboard' },
        { name: 'Pátio & Boxes', icon: Kanban, path: '/app/patio', sectors: ['ADMIN', 'RECEPTION', 'MECHANIC', 'STOCK'], moduleKey: 'patio' },
        { name: 'Ordens de Serviço', icon: Wrench, path: '/app/service-orders', sectors: ['ADMIN', 'RECEPTION', 'MECHANIC', 'STOCK', 'FINANCE'], moduleKey: 'orders' },
        { name: 'Nova OS / Entrada', icon: PlusSquare, path: '/app/service-orders/new', sectors: ['ADMIN', 'RECEPTION'], moduleKey: 'orders' },
        { name: 'Checklists de Pátio', icon: ClipboardCheck, path: '/app/checklists', sectors: ['ADMIN', 'RECEPTION', 'MECHANIC'], moduleKey: 'checklists' },
        { name: 'Terminal Mecânico', icon: Smartphone, path: '/app/terminal', sectors: ['ADMIN', 'MECHANIC'], moduleKey: 'orders' },
        { name: 'Qualidade & Garantias', icon: ShieldCheck, path: '/app/quality', sectors: ['ADMIN', 'RECEPTION', 'MECHANIC'], moduleKey: 'quality' },
        { name: 'Agenda de Pátio', icon: CalendarDays, path: '/app/calendar', sectors: ['ADMIN', 'RECEPTION', 'MECHANIC'], moduleKey: 'calendar' },
      ]
    },
    {
      category: 'COMERCIAL & CLIENTES',
      items: [
        { name: 'Orçamentos & Aprovação', icon: DollarSign, path: '/app/budgets', sectors: ['ADMIN', 'RECEPTION', 'MECHANIC', 'FINANCE'], moduleKey: 'budgets' },
        { name: 'Clientes', icon: Users, path: '/app/customers', sectors: ['ADMIN', 'RECEPTION', 'FINANCE'], moduleKey: 'clients' },
        { name: 'Veículos & Histórico', icon: Car, path: '/app/vehicles', sectors: ['ADMIN', 'RECEPTION', 'MECHANIC'], moduleKey: 'vehicles' },
        { name: 'WhatsApp Hub', icon: MessageCircle, path: '/app/whatsapp', sectors: ['ADMIN', 'RECEPTION'], moduleKey: 'whatsapp' },
        { name: 'Pós-Venda & Revisões', icon: Repeat, path: '/app/after-sales', sectors: ['ADMIN', 'RECEPTION'], moduleKey: 'after_sales' },
        { name: 'Avaliações & Qualidade', icon: Star, path: '/app/reviews', sectors: ['ADMIN', 'RECEPTION'], moduleKey: 'reviews' },
        { name: 'Marketing & Funil', icon: Megaphone, path: '/app/marketing', sectors: ['ADMIN', 'RECEPTION'], moduleKey: 'marketing' },
      ]
    },
    {
      category: 'ESTOQUE & SUPRIMENTOS',
      items: [
        { name: 'Estoque & Solicitações', icon: Package, path: '/app/inventory', sectors: ['ADMIN', 'STOCK', 'MECHANIC', 'RECEPTION'], moduleKey: 'inventory' },
        { name: 'Fornecedores', icon: Truck, path: '/app/suppliers', sectors: ['ADMIN', 'STOCK', 'RECEPTION', 'FINANCE'], moduleKey: 'suppliers' },
      ]
    },
    {
      category: 'FINANCEIRO & FISCAL',
      items: [
        { name: 'Financeiro & DRE', icon: PieChart, path: '/app/finance', sectors: ['ADMIN', 'FINANCE'], moduleKey: 'financial' },
        { name: 'Fiscal (NF-e / NFS-e)', icon: Receipt, path: '/app/fiscal', sectors: ['ADMIN', 'RECEPTION', 'FINANCE'], moduleKey: 'fiscal' },
        { name: 'Cobranças & Caixa', icon: DollarSign, path: '/app/billing', sectors: ['ADMIN', 'RECEPTION', 'FINANCE'], moduleKey: 'financial' },
        { name: 'Relatórios & Comissões', icon: BarChart3, path: '/app/reports', sectors: ['ADMIN', 'FINANCE'], moduleKey: 'reports' },
      ]
    },
    {
      category: 'GOVERNANÇA & EQUIPE',
      items: [
        { name: 'Equipe da Oficina', icon: UserCheck, path: '/app/employees', sectors: ['ADMIN'], moduleKey: 'employees' },
        { name: 'Identidade & Ajustes', icon: Lock, path: '/app/settings', sectors: ['ADMIN'], moduleKey: 'admin' },
        { name: 'Central de Fotos', icon: Camera, path: '/app/gallery', sectors: ['ADMIN', 'RECEPTION', 'MECHANIC'], moduleKey: 'photos' },
        { name: 'AUREVON Motors', icon: CarFront, path: '/app/motors', sectors: ['ADMIN', 'RECEPTION'], moduleKey: 'aurevon_motors' },
        { name: 'Central AUREVON', icon: Layers, path: '/app/hub', sectors: ['ADMIN', 'RECEPTION'], moduleKey: 'aurevon_hub' },
        { name: 'Manual & Processos', icon: BookOpen, path: '/app/manual', sectors: ['ADMIN', 'RECEPTION', 'MECHANIC', 'STOCK', 'FINANCE'], moduleKey: 'dashboard' },
      ]
    }
  ];

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/90 backdrop-blur-md z-[140] animate-in fade-in duration-300 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside className={`
        fixed inset-y-0 left-0 sm:inset-y-4 sm:left-4 z-[150] w-[85vw] sm:w-[20.5rem] glass-card rounded-r-[2.5rem] sm:rounded-[3rem] lg:rounded-[3.5rem] transition-all duration-500 transform ease-[cubic-bezier(0.32,0.72,0,1)] flex flex-col overflow-hidden shadow-[0_50px_120px_rgba(0,0,0,0.9)] border-white/10
        ${isOpen ? 'translate-x-0 opacity-100' : '-translate-x-[125%] opacity-0 pointer-events-none lg:translate-x-0 lg:opacity-100 lg:pointer-events-auto'}
        lg:relative lg:inset-y-0 lg:left-0 lg:m-6 lg:mr-0
      `}>
        <div className="p-6 sm:p-8 flex items-center justify-between flex-shrink-0 border-b border-white/5 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {logoUrl ? (
              <img src={logoUrl} alt={displayName} className="h-9 w-9 rounded-xl object-cover border border-white/10 shrink-0" />
            ) : (
              <div
                className="h-9 w-9 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0 border border-white/15"
                style={{ backgroundColor: brandPrimary }}
              >
                {displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-black text-white uppercase tracking-tight truncate">{displayName}</p>
              <p className="text-[8px] font-bold text-zinc-500 uppercase tracking-[0.22em] truncate">
                Powered by AUREVON Auto
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2.5 bg-white/5 hover:bg-white/10 rounded-xl text-zinc-400 hover:text-white transition-all active:scale-90 lg:hidden cursor-pointer shrink-0"
            aria-label="Fechar Menu"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-6 no-scrollbar pb-14">
          {menuItems.map((cat) => {
            const filteredItems = cat.items.filter((item) => canAccess(item.sectors, item.moduleKey));
            if (filteredItems.length === 0) return null;

            return (
              <div key={cat.category} className="space-y-2">
                <p className="text-[9px] font-black text-zinc-600 uppercase tracking-[0.35em] ml-5 italic">
                  {cat.category}
                </p>
                <div className="space-y-1.5">
                  {filteredItems.map((item) => (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === '/app/service-orders'}
                      onClick={() => {
                        onNavigate?.();
                        onClose();
                      }}
                      style={({ isActive }) =>
                        isActive
                          ? { backgroundColor: brandPrimary, boxShadow: `0 14px 34px ${brandPrimary}55` }
                          : undefined
                      }
                      className={({ isActive }) => `
                        flex items-center justify-between px-5 py-3.5 rounded-[1.75rem] transition-all duration-300 group relative
                        ${isActive
                          ? 'text-white'
                          : 'text-zinc-400 hover:bg-white/5 hover:text-white'}
                      `}
                    >
                      {({ isActive }) => (
                        <>
                          <div className="flex items-center space-x-3.5 min-w-0">
                            <item.icon size={18} className={`shrink-0 ${isActive ? 'text-white' : 'text-zinc-500 group-hover:text-white'}`} />
                            <span className="font-black text-[10px] uppercase tracking-[0.16em] italic whitespace-nowrap truncate">
                              {item.name}
                            </span>
                          </div>
                          {isActive && (
                            <span className="w-1.5 h-1.5 bg-white rounded-full shrink-0" />
                          )}
                        </>
                      )}
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        {isAdminRole(role) && (
          <div className="p-6 border-t border-white/5 bg-zinc-950/30">
            <NavLink
              to="/app/settings"
              onClick={() => {
                onNavigate?.();
                onClose();
              }}
              style={({ isActive }) => (isActive ? { color: brandPrimary } : undefined)}
              className={({ isActive }) => `
                flex items-center gap-3.5 cursor-pointer transition-colors group
                ${isActive ? 'font-bold' : 'text-zinc-500 hover:text-white'}
              `}
            >
              <Settings size={18} className="group-hover:rotate-45 transition-transform shrink-0" />
              <span className="text-[10px] font-black uppercase tracking-widest italic whitespace-nowrap">
                Configurações da Oficina
              </span>
            </NavLink>
          </div>
        )}
      </aside>
    </>
  );
};

export default Sidebar;
