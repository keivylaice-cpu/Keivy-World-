import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { ShieldCheck, Globe, Sparkles, Coins, ArrowRight, CheckCircle2 } from 'lucide-react';
import { signInWithGoogle, signOutAccount } from '../lib/firebase';
import { completeOnboarding } from '../lib/keivyService';
import { BLUEPRINT_LIMITS, type AccountType } from '../types/keivy';
import { KEIVY_VIDEO_CATALOG } from '../data/keivyVideoCatalog';
import { PWAInstallButton } from './PWAInstallButton';
import { VideoCatalogBrowser } from './VideoCatalogBrowser';

interface AuthGateProps {
  firebaseUser: User | null;
  needsOnboarding: boolean;
  onOnboardingComplete: () => void;
}

const COUNTRIES = [
  'Angola',
  'Brasil',
  'Cabo Verde',
  'Moçambique',
  'Portugal',
  'São Tomé e Príncipe',
  'Estados Unidos',
  'Reino Unido',
  'França',
  'Espanha',
  'Internacional',
];

export const AuthGate: React.FC<AuthGateProps> = ({
  firebaseUser,
  needsOnboarding,
  onOnboardingComplete,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState(firebaseUser?.displayName ?? '');
  const [handle, setHandle] = useState(
    (firebaseUser?.displayName ?? firebaseUser?.email?.split('@')[0] ?? 'criador')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .slice(0, 24)
  );
  const [country, setCountry] = useState('Angola');
  const [accountType, setAccountType] = useState<AccountType>('creator');
  const [birthYear, setBirthYear] = useState(2000);
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);

  const handleGoogleSignIn = async () => {
    setError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      if (lower.includes('auth/network-request-failed') || lower.includes('failed to fetch')) {
        setError('Sem ligação à Internet ou erro de rede ao contactar a autenticação Google. Tenta novamente.');
      } else if (lower.includes('auth/popup-blocked')) {
        setError('O navegador bloqueou a janela de início de sessão Google. Permite janelas pop-up para este site e tenta novamente.');
      } else if (lower.includes('auth/popup-closed-by-user')) {
        setError('Janela de início de sessão fechada antes de concluir.');
      } else if (lower.includes('auth/unauthorized-domain')) {
        setError('Este domínio ainda não está autorizado no Firebase Authentication. Adiciona o domínio nos Domínios Autorizados da consola Firebase.');
      } else {
        setError(msg || 'Não foi possível concluir o início de sessão com o Google.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmitOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError(null);

    if (displayName.trim().length < 2) {
      setError('Indica um nome de apresentação válido.');
      return;
    }

    setSaving(true);
    try {
      await completeOnboarding({
        uid: firebaseUser.uid,
        email: firebaseUser.email ?? '',
        displayName: displayName.trim(),
        handle,
        bio,
        country,
        accountType,
        birthYear,
        avatarUrl:
          firebaseUser.photoURL ??
          '/src/assets/images/keivy_brand_emblem_1795685428879.jpg',
      });
      onOnboardingComplete();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível criar o perfil. Verifica os campos.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (firebaseUser && needsOnboarding) {
    return (
      <div className="min-h-screen bg-[#05060A] text-slate-100 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-xl rounded-2xl bg-[#0F131F] border border-white/10 p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/src/assets/images/keivy_brand_emblem_1795685428879.jpg"
                alt="KEIVY WORLD"
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover border border-white/10"
              />
              <div>
                <h1 className="text-xl font-bold text-white">Configura a tua Conta</h1>
                <p className="text-xs text-slate-400">{firebaseUser.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => signOutAccount()}
              className="text-xs text-slate-400 hover:text-white transition-colors"
            >
              Trocar conta
            </button>
          </div>

          <form onSubmit={handleSubmitOnboarding} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Nome público
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl bg-[#05060A] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                  placeholder="O teu nome ou marca"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Identificador (@)
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.HANDLE_MAX}
                  value={handle}
                  onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  className="w-full rounded-xl bg-[#05060A] border border-white/10 px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-blue-500"
                  placeholder="keivy_creator"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  País / Região
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-xl bg-[#05060A] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Ano de Nascimento (Proteção de Menores)
                </label>
                <input
                  type="number"
                  min={1925}
                  max={new Date().getFullYear()}
                  required
                  value={birthYear}
                  onChange={(e) => setBirthYear(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#05060A] border border-white/10 px-3.5 py-2.5 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Tipo de Página
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['personal', 'creator', 'business'] as AccountType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setAccountType(type)}
                    className={`min-h-[44px] rounded-xl text-xs font-medium border transition-colors ${
                      accountType === type
                        ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                        : 'bg-[#05060A] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {type === 'personal' ? 'Pessoal' : type === 'creator' ? 'Criador' : 'Empresa'}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                A opção Empresa cria uma página comercial pública. O Painel Privado do Fundador é exclusivo da conta fundadora e protegido por código secreto.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Biografia
              </label>
              <textarea
                rows={3}
                maxLength={BLUEPRINT_LIMITS.BIO_MAX}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Conta ao mundo o que crias ou representas..."
                className="w-full rounded-xl bg-[#05060A] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            {new Date().getFullYear() - birthYear < 18 && (
              <div className="rounded-xl bg-blue-950/40 border border-blue-500/30 p-3 text-xs text-blue-200 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <span>
                  Proteção de Menores ativada automaticamente: conteúdo sensível filtrado e elegibilidade financeira restrita até maioridade legal.
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-red-950/40 border border-red-500/30 p-3 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              <span>{saving ? 'A criar perfil...' : 'Entrar no KEIVY WORLD'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#05060A] text-slate-100 flex flex-col">
      {/* Clean 3-zone Top Bar */}
      <header className="w-full border-b border-white/10 bg-[#05060A]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <img
              src="/src/assets/images/keivy_brand_emblem_1795685428879.jpg"
              alt="KEIVY WORLD"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover"
            />
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              KEIVY WORLD
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-400">
            <a href="#ecossistema" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Rede Social
            </a>
            <a href="#videos" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Vídeos ({KEIVY_VIDEO_CATALOG.length})
            </a>
            <a href="#ecossistema" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Keivy AI
            </a>
            <a href="#ecossistema" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Keivy Money
            </a>
            <a href="#seguranca" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Segurança
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {signingIn ? 'A autenticar...' : 'Entrar com Google'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Hero */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-10 lg:py-16 space-y-16">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium text-blue-400 tracking-wide">
              Keivy DC Tech · Plataforma Internacional
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold text-white leading-[1.1] tracking-tight text-balance">
              A tua criatividade. O teu mundo. As tuas oportunidades.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-xl">
              O KEIVY WORLD reúne publicação de vídeos e fotografias, comunidades internacionais,
              inteligência artificial com comando de voz e um sistema transparente de receitas reais
              para criadores e empresas.
            </p>

            {error && (
              <div className="rounded-xl bg-red-950/40 border border-red-500/30 p-3 text-xs text-red-300 max-w-md">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white text-sm font-semibold flex items-center gap-2 transition-all disabled:opacity-50"
              >
                <span>{signingIn ? 'A iniciar sessão...' : 'Criar Conta ou Entrar'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <PWAInstallButton />
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
              <span>Fundado por Keivy DC</span>
              <span aria-hidden="true">·</span>
              <span>Web & Android PWA</span>
              <span aria-hidden="true">·</span>
              <span>Autenticação Google Verificada</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[300px] lg:min-h-[440px] rounded-2xl overflow-hidden border border-white/10 bg-[#0F131F]">
              <img
                src="/src/assets/images/keivy_hero_banner_1795685428498.jpg"
                alt="Estúdio digital KEIVY WORLD"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#05060A] via-[#05060A]/40 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6 space-y-1.5">
                <p className="text-sm font-semibold text-white">Estúdio Global de Criadores</p>
                <p className="text-xs text-slate-300">
                  Vídeos, histórias, mensagens privadas em tempo real e estúdio de análise num único espaço.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Core Pillars */}
        <section id="ecossistema" className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <Globe className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-white">Rede Social Global</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Publica vídeos, fotos, textos e histórias. Descobre tendências por país, participa em comunidades por interesses e comunica por mensagens privadas.
            </p>
          </div>

          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-white">Keivy AI com Voz</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Assistente pessoal por texto e comando de voz com voz masculina, criação de ideias de vídeo, redação de textos e pesquisa na Internet autorizada.
            </p>
          </div>

          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-purple-500/30 flex items-center justify-center text-blue-400">
              <Coins className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-white">Keivy Money Transparente</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Carteira virtual ligada a operações reais e regras públicas de elegibilidade. Sem saldos fictícios nem promessas falsas.
            </p>
          </div>
        </section>

        {/* Public Video Catalog Showcase (v2.0 Update) */}
        <div id="videos">
          <VideoCatalogBrowser compactPreview />
        </div>

        {/* Security & Community Showcase */}
        <section
          id="seguranca"
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch rounded-2xl bg-[#0F131F] border border-white/10 overflow-hidden"
        >
          <div className="lg:col-span-5 min-h-[240px]">
            <img
              src="/src/assets/images/keivy_community_tech_1795685429212.jpg"
              alt="Comunidade internacional KEIVY WORLD"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-4">
            <h2 className="text-2xl font-bold text-white">
              Segurança, Moderação e Proteção de Menores
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Cada conta conta com controlo de privacidade, proteção automática para utilizadores menores de idade, sistema de denúncias e regras de base de dados auditadas.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300 pt-1">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Isolamento de dados privados</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Moderação e denúncias ativas</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-purple-400 shrink-0" />
                <span>Base de dados Firestore em tempo real</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-purple-400 shrink-0" />
                <span>Adaptado a Android e Web</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 py-6 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>KEIVY WORLD · Fundado por Keivy DC · Keivy DC Tech</span>
          <span>A tua criatividade. O teu mundo. As tuas oportunidades.</span>
        </div>
      </footer>
    </div>
  );
};
