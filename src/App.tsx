import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Pause, Play, RotateCcw } from 'lucide-react';
import { MeteorDashEngine } from './game/engine';
import { soundEngine } from './game/audio';
import { HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  gameState: 'TITLE_MENU',
  score: 0,
  highScore: 0,
  isNewRecord: false,
  hp: 3,
  maxHp: 3,
  shields: 0,
  wave: 1,
  combo: 1,
  comboTimerRatio: 0,
  dashCooldownRatio: 0,
  coresCollected: 0,
  meteorsShattered: 0,
  survivalSeconds: 0,
};

function formatNumber(n: number): string {
  return n.toLocaleString('id-ID');
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MeteorDashEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new MeteorDashEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.startLoop();

    const handleResize = () => {
      engine.resize(window.innerWidth, window.innerHeight);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }

      if (e.code === 'KeyM' && !e.repeat) {
        setMuted(soundEngine.toggleMute());
        return;
      }

      engine.handleKeyDown(e.code);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      engine.handleKeyUp(e.code);
    };

    const handleBlur = () => {
      engine.clearInputs();
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // Keyboard shortcuts for Title / Pause / Game Over Enter & Space actions
  useEffect(() => {
    const onMenuKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code !== 'Enter' && e.code !== 'Space') return;

      if (hud.gameState === 'TITLE_MENU') {
        e.preventDefault();
        engineRef.current?.startNewGame();
      } else if (hud.gameState === 'PAUSED' && e.code === 'Enter') {
        e.preventDefault();
        engineRef.current?.resumeGame();
      } else if (hud.gameState === 'GAME_OVER') {
        e.preventDefault();
        engineRef.current?.startNewGame();
      }
    };

    window.addEventListener('keydown', onMenuKey);
    return () => window.removeEventListener('keydown', onMenuKey);
  }, [hud.gameState]);

  const handleToggleMute = () => {
    setMuted(soundEngine.toggleMute());
  };

  const handleStart = () => {
    engineRef.current?.startNewGame();
  };

  const handlePause = () => {
    engineRef.current?.pauseGame();
  };

  const handleResume = () => {
    engineRef.current?.resumeGame();
  };

  const handleReturnTitle = () => {
    engineRef.current?.returnToTitle();
  };

  const handleTouchDash = () => {
    engineRef.current?.triggerDash();
  };

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#0B1120] text-slate-100 select-none">
      {/* Isolated 60fps Canvas Container */}
      <div className="absolute inset-0">
        <canvas
          ref={canvasRef}
          className="block h-full w-full cursor-crosshair"
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            engineRef.current?.handlePointerDown(e.clientX, e.clientY, e.button);
          }}
          onPointerMove={(e) => {
            engineRef.current?.handlePointerMove(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            engineRef.current?.handlePointerUp();
          }}
          onPointerCancel={() => {
            engineRef.current?.handlePointerUp();
          }}
        />
      </div>

      {/* =====================================================================
          TITLE SCREEN OVERLAY
         ===================================================================== */}
      {hud.gameState === 'TITLE_MENU' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-6 sm:p-10 md:p-14">
          {/* Top Utility Row: Mute button only */}
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
              className="pointer-events-auto inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700/80 bg-[#0F172A] text-slate-200 transition-colors duration-150 hover:border-slate-500 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
          </div>

          {/* Left-aligned Title Composition over Calm Negative Space */}
          <div className="my-auto max-w-xl">
            <div className="rounded-2xl bg-[#0B1120]/75 p-2 sm:bg-transparent sm:p-0">
              {/* Bespoke Inline SVG Title Lockup */}
              <svg
                viewBox="0 0 460 118"
                className="h-auto w-full max-w-[440px]"
                role="img"
                aria-label="Meteor Dash"
              >
                <defs>
                  <linearGradient id="meteorTitleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#F8FAFC" />
                    <stop offset="100%" stopColor="#CBD5E1" />
                  </linearGradient>
                  <linearGradient id="dashAccentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#FBBF24" />
                    <stop offset="100%" stopColor="#F59E0B" />
                  </linearGradient>
                </defs>
                {/* Emblem Ship & Star Core mark */}
                <g transform="translate(8, 12)">
                  <polygon
                    points="26,20 4,34 10,22 2,20 10,18 4,6"
                    fill="#E2E8F0"
                    stroke="#94A3B8"
                    strokeWidth="1.5"
                  />
                  <polygon points="16,20 9,24 7,20 9,16" fill="#F59E0B" />
                  <line x1="36" y1="20" x2="84" y2="20" stroke="#334155" strokeWidth="2" strokeLinecap="round" />
                  <circle cx="98" cy="20" r="5" fill="#FBBF24" />
                </g>

                {/* Title Wordmark */}
                <text
                  x="6"
                  y="78"
                  fill="url(#meteorTitleGrad)"
                  fontFamily="Outfit, sans-serif"
                  fontWeight="800"
                  fontSize="50"
                  letterSpacing="-1.2"
                >
                  METEOR
                </text>
                <text
                  x="212"
                  y="78"
                  fill="url(#dashAccentGrad)"
                  fontFamily="Outfit, sans-serif"
                  fontWeight="800"
                  fontSize="50"
                  letterSpacing="-1.2"
                >
                  DASH
                </text>
                <text
                  x="8"
                  y="104"
                  fill="#94A3B8"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontWeight="500"
                  fontSize="14.5"
                  letterSpacing="0.2"
                >
                  Hindari badai meteor, hantam dengan Dash, dan kumpulkan inti bintang.
                </text>
              </svg>

              {/* High Score Unboxed Metadata */}
              {hud.highScore > 0 && (
                <div className="mt-4 flex items-center gap-2 text-sm text-slate-300">
                  <span>Skor Terbaik</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="font-mono-num font-bold text-amber-400">
                    {formatNumber(hud.highScore)}
                  </span>
                </div>
              )}

              {/* Primary Start CTA */}
              <div className="mt-6 flex items-center gap-4">
                <button
                  type="button"
                  onClick={handleStart}
                  className="pointer-events-auto inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-lg bg-amber-500 px-8 py-3 font-display text-base font-bold text-slate-950 shadow-lg transition-transform duration-150 hover:bg-amber-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap shrink-0"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Mulai Main</span>
                </button>
              </div>
            </div>
          </div>

          {/* Single Flat Control Hint Line */}
          <div className="text-xs sm:text-sm text-slate-400">
            <span>WASD / Panah Gerak</span>
            <span aria-hidden="true" className="mx-2 text-slate-600">·</span>
            <span>Spasi Dash</span>
            <span aria-hidden="true" className="mx-2 text-slate-600">·</span>
            <span>Esc Jeda</span>
            <span aria-hidden="true" className="mx-2 text-slate-600">·</span>
            <span>M Suara</span>
          </div>
        </div>
      )}

      {/* =====================================================================
          IN-GAME PERIMETER HUD (pointer-events: none wrapper, >=85% unobstructed)
         ===================================================================== */}
      {hud.gameState !== 'TITLE_MENU' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-6">
          {/* Top Perimeter Row */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-Left: Hull HP, Shield & Wave */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-3">
                {/* Hull Heart SVG Icons */}
                <div className="flex items-center gap-1.5" aria-label={`HP ${hud.hp} dari ${hud.maxHp}`}>
                  {Array.from({ length: hud.maxHp }).map((_, idx) => {
                    const active = idx < hud.hp;
                    return (
                      <svg
                        key={idx}
                        viewBox="0 0 24 24"
                        className="h-5 w-5"
                        aria-hidden="true"
                      >
                        <path
                          d="M12 21s-7.2-4.6-9.4-8.8C.9 9 2.6 5 6.4 5c2.2 0 4 1.2 5.6 3.1C13.6 6.2 15.4 5 17.6 5 21.4 5 23.1 9 21.4 12.2 19.2 16.4 12 21 12 21z"
                          fill={active ? '#EF4444' : '#1E293B'}
                          stroke={active ? '#FCA5A5' : '#334155'}
                          strokeWidth="1.5"
                        />
                      </svg>
                    );
                  })}
                </div>
                <span className="font-mono-num text-xs font-bold text-slate-200">
                  HP {hud.hp}/{hud.maxHp}
                </span>

                {hud.shields > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <div className="flex items-center gap-1 text-emerald-400">
                      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                        <polygon
                          points="12,2 21,6.5 21,13 12,22 3,13 3,6.5"
                          fill="#065F46"
                          stroke="#34D399"
                          strokeWidth="2"
                        />
                      </svg>
                      <span className="font-mono-num text-xs font-bold">+{hud.shields}</span>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Gelombang</span>
                <span className="font-mono-num font-bold text-slate-200">{hud.wave}</span>
                {hud.highScore > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>Terbaik</span>
                    <span className="font-mono-num text-slate-300">{formatNumber(hud.highScore)}</span>
                  </>
                )}
              </div>
            </div>

            {/* Top-Right: Score, Combo & Mute/Pause Controls */}
            <div className="flex items-start gap-4">
              <div className="text-right">
                <div className="font-mono-num text-2xl sm:text-3xl font-bold leading-none text-slate-100">
                  {formatNumber(hud.score)}
                </div>
                <div className="mt-1.5 flex items-center justify-end gap-2">
                  {hud.combo > 1 ? (
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-xs font-bold text-amber-400">
                        x{hud.combo} Kombo
                      </span>
                      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-amber-400 transition-transform duration-75 origin-left"
                          style={{ transform: `scaleX(${hud.comboTimerRatio})` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">Inti: {hud.coresCollected}</span>
                  )}
                </div>
              </div>

              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700/80 bg-[#0F172A] text-slate-200 transition-colors duration-150 hover:border-slate-500 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                {hud.gameState === 'PLAYING' && (
                  <button
                    type="button"
                    onClick={handlePause}
                    aria-label="Jeda permainan"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700/80 bg-[#0F172A] text-slate-200 transition-colors duration-150 hover:border-slate-500 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                  >
                    <Pause className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Perimeter Row: Dash Readiness & Touch Dash Button */}
          <div className="flex items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2 text-xs">
                <span className={hud.dashCooldownRatio <= 0 ? 'font-semibold text-sky-400' : 'text-slate-400'}>
                  {hud.dashCooldownRatio <= 0 ? 'Dash Siap' : 'Mengisi Dash'}
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="text-slate-500">Spasi / Klik Kanan</span>
              </div>
              <div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full origin-left transition-transform duration-75 ${
                    hud.dashCooldownRatio <= 0 ? 'bg-sky-400' : 'bg-slate-500'
                  }`}
                  style={{ transform: `scaleX(${1 - hud.dashCooldownRatio})` }}
                />
              </div>
            </div>

            {hud.gameState === 'PLAYING' && (
              <button
                type="button"
                onClick={handleTouchDash}
                disabled={hud.dashCooldownRatio > 0}
                className="pointer-events-auto sm:hidden inline-flex h-12 min-w-[84px] items-center justify-center rounded-lg border border-sky-400/50 bg-[#0F172A] px-4 font-display text-sm font-bold text-sky-300 transition-opacity duration-150 disabled:opacity-40 active:scale-95"
              >
                Dash
              </button>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          PAUSE MODAL (Solid Slate Surface, No backdrop-filter over Canvas)
         ===================================================================== */}
      {hud.gameState === 'PAUSED' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pause-title"
            className="w-full max-w-sm rounded-xl border border-slate-800 bg-[#0F172A] p-6 shadow-2xl"
          >
            <h2 id="pause-title" className="font-display text-2xl font-bold text-slate-100">
              Permainan Dijeda
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Gelombang {hud.wave} · Skor {formatNumber(hud.score)}
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleResume}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 font-display text-sm font-bold text-slate-950 transition-colors duration-150 hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Lanjutkan</span>
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors duration-150 hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Ulangi</span>
              </button>
              <button
                type="button"
                onClick={handleReturnTitle}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg px-5 py-2.5 text-sm font-medium text-slate-400 transition-colors duration-150 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 whitespace-nowrap"
              >
                Menu Utama
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          GAME OVER MODAL
         ===================================================================== */}
      {hud.gameState === 'GAME_OVER' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/75 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="gameover-title"
            className="w-full max-w-md rounded-xl border border-slate-800 bg-[#0F172A] p-7 shadow-2xl"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="gameover-title" className="font-display text-2xl font-bold text-slate-100">
                Permainan Selesai
              </h2>
              {hud.isNewRecord && (
                <span className="text-xs font-bold text-amber-400">
                  Rekor Baru
                </span>
              )}
            </div>

            <div className="mt-5 border-y border-slate-800 py-5">
              <div className="text-xs text-slate-400">Skor Akhir</div>
              <div className="mt-1 font-mono-num text-4xl font-bold text-amber-400">
                {formatNumber(hud.score)}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Skor Terbaik <span className="font-mono-num text-slate-200">{formatNumber(hud.highScore)}</span>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-4 text-left">
              <div>
                <div className="text-xs text-slate-400">Gelombang</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-slate-100">
                  {hud.wave}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Inti Bintang</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-slate-100">
                  {hud.coresCollected}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Bertahan</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-slate-100">
                  {formatDuration(hud.survivalSeconds)}
                </div>
              </div>
            </div>

            <div className="mt-7 flex items-center gap-3">
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-500 px-6 py-2.5 font-display text-sm font-bold text-slate-950 transition-colors duration-150 hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Main Lagi</span>
              </button>
              <button
                type="button"
                onClick={handleReturnTitle}
                className="inline-flex min-h-[46px] items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors duration-150 hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 whitespace-nowrap"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
