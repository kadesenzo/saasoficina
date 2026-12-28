import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
  User,
  AlertCircle,
  Loader2,
  Layers
} from 'lucide-react';
import { useAuth } from '../src/contexts/AuthContext';

interface LoginPageProps {
  onLogin?: (...args: any[]) => void;
}

const LoginPage: React.FC<LoginPageProps> = () => {
  const navigate = useNavigate();
  const {
    session,
    passwordlessMode,
    publicOrganizations,
    refreshPublicStatus,
    enterDirect,
    loginWorkshop,
    changePassword
  } = useAuth();

  const [orgSlug, setOrgSlug] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Forced password change step
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  useEffect(() => {
    refreshPublicStatus();
  }, [refreshPublicStatus]);

  useEffect(() => {
    if (!orgSlug && publicOrganizations.length === 1) {
      setOrgSlug(publicOrganizations[0].slug);
    }
  }, [publicOrganizations, orgSlug]);

  useEffect(() => {
    if (session?.scope === 'organization' && !session.mustResetPassword) {
      navigate('/app/dashboard', { replace: true });
    }
  }, [session, navigate]);

  const selectedOrgBranding = useMemo(
    () =>
      publicOrganizations.find(
        (o) => o.slug.toLowerCase() === orgSlug.trim().toLowerCase()
      ) || null,
    [publicOrganizations, orgSlug]
  );

  const accentColor = selectedOrgBranding?.primaryColor || '#4f46e5';

  const handleWorkshopLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!orgSlug.trim() || !username.trim() || !password) {
      setError('Preencha o código da oficina, usuário e senha.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await loginWorkshop({
        orgSlug: orgSlug.trim().toLowerCase(),
        username: username.trim(),
        password
      });
      if (!user.mustResetPassword) {
        navigate('/app/dashboard', { replace: true });
      }
    } catch (err: any) {
      setError(err?.message || 'Não foi possível autenticar. Verifique os dados informados.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMandatoryPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError('A nova senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('As senhas digitadas não conferem.');
      return;
    }
    setChangingPass(true);
    try {
      await changePassword({ currentPassword: password, newPassword });
      navigate('/app/dashboard', { replace: true });
    } catch (err: any) {
      setError(err?.message || 'Erro ao atualizar a senha.');
    } finally {
      setChangingPass(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 flex flex-col lg:flex-row">
      {/* Left branding column */}
      <div className="lg:w-[46%] relative overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-800/80 bg-gradient-to-br from-slate-950 via-[#0b1120] to-indigo-950/50 p-8 sm:p-12 flex flex-col justify-between">
        <div
          className="absolute -top-24 -left-24 w-96 h-96 rounded-full blur-3xl opacity-20 pointer-events-none"
          style={{ backgroundColor: accentColor }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
            <Layers size={20} />
          </div>
          <div>
            <p className="text-base font-black tracking-tight text-white">AUREVON Auto</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-400">
              AUREVON Technology · SaaS Multi-Tenant
            </p>
          </div>
        </div>

        <div className="relative z-10 my-10 space-y-5">
          {selectedOrgBranding ? (
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 backdrop-blur-sm space-y-3">
              <div className="flex items-center gap-3">
                {selectedOrgBranding.logoUrl ? (
                  <img
                    src={selectedOrgBranding.logoUrl}
                    alt={selectedOrgBranding.displayName}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-700"
                  />
                ) : (
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-black text-base"
                    style={{ backgroundColor: accentColor }}
                  >
                    {selectedOrgBranding.displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-lg font-bold text-white leading-tight">
                    {selectedOrgBranding.displayName}
                  </p>
                  <p className="text-xs text-slate-400">
                    Código: <span className="font-mono text-slate-200">{selectedOrgBranding.slug}</span>
                    {selectedOrgBranding.cityState ? ` • ${selectedOrgBranding.cityState}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-emerald-400">
                <CheckCircle2 size={14} />
                <span>Ambiente isolado pronto para autenticação</span>
              </div>
            </div>
          ) : (
            <>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white leading-tight">
                Gestão profissional com ambiente exclusivo para cada oficina.
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed max-w-md">
                Dados, usuários, identidade visual e histórico completamente separados por
                organização. Autenticação criptografada no servidor com controle de sessão.
              </p>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs text-slate-300">
            <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 flex items-center gap-2.5">
              <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
              <span>Isolamento lógico estrito</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 flex items-center gap-2.5">
              <KeyRound size={16} className="text-indigo-400 shrink-0" />
              <span>Senhas com hash scrypt</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-500">
          <span>Tecnologia que impulsiona empresas.</span>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            Página inicial
          </button>
        </div>
      </div>

      {/* Right login column */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          {session?.scope === 'organization' && session.mustResetPassword ? (
            <div className="bg-slate-900/90 border border-amber-500/40 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <KeyRound size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">Defina sua nova senha</h2>
                  <p className="text-xs text-slate-400">Troca obrigatória no primeiro acesso</p>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleMandatoryPasswordChange} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Nova senha (mínimo 8 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                    placeholder="Crie uma senha forte"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Confirmar nova senha
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                    placeholder="Repita a nova senha"
                  />
                </div>
                <button
                  type="submit"
                  disabled={changingPass}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {changingPass ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  Salvar senha e acessar sistema
                </button>
              </form>
            </div>
          ) : (
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
              <div>
                <h2 className="text-xl font-bold text-white">Acessar minha oficina</h2>
                <p className="text-xs text-slate-400 mt-1">
                  {passwordlessMode
                    ? 'Acesso direto temporário habilitado — entre sem senha para utilizar o sistema.'
                    : 'Informe o código da sua organização e suas credenciais de operador.'}
                </p>
              </div>

              {passwordlessMode && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setError(null);
                    setSubmitting(true);
                    try {
                      await enterDirect(orgSlug.trim() || undefined);
                      navigate('/app/dashboard', { replace: true });
                    } catch (err: any) {
                      setError(err?.message || 'Não foi possível entrar no sistema.');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                  Entrar direto no sistema (sem senha)
                </button>
              )}

              {publicOrganizations.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Oficinas ativas
                  </p>
                  <div className="grid grid-cols-1 gap-2 max-h-36 overflow-y-auto pr-1">
                    {publicOrganizations.map((org) => {
                      const active = orgSlug.trim().toLowerCase() === org.slug.toLowerCase();
                      return (
                        <button
                          key={org.id}
                          type="button"
                          onClick={() => setOrgSlug(org.slug)}
                          className={`flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                            active
                              ? 'bg-indigo-600/15 border-indigo-500/60 text-white'
                              : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-black text-white shrink-0"
                              style={{ backgroundColor: org.primaryColor || '#4f46e5' }}
                            >
                              {org.displayName.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{org.displayName}</p>
                              <p className="text-[10px] font-mono text-slate-400 truncate">{org.slug}</p>
                            </div>
                          </div>
                          {active && <CheckCircle2 size={14} className="text-indigo-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {publicOrganizations.length === 0 && (
                <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-xs text-indigo-200 space-y-2">
                  <p className="font-semibold">Nenhuma oficina cadastrada ainda.</p>
                  <p className="text-indigo-300/90 leading-relaxed">
                    Acesse o console AUREVON SaaS Admin para configurar a conta master e cadastrar
                    sua primeira oficina.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/admin')}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    Abrir AUREVON Admin <ArrowRight size={13} />
                  </button>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleWorkshopLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Código da Oficina (slug)
                  </label>
                  <div className="relative">
                    <Building2 size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      required
                      value={orgSlug}
                      onChange={(e) => setOrgSlug(e.target.value)}
                      placeholder="ex.: oficina-centro"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Usuário ou E-mail
                  </label>
                  <div className="relative">
                    <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="seu.usuario ou email@oficina.com"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Senha
                  </label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl text-white text-sm font-bold flex items-center justify-center gap-2 transition-all hover:opacity-95 disabled:opacity-60 cursor-pointer"
                  style={{ backgroundColor: accentColor }}
                >
                  {submitting ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <>
                      Entrar no Sistema <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </form>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500">Esqueceu sua senha? Solicite ao Dono.</span>
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className="text-indigo-400 hover:text-indigo-300 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <ShieldCheck size={14} /> AUREVON Admin
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
