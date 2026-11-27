import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Film,
  Play,
  Search,
  Sparkles,
} from 'lucide-react';
import { KEIVY_VIDEO_CATALOG, type CatalogVideo } from '../data/keivyVideoCatalog';

interface VideoCatalogBrowserProps {
  compactPreview?: boolean;
  externalSearch?: string;
  externalCountry?: string;
  onCreatePostFromVideo?: (video: CatalogVideo) => void;
}

const FALLBACK_POSTER = '/src/assets/images/keivy_hero_banner_1795685428498.jpg';

export const VideoCatalogBrowser: React.FC<VideoCatalogBrowserProps> = ({
  compactPreview = false,
  externalSearch,
  externalCountry = 'Todos',
  onCreatePostFromVideo,
}) => {
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [internalSearch, setInternalSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(compactPreview ? 6 : 12);
  const [playingIds, setPlayingIds] = useState<Set<string>>(new Set());
  const [failedThumbIds, setFailedThumbIds] = useState<Set<string>>(new Set());
  const [failedVideoIds, setFailedVideoIds] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const searchTerm = (externalSearch !== undefined ? externalSearch : internalSearch)
    .trim()
    .toLowerCase();

  const categories = useMemo(() => {
    const counts: Record<string, number> = {};
    KEIVY_VIDEO_CATALOG.forEach((v) => {
      counts[v.category] = (counts[v.category] ?? 0) + 1;
    });
    const priority = ['Comédia', 'Drama'];
    const ordered = Object.entries(counts).sort(([a], [b]) => {
      const ia = priority.indexOf(a);
      const ib = priority.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return 0;
    });
    return [
      { name: 'Todas', count: KEIVY_VIDEO_CATALOG.length },
      ...ordered.map(([name, count]) => ({ name, count })),
    ];
  }, []);

  const filteredVideos = useMemo(() => {
    return KEIVY_VIDEO_CATALOG.filter((v) => {
      if (selectedCategory !== 'Todas' && v.category !== selectedCategory) return false;
      if (externalCountry !== 'Todos' && v.country !== externalCountry) return false;
      if (!searchTerm) return true;
      return (
        v.title.toLowerCase().includes(searchTerm) ||
        v.category.toLowerCase().includes(searchTerm) ||
        v.authorName.toLowerCase().includes(searchTerm) ||
        v.country.toLowerCase().includes(searchTerm) ||
        v.hashtags.some((t) => t.includes(searchTerm))
      );
    });
  }, [selectedCategory, externalCountry, searchTerm]);

  const visibleVideos = filteredVideos.slice(0, visibleCount);

  const startPlaying = (id: string) => {
    setPlayingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const copyVideoLink = async (video: CatalogVideo) => {
    try {
      await navigator.clipboard.writeText(video.videoUrl);
      setCopiedId(video.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <section className="space-y-4">
      <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <Film className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Catálogo Oficial de Vídeos ({KEIVY_VIDEO_CATALOG.length} Vídeos)
              </h2>
              <p className="text-xs text-slate-400">
                Vídeos públicos verificados por categoria · Atualização v2.0 ativa em todos os links
              </p>
            </div>
          </div>
          <span className="text-xs text-blue-300 font-mono tabular-nums shrink-0">
            {filteredVideos.length} encontrados
          </span>
        </div>

        {externalSearch === undefined && (
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={internalSearch}
              onChange={(e) => {
                setInternalSearch(e.target.value);
                setVisibleCount(compactPreview ? 6 : 12);
              }}
              placeholder={`Pesquisar nos ${KEIVY_VIDEO_CATALOG.length} vídeos (ex: comédia, drama, humor, cinema, música)...`}
              className="w-full min-h-[42px] rounded-xl bg-[#05060A] border border-white/10 pl-10 pr-4 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>
        )}

        {/* Category Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => {
                setSelectedCategory(cat.name);
                setVisibleCount(compactPreview ? 6 : 12);
              }}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                selectedCategory === cat.name
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#05060A] border border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {cat.name} ({cat.count})
            </button>
          ))}
        </div>
      </div>

      {visibleVideos.length === 0 ? (
        <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-8 text-center text-sm text-slate-400">
          Nenhum vídeo corresponde ao filtro atual.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleVideos.map((video) => {
            const isPlaying = playingIds.has(video.id);
            const hasThumbError = failedThumbIds.has(video.id);
            const hasVideoError = failedVideoIds.has(video.id);

            return (
              <article
                key={video.id}
                className="rounded-2xl bg-[#0F131F] border border-white/10 overflow-hidden flex flex-col justify-between"
              >
                <div className="relative aspect-video bg-[#05060A] border-b border-white/10 overflow-hidden">
                  {isPlaying ? (
                    hasVideoError ? (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center space-y-2">
                        <p className="text-xs text-slate-300">
                          Reprodução direta indisponível neste navegador.
                        </p>
                        <a
                          href={video.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium"
                        >
                          Abrir Ficheiro de Vídeo
                        </a>
                      </div>
                    ) : (
                      <video
                        src={video.videoUrl}
                        poster={hasThumbError ? FALLBACK_POSTER : video.thumbUrl}
                        controls
                        autoPlay
                        playsInline
                        preload="metadata"
                        onError={() =>
                          setFailedVideoIds((prev) => new Set(prev).add(video.id))
                        }
                        className="w-full h-full object-contain bg-black"
                      />
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => startPlaying(video.id)}
                      aria-label={`Reproduzir ${video.title}`}
                      className="group relative w-full h-full block text-left"
                    >
                      <img
                        src={hasThumbError ? FALLBACK_POSTER : video.thumbUrl}
                        alt={video.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedThumbIds((prev) => new Set(prev).add(video.id))
                        }
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-12 h-12 rounded-full bg-blue-600/90 group-hover:bg-blue-500 text-white flex items-center justify-center shadow-lg transition-transform group-hover:scale-105">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </div>
                      </div>
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[11px] text-slate-200">
                        <span className="px-2 py-0.5 rounded bg-black/70 border border-white/10 truncate">
                          {video.category}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-black/70 border border-white/10 font-mono shrink-0">
                          {video.sizeMB} MB
                        </span>
                      </div>
                    </button>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                      {video.title}
                    </h3>
                    <p className="text-xs text-slate-400 truncate">
                      {video.authorName} · {video.country} · {video.license}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => copyVideoLink(video)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 flex items-center gap-1.5 transition-colors"
                    >
                      {copiedId === video.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar Link</span>
                        </>
                      )}
                    </button>

                    {onCreatePostFromVideo && (
                      <button
                        type="button"
                        onClick={() => onCreatePostFromVideo(video)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-xs text-purple-200 flex items-center gap-1.5 transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Partilhar no Feed</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {filteredVideos.length > visibleCount && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + (compactPreview ? 6 : 12))}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F131F] hover:bg-white/10 border border-blue-500/30 text-sm font-medium text-blue-300 transition-colors"
          >
            Carregar mais vídeos ({visibleCount} de {filteredVideos.length})
          </button>
        </div>
      )}
    </section>
  );
};
