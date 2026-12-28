import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Building2,
  CreditCard,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShieldCheck,
  X,
  ExternalLink
} from 'lucide-react';

interface PlatformLayoutProps {
  adminEmail: string;
  adminName: string;
  loading?: boolean;
  passwordlessMode?: boolean;
  onRefresh?: () => void;
  onLogout: () => Promise<void> | void;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { to: '/admin', end: true, label: 'Visão Geral SaaS', icon: LayoutDashboard },
  { to: '/admin/organizations', end: false, label: 'Oficinas & Onboarding', icon: Building2 },
  { to: '/admin/subscriptions', end: false, label: 'Planos & Assinaturas', icon: CreditCard },
  { to: '/admin/settings', end: false, label: 'Segurança & Ajustes', icon: Settings }
];

const PlatformLayout: React.FC<PlatformLayoutProps> = ({
  adminEmail,
  adminName,
  loading,
  passwordlessMode,
  onRefresh,
  onLogout,
  children
}) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 flex">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Independent AUREVON Technology Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-[#070d1f] border-r border-slate-800/90 flex flex-col transition-transform duration-300 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-800/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/20 shrink-0">
              <Layers size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-black tracking-tight text-white truncate">
                AUREVON CONTROL
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-indigo-300/90 truncate">
                Administração SaaS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
            aria-label="Fechar menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
            Administração da Plataforma
          </p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                  }`
                }
              >
                <Icon size={16} className="shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}

          <div className="pt-6 mt-6 border-t border-slate-800/80 space-y-2">
            <p className="px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
              Ambientes Separados
            </p>
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                navigate('/app/dashboard');
              }}
              className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-300 bg-slate-900/80 border border-slate-800 hover:border-slate-700 hover:text-white transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Building2 size={15} className="text-emerald-400 shrink-0" />
                Painel da Oficina
              </span>
              <ExternalLink size={13} className="text-slate-500 shrink-0" />
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-800/90 space-y-3 bg-slate-950/60">
          {passwordlessMode && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[10px] text-amber-200 leading-tight">
              <ShieldCheck size={14} className="text-amber-400 shrink-0" />
              <span>Modo sem senha ativo (temporário)</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{adminName}</p>
              <p className="text-[10px] text-slate-400 truncate">{adminEmail}</p>
            </div>
            <button
              type="button"
              onClick={() => onLogout()}
              className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-red-300 hover:bg-red-500/10 cursor-pointer shrink-0"
              title="Encerrar sessão administrativa"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-[#070d1f]/90 backdrop-blur-md border-b border-slate-800/90 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu size={18} />
            </button>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-indigo-400 truncate">
                AUREVON CONTROL · Administração da Plataforma
              </p>
              <p className="text-[11px] text-slate-400 truncate hidden sm:block">
                Gestão centralizada de oficinas, personalização exclusiva, planos, assinaturas e segurança multi-tenant
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                title="Atualizar dados da plataforma"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                <span className="hidden sm:inline">Atualizar</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
};

export default PlatformLayout;
