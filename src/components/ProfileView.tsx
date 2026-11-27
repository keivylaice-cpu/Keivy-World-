import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { BadgeCheck, Camera, LogOut, ShieldCheck, UserCheck } from 'lucide-react';
import { db, handleFirestoreError, OperationType, signOutAccount } from '../lib/firebase';
import { sanitizeHandle, uploadMediaFile } from '../lib/keivyService';
import {
  BLUEPRINT_LIMITS,
  type AccountType,
  type Post,
  type PrivateAccount,
  type PublicProfile,
  type SafetyMode,
} from '../types/keivy';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  profile: PublicProfile;
  privateAccount: PrivateAccount;
  posts: Post[];
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  privateAccount,
  posts,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [bio, setBio] = useState(profile.bio);
  const [country, setCountry] = useState(profile.country);
  const [accountType, setAccountType] = useState<AccountType>(profile.accountType);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [isDiscoverable, setIsDiscoverable] = useState(profile.isDiscoverable);
  const [safetyMode, setSafetyMode] = useState<SafetyMode>(profile.safetyMode);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const myPosts = useMemo(
    () => posts.filter((p) => p.authorId === profile.uid && p.moderationStatus !== 'removed'),
    [posts, profile.uid]
  );

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const res = await uploadMediaFile(file);
      if (res.mediaType === 'photo') {
        setAvatarUrl(res.url);
      }
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await updateDoc(doc(db, 'publicProfiles', profile.uid), {
        displayName: displayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || profile.displayName,
        handle: sanitizeHandle(handle),
        bio: bio.trim().slice(0, BLUEPRINT_LIMITS.BIO_MAX),
        country: country.trim().slice(0, BLUEPRINT_LIMITS.COUNTRY_MAX) || profile.country,
        accountType,
        avatarUrl: avatarUrl.slice(0, 500),
        isDiscoverable,
        safetyMode: privateAccount.isMinor ? 'strict' : safetyMode,
        updatedAt: serverTimestamp(),
      });
      setSavedMsg('Perfil e definições de privacidade atualizados.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${profile.uid}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cover & Identity Header */}
      <section className="rounded-2xl bg-[#0F131F] border border-white/10 overflow-hidden">
        <div className="h-36 sm:h-48 bg-[#05060A] relative overflow-hidden">
          <img
            src={profile.coverUrl || '/src/assets/images/keivy_creator_cover_1795685429013.jpg'}
            alt="Capa do perfil"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F131F] via-transparent to-transparent" />
        </div>

        <div className="px-5 pb-5 -mt-12 relative flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex items-end gap-4">
            <div className="relative">
              <img
                src={avatarUrl || '/src/assets/images/keivy_brand_emblem_1795685428879.jpg'}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-4 border-[#0F131F] bg-[#05060A]"
              />
              <label
                title="Alterar fotografia"
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-lg bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="space-y-1 pb-1">
              <div className="flex items-center gap-1.5">
                <h2 className="text-xl font-bold text-white">{profile.displayName}</h2>
                {profile.isVerified && <BadgeCheck className="w-5 h-5 text-blue-400" />}
              </div>
              <p className="text-xs text-slate-400">
                @{profile.handle} · {profile.country} ·{' '}
                {profile.accountType === 'business'
                  ? 'Página Empresarial'
                  : profile.accountType === 'creator'
                  ? 'Criador'
                  : 'Pessoal'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => signOutAccount()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-white/10 bg-[#05060A] hover:bg-white/5 text-slate-300 text-xs font-medium flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              <span>Terminar Sessão</span>
            </button>
          </div>
        </div>

        <div className="px-5 pb-5 grid grid-cols-3 gap-4 border-t border-white/10 pt-4 text-center sm:text-left">
          <div>
            <div className="text-lg font-bold text-white font-mono tabular-nums">
              {profile.followersCount}
            </div>
            <div className="text-xs text-slate-400">Seguidores</div>
          </div>
          <div>
            <div className="text-lg font-bold text-white font-mono tabular-nums">
              {profile.followingCount}
            </div>
            <div className="text-xs text-slate-400">A Seguir</div>
          </div>
          <div>
            <div className="text-lg font-bold text-white font-mono tabular-nums">
              {myPosts.length}
            </div>
            <div className="text-xs text-slate-400">Publicações</div>
          </div>
        </div>
      </section>

      {/* Edit Profile & Privacy Controls */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl bg-[#0F131F] border border-white/10 p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-blue-400" />
            <h3 className="text-base font-semibold text-white">Editar Perfil & Privacidade</h3>
          </div>
          {uploadingAvatar && <span className="text-xs text-blue-400">A carregar foto...</span>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Nome Público</label>
            <input
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Identificador (@)</label>
            <input
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.HANDLE_MAX}
              value={handle}
              onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              className="w-full min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">País</label>
            <input
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.COUNTRY_MAX}
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Tipo de Página</label>
            <select
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as AccountType)}
              className="w-full min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 px-3 text-sm text-white"
            >
              <option value="personal">Conta Pessoal</option>
              <option value="creator">Página de Criador</option>
              <option value="business">Página Empresarial</option>
            </select>
            <p className="mt-1 text-[11px] text-slate-400">
              A Página Empresarial é um perfil comercial público e não dá acesso ao Painel Privado do Fundador.
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">Biografia</label>
          <textarea
            rows={3}
            maxLength={BLUEPRINT_LIMITS.BIO_MAX}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full rounded-xl bg-[#05060A] border border-white/10 p-3 text-sm text-white"
          />
        </div>

        <div className="pt-2 border-t border-white/10 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <ShieldCheck className="w-4 h-4 text-purple-400" />
            <span>Controlos de Privacidade e Proteção</span>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isDiscoverable}
              onChange={(e) => setIsDiscoverable(e.target.checked)}
            />
            <span>Permitir que o meu perfil apareça na pesquisa e ranking público</span>
          </label>

          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={privateAccount.isMinor || safetyMode === 'strict'}
              disabled={privateAccount.isMinor}
              onChange={(e) => setSafetyMode(e.target.checked ? 'strict' : 'standard')}
            />
            <span>
              Modo de Segurança Estrito (oculta publicações marcadas para maiores de 18 anos)
              {privateAccount.isMinor ? ' — Obrigatório para menores' : ''}
            </span>
          </label>
        </div>

        {savedMsg && (
          <div className="rounded-xl bg-blue-950/40 border border-blue-500/30 p-3 text-xs text-blue-200">
            {savedMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={saving || uploadingAvatar}
          className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold disabled:opacity-50"
        >
          {saving ? 'A guardar...' : 'Guardar Alterações'}
        </button>
      </form>
    </div>
  );
};
