'use client';
import { useEffect, useRef, useState } from 'react';
import { asset } from '@/lib/game-assets';
import { sfx } from '@/lib/sfx';

export type Scene = 'morning' | 'evening' | 'field';
const FILE: Record<Scene, string> = { morning: 'kotSabah', evening: 'koyAksam', field: 'koyTarla' };
const SCENE_TRANSITION_MS = 1600;
// koyTarla uzerindeki mesale/ates konumlari (% x, y)
const TORCHES = [[64, 21], [80, 51], [53, 78], [52, 50]];

/** Sahneler arasi yumusak gecis + tarlada mesale titremesi. Sesi sadece host cihazinda ac (sound). */
export function DayNightScene({ scene, sound = false, children, className = '', style, background = false, onSceneReady }: {
  scene: Scene;
  sound?: boolean;
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  background?: boolean;
  onSceneReady?: (scene: Scene) => void;
}) {
  const first = useRef(true);
  const sceneReadyCallback = useRef(onSceneReady);
  const [loadedScenes, setLoadedScenes] = useState<Set<Scene>>(() => new Set());
  const isSceneLoaded = loadedScenes.has(scene);

  useEffect(() => {
    sceneReadyCallback.current = onSceneReady;
  }, [onSceneReady]);

  useEffect(() => {
    if (!isSceneLoaded) return;
    const timer = window.setTimeout(() => {
      sceneReadyCallback.current?.(scene);
    }, SCENE_TRANSITION_MS);
    return () => window.clearTimeout(timer);
  }, [scene, isSceneLoaded]);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (sound) sfx.play(scene === 'morning' ? 'dawn' : 'night');
  }, [scene, sound]);
  return (
    <div className={className} style={{
      position: background ? 'fixed' : 'relative',
      inset: background ? 0 : undefined,
      zIndex: background ? 0 : undefined,
      width: background ? '100vw' : '100%',
      height: background ? '100vh' : undefined,
      aspectRatio: background ? 'auto' : '16 / 10',
      overflow: 'hidden',
      background: '#0b0e12',
      ...style,
    }}>
      {(Object.keys(FILE) as Scene[]).map((s) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={s} className={`pixel scene-image scene-image-${s}${s === scene ? ' scene-active' : ' scene-inactive'}`} src={asset(FILE[s])} alt="" draggable={false} loading="eager"
          onLoad={() => setLoadedScenes((loaded) => loaded.has(s) ? loaded : new Set(loaded).add(s))}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: s === 'field' ? '50% 56%' : '50% 60%', opacity: s === scene ? 1 : 0, transition: `opacity ${SCENE_TRANSITION_MS}ms ease, transform ${SCENE_TRANSITION_MS}ms cubic-bezier(.2,.7,.25,1)` }} />
      ))}
      {scene === 'field' && TORCHES.map(([x, y], i) => (
        <div key={i} className="fx-flicker" style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, width: '22%', aspectRatio: '1', transform: 'translate(-50%,-50%)', background: 'radial-gradient(circle, rgba(255,170,60,.35), transparent 65%)', mixBlendMode: 'screen', pointerEvents: 'none', animationDelay: `${i * 0.37}s` }} />
      ))}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', boxShadow: 'inset 0 0 80px rgba(0,0,0,.55)' }} />
      {children}
    </div>
  );
}
