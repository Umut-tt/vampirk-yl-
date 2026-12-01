'use client';
import { useEffect, useRef } from 'react';
import { asset } from '@/lib/game-assets';
import { sfx } from '@/lib/sfx';

export type Scene = 'morning' | 'evening' | 'field';
const FILE: Record<Scene, string> = { morning: 'kotSabah', evening: 'koyAksam', field: 'koyTarla' };
// koyTarla uzerindeki mesale/ates konumlari (% x, y)
const TORCHES = [[64, 21], [80, 51], [53, 78], [52, 50]];

/** Sahneler arasi yumusak gecis + tarlada mesale titremesi. Sesi sadece host cihazinda ac (sound). */
export function DayNightScene({ scene, sound = false, children, className = '', style }: {
  scene: Scene;
  sound?: boolean;
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (sound) sfx.play(scene === 'morning' ? 'dawn' : 'night');
  }, [scene, sound]);
  return (
    <div className={className} style={{ position: 'relative', width: '100%', aspectRatio: '16 / 10', overflow: 'hidden', background: '#0b0e12', ...style }}>
      {(Object.keys(FILE) as Scene[]).map((s) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={s} className="pixel" src={asset(FILE[s])} alt="" draggable={false}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: s === scene ? 1 : 0, transition: 'opacity 1.6s ease' }} />
      ))}
      {scene === 'field' && TORCHES.map(([x, y], i) => (
        <div key={i} className="fx-flicker" style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, width: '22%', aspectRatio: '1', transform: 'translate(-50%,-50%)', background: 'radial-gradient(circle, rgba(255,170,60,.35), transparent 65%)', mixBlendMode: 'screen', pointerEvents: 'none', animationDelay: `${i * 0.37}s` }} />
      ))}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', boxShadow: 'inset 0 0 80px rgba(0,0,0,.55)' }} />
      {children}
    </div>
  );
}
