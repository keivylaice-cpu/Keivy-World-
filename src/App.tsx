import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  or,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  Coins,
  Compass,
  Home,
  Lock,
  LogOut,
  MessageSquare,
  Shield,
  Sparkles,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { CreatorStudioView } from './components/CreatorStudioView';
import { DiscoverView } from './components/DiscoverView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeedView } from './components/FeedView';
import { FounderPanelView } from './components/FounderPanelView';
import { KeivyAIView } from './components/KeivyAIView';
import { KeivyMoneyView } from './components/KeivyMoneyView';
import { MessagesView } from './components/MessagesView';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { ProfileView } from './components/ProfileView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { auth, db, handleFirestoreError, OperationType, signOutAccount } from './lib/firebase';
import {
  FOUNDER_EMAIL,
  type ActiveTab,
  type AppNotification,
  type Community,
  type Conversation,
  type PlatformSetting,
  type Post,
  type PrivateAccount,
  type PublicProfile,
  type WalletTransaction,
} from './types/keivy';

function KeivyWorldApp() {
  const isOnline = useOnlineStatus();

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [privateAccount, setPrivateAccount] = useState<PrivateAccount | null>(null);
  const [profileChecked, setProfileChecked] = useState(false);
  const [isAdminRecord, setIsAdminRecord] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('feed');
  const [posts, setPosts] = useState<Post[]>([]);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [platformSettings, setPlatformSettings] = useState<PlatformSetting | null>(null);

  const [notifOpen, setNotifOpen] = useState(false);
  const [draftFromAI, setDraftFromAI] = useState('');
  const [chatRecipient, setChatRecipient] = useState<PublicProfile | null>(null);
  const [connectionNotice, setConnectionNotice] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const handleListenerError = (err: unknown, op: OperationType, path: string) => {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    const isTransient =
      lower.includes('unavailable') ||
      lower.includes('offline') ||
      lower.includes('network') ||
      lower.includes('failed to fetch') ||
      lower.includes('deadline');
    if (isTransient) {
      setConnectionNotice('Ligação instável à base de dados. A tentar sincronizar automaticamente...');
      setProfileChecked(true);
      return;
    }
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      setProfileChecked(true);
      setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  // 1. Auth Listener (with safety fallback so loading never hangs indefinitely)
  useEffect(() => {
    const safetyTimer = window.setTimeout(() => {
      setAuthReady(true);
    }, 6000);
    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        window.clearTimeout(safetyTimer);
        setFirebaseUser(user);
        setAuthReady(true);
        if (!user) {
          setProfile(null);
          setPrivateAccount(null);
          setProfileChecked(false);
          setIsAdminRecord(false);
        }
      },
      (err) => {
        window.clearTimeout(safetyTimer);
        console.warn('Erro ao inicializar sessão:', err);
        setAuthReady(true);
      }
    );
    return () => {
      window.clearTimeout(safetyTimer);
      unsub();
    };
  }, []);

  // 2. Own Public & Private Profile + Admin Role Check
  useEffect(() => {
    if (!authReady || !firebaseUser) return;

    const profileTimer = window.setTimeout(() => {
      setProfileChecked(true);
    }, 7000);

    const unsubPub = onSnapshot(
      doc(db, 'publicProfiles', firebaseUser.uid),
      (snap) => {
        window.clearTimeout(profileTimer);
        setConnectionNotice(null);
        setProfile(snap.exists() ? (snap.data() as PublicProfile) : null);
        setProfileChecked(true);
      },
      (err) => {
        window.clearTimeout(profileTimer);
        handleListenerError(err, OperationType.GET, `publicProfiles/${firebaseUser.uid}`);
      }
    );

    const unsubPriv = onSnapshot(
      doc(db, 'privateAccounts', firebaseUser.uid),
      (snap) => {
        setPrivateAccount(snap.exists() ? (snap.data() as PrivateAccount) : null);
      },
      (err) => handleListenerError(err, OperationType.GET, `privateAccounts/${firebaseUser.uid}`)
    );

    const unsubAdmin = onSnapshot(
      doc(db, 'admins', firebaseUser.uid),
      (snap) => setIsAdminRecord(snap.exists()),
      () => setIsAdminRecord(false)
    );

    const unsubSettings = onSnapshot(
      query(collection(db, 'platformSettings'), where('isPublicConfig', '==', true), limit(1)),
      (snap) => {
        setPlatformSettings(snap.empty ? null : (snap.docs[0].data() as PlatformSetting));
      },
      () => {}
    );

    return () => {
      window.clearTimeout(profileTimer);
      unsubPub();
      unsubPriv();
      unsubAdmin();
      unsubSettings();
    };
  }, [authReady, firebaseUser]);

  const isFounderOrAdmin = useMemo(() => {
    if (!firebaseUser) return false;
    const isFounderEmail =
      firebaseUser.email?.toLowerCase() === FOUNDER_EMAIL && firebaseUser.emailVerified;
    return isFounderEmail || isAdminRecord;
  }, [firebaseUser, isAdminRecord]);

  // 3. Core Platform Data Listeners (Only when authenticated & onboarded)
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) return;

    const postsQuery = isFounderOrAdmin
      ? query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(60))
      : query(
          collection(db, 'posts'),
          where('moderationStatus', '==', 'approved'),
          orderBy('createdAt', 'desc'),
          limit(60)
        );

    const unsubPosts = onSnapshot(
      postsQuery,
      (snap) => setPosts(snap.docs.map((d) => d.data() as Post)),
      (err) => handleListenerError(err, OperationType.LIST, 'posts')
    );

    const profilesQuery = isFounderOrAdmin
      ? query(collection(db, 'publicProfiles'), limit(100))
      : query(collection(db, 'publicProfiles'), where('isDiscoverable', '==', true), limit(100));

    const unsubProfiles = onSnapshot(
      profilesQuery,
      (snap) => setProfiles(snap.docs.map((d) => d.data() as PublicProfile)),
      (err) => handleListenerError(err, OperationType.LIST, 'publicProfiles')
    );

    const unsubCommunities = onSnapshot(
      query(collection(db, 'communities'), where('isActive', '==', true), limit(50)),
      (snap) => setCommunities(snap.docs.map((d) => d.data() as Community)),
      (err) => handleListenerError(err, OperationType.LIST, 'communities')
    );

    const unsubFollows = onSnapshot(
      query(collection(db, 'follows'), where('followerId', '==', firebaseUser.uid)),
      (snap) => {
        const ids = new Set<string>();
        snap.docs.forEach((d) => {
          const data = d.data() as { targetId: string };
          ids.add(data.targetId);
        });
        setFollowingIds(ids);
      },
      (err) => handleListenerError(err, OperationType.LIST, 'follows')
    );

    const unsubConvs = onSnapshot(
      query(
        collection(db, 'conversations'),
        or(
          where('participantA', '==', firebaseUser.uid),
          where('participantB', '==', firebaseUser.uid)
        )
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Conversation);
        list.sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        setConversations(list);
      },
      (err) => handleListenerError(err, OperationType.LIST, 'conversations')
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('recipientId', '==', firebaseUser.uid),
        orderBy('createdAt', 'desc'),
        limit(30)
      ),
      (snap) => setNotifications(snap.docs.map((d) => d.data() as AppNotification)),
      (err) => handleListenerError(err, OperationType.LIST, 'notifications')
    );

    const unsubWallet = onSnapshot(
      query(
        collection(db, 'walletTransactions'),
        where('ownerId', '==', firebaseUser.uid),
        orderBy('createdAt', 'desc'),
        limit(50)
      ),
      (snap) => setTransactions(snap.docs.map((d) => d.data() as WalletTransaction)),
      (err) => handleListenerError(err, OperationType.LIST, 'walletTransactions')
    );

    return () => {
      unsubPosts();
      unsubProfiles();
      unsubCommunities();
      unsubFollows();
      unsubConvs();
      unsubNotifs();
      unsubWallet();
    };
  }, [authReady, firebaseUser, profile, isFounderOrAdmin]);

  const profilesMap = useMemo(() => {
    const map: Record<string, PublicProfile> = {};
    profiles.forEach((p) => {
      map[p.uid] = p;
    });
    if (profile) map[profile.uid] = profile;
    return map;
  }, [profiles, profile]);

  const unreadNotifs = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  if (!authReady || (firebaseUser && !profileChecked)) {
    return (
      <div className="min-h-screen bg-[#05060A] text-slate-100 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/src/assets/images/keivy_brand_emblem_1795685428879.jpg"
            alt="KEIVY WORLD"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-2xl object-cover"
          />
          <p className="text-xs text-slate-400">A carregar KEIVY WORLD...</p>
        </div>
      </div>
    );
  }

  if (firebaseUser && platformSettings?.appLocked && !isFounderOrAdmin) {
    return (
      <div className="min-h-screen bg-[#05060A] text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#0F131F] border border-purple-500/30 p-7 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-300 mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-white">KEIVY WORLD Temporariamente Trancado</h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              {platformSettings.appLockMessage ||
                'O aplicativo foi temporariamente trancado pelo Fundador (Keivy DC). Volta mais tarde.'}
            </p>
          </div>
          <div className="pt-2 border-t border-white/10 flex flex-col items-center gap-3">
            <p className="text-xs text-slate-400 font-mono">{firebaseUser.email}</p>
            <button
              type="button"
              onClick={() => signOutAccount()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#05060A] border border-white/10 hover:bg-white/5 text-xs font-medium text-slate-200 flex items-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>Terminar Sessão</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile || !privateAccount) {
    return (
      <AuthGate
        firebaseUser={firebaseUser}
        needsOnboarding={Boolean(firebaseUser && (!profile || !privateAccount))}
        onOnboardingComplete={() => setActiveTab('feed')}
      />
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'feed', label: 'Feed', icon: Home },
    { id: 'discover', label: 'Descobrir', icon: Compass },
    { id: 'ai', label: 'Keivy AI', icon: Sparkles },
    { id: 'money', label: 'Keivy Money', icon: Coins },
    { id: 'creator', label: 'Criador', icon: BarChart3 },
    { id: 'messages', label: 'Mensagens', icon: MessageSquare },
    { id: 'profile', label: 'Perfil', icon: UserIcon },
  ];

  if (isFounderOrAdmin) {
    navItems.push({ id: 'founder', label: 'Fundador', icon: Shield });
  }

  return (
    <div className="min-h-screen bg-[#05060A] text-slate-100 flex flex-col">
      {/* Offline / Unstable Connection Banner */}
      {(!isOnline || connectionNotice) && (
        <div className="bg-amber-600 text-white text-xs py-1.5 px-4 flex items-center justify-center gap-3">
          <div className="flex items-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>{!isOnline ? 'Sem ligação à Internet — Modo offline ativo.' : connectionNotice}</span>
          </div>
          {connectionNotice && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-2 py-0.5 rounded bg-black/25 hover:bg-black/40 font-semibold"
            >
              Tentar novamente
            </button>
          )}
        </div>
      )}

      {/* Founder App-Locked Notice Banner */}
      {platformSettings?.appLocked && isFounderOrAdmin && (
        <div className="bg-purple-900/90 border-b border-purple-500/40 text-purple-100 text-xs py-2 px-4 flex flex-wrap items-center justify-center gap-3">
          <div className="flex items-center gap-1.5 font-medium">
            <Lock className="w-3.5 h-3.5 text-purple-300" />
            <span>O app está TRANCADO para os utilizadores. Apenas o Fundador tem acesso.</span>
          </div>
          {activeTab !== 'founder' && (
            <button
              type="button"
              onClick={() => setActiveTab('founder')}
              className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold"
            >
              Gerir / Destrancar
            </button>
          )}
        </div>
      )}

      {/* 1-Row 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[#05060A]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <img
              src="/src/assets/images/keivy_brand_emblem_1795685428879.jpg"
              alt="KEIVY WORLD"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover"
            />
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              KEIVY WORLD
            </span>
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-400">
            {(['feed', 'discover', 'ai', 'money', 'creator'] as ActiveTab[]).map((id) => {
              const item = navItems.find((n) => n.id === id);
              if (!item) return null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`whitespace-nowrap shrink-0 transition-colors ${
                    activeTab === item.id ? 'text-white' : 'hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setActiveTab('messages')}
              aria-label="Abrir mensagens privadas"
              className={`lg:hidden min-h-[40px] min-w-[40px] rounded-xl border flex items-center justify-center transition-colors ${
                activeTab === 'messages'
                  ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                  : 'bg-[#0F131F] border-white/10 hover:bg-white/5 text-slate-300'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Abrir notificações"
              className="relative min-h-[40px] min-w-[40px] rounded-xl bg-[#0F131F] border border-white/10 hover:bg-white/5 flex items-center justify-center text-slate-300"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-[10px] font-mono text-white flex items-center justify-center">
                  {unreadNotifs}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-label="Abrir perfil"
              className={`min-h-[40px] min-w-[40px] rounded-xl overflow-hidden border transition-colors ${
                activeTab === 'profile' ? 'border-blue-500' : 'border-white/15'
              }`}
            >
              <img
                src={profile.avatarUrl || '/src/assets/images/keivy_brand_emblem_1795685428879.jpg'}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-10 h-10 object-cover"
              />
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Shell */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop Left Navigation Rail */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-1.5 sticky top-22">
          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors ${
                    isActive
                      ? 'bg-gradient-to-r from-blue-600/25 to-purple-600/20 text-white border border-blue-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-400' : ''}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-4 space-y-2 mt-2">
            <p className="text-xs font-semibold text-white">Keivy DC Tech</p>
            <p className="text-xs text-slate-400 leading-relaxed">
              A tua criatividade. O teu mundo. As tuas oportunidades.
            </p>
          </div>
        </aside>

        {/* Central Active Workspace */}
        <main className="lg:col-span-9 min-w-0">
          {activeTab === 'feed' && (
            <FeedView
              profile={profile}
              privateAccount={privateAccount}
              posts={posts}
              profilesMap={profilesMap}
              followingIds={followingIds}
              platformSettings={platformSettings}
              draftFromAI={draftFromAI}
              onClearDraftFromAI={() => setDraftFromAI('')}
              onOpenAI={() => setActiveTab('ai')}
              onOpenChatWithUser={(target) => {
                setChatRecipient(target);
                setActiveTab('messages');
              }}
            />
          )}

          {activeTab === 'discover' && (
            <DiscoverView
              profile={profile}
              profiles={profiles}
              posts={posts}
              communities={communities}
              followingIds={followingIds}
              onOpenChatWithUser={(target) => {
                setChatRecipient(target);
                setActiveTab('messages');
              }}
            />
          )}

          {activeTab === 'ai' && (
            <KeivyAIView
              profile={profile}
              onUseInComposer={(text) => {
                setDraftFromAI(text);
                setActiveTab('feed');
              }}
            />
          )}

          {activeTab === 'money' && (
            <KeivyMoneyView
              profile={profile}
              privateAccount={privateAccount}
              posts={posts}
              transactions={transactions}
              platformSettings={platformSettings}
            />
          )}

          {activeTab === 'creator' && (
            <CreatorStudioView
              profile={profile}
              privateAccount={privateAccount}
              posts={posts}
              transactions={transactions}
              platformSettings={platformSettings}
              onOpenAI={() => setActiveTab('ai')}
            />
          )}

          {activeTab === 'messages' && (
            <MessagesView
              profile={profile}
              profiles={profiles}
              conversations={conversations}
              initialRecipient={chatRecipient}
              onClearInitialRecipient={() => setChatRecipient(null)}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView profile={profile} privateAccount={privateAccount} posts={posts} />
          )}

          {activeTab === 'founder' && isFounderOrAdmin && (
            <FounderPanelView
              founderUid={firebaseUser.uid}
              founderEmail={firebaseUser.email ?? FOUNDER_EMAIL}
              profiles={profiles}
              posts={posts}
              platformSettings={platformSettings}
            />
          )}
        </main>
      </div>

      {/* Android-Adapted Fixed Bottom Tab Bar (Mobile Only, <=15% viewport height) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#05060A]/95 backdrop-blur-md border-t border-white/10 pb-safe">
        <div
          className={`grid h-16 items-center ${
            isFounderOrAdmin ? 'grid-cols-6' : 'grid-cols-5'
          }`}
        >
          {(
            [
              { id: 'feed', label: 'Feed', icon: Home },
              { id: 'discover', label: 'Explorar', icon: Compass },
              { id: 'ai', label: 'Keivy AI', icon: Sparkles },
              { id: 'creator', label: 'Criador', icon: BarChart3 },
              { id: 'money', label: 'Money', icon: Coins },
              ...(isFounderOrAdmin
                ? [{ id: 'founder' as ActiveTab, label: 'Fundador', icon: Shield }]
                : []),
            ] as Array<{
              id: ActiveTab;
              label: string;
              icon: React.ComponentType<{ className?: string }>;
            }>
          ).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive ? 'text-blue-400' : 'text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <NotificationsDrawer
        open={notifOpen}
        notifications={notifications}
        onClose={() => setNotifOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KeivyWorldApp />
    </ErrorBoundary>
  );
}
