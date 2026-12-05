'use client';
import { useState } from 'react';
import { CropGrow } from '@/components/CropGrow';
import { DayNightScene, type Scene } from '@/components/DayNightScene';
import { FlipCard } from '@/components/FlipCard';
import { PixelImg } from '@/components/PixelImg';
import { sfx, type SfxName } from '@/lib/sfx';

const SFX: SfxName[] = ['click', 'secret', 'flip', 'reveal', 'night', 'dawn', 'kill', 'death', 'protect', 'harvest', 'vote', 'win'];

export default function FxDemo() {
  const [scene, setScene] = useState<Scene>('morning');
  const [stage, setStage] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [hit, setHit] = useState<'kill' | 'protect' | null>(null);
  const play = (k: 'kill' | 'protect') => { setHit(null); requestAnimationFrame(() => { setHit(k); sfx.play(k); }); };
  const btn = 'rounded bg-stone-700 px-3 py-2 text-sm text-stone-100';
  return (
    <main className="mx-auto max-w-md space-y-8 bg-stone-900 p-4 text-stone-100" onPointerDown={() => sfx.unlock()}>
      <h1 className="text-xl">FX demo</h1>
      <section className="space-y-2"><h2>Kart (basili tut)</h2><FlipCard role="vampir" width={200} /></section>
      <section className="space-y-2"><h2>Sahne</h2>
        <DayNightScene scene={scene} sound />
        <div className="flex gap-2">{(['morning', 'evening', 'field'] as Scene[]).map((s) => <button key={s} className={btn} onClick={() => setScene(s)}>{s}</button>)}</div>
      </section>
      <section className="space-y-2"><h2>Ekin</h2><CropGrow stage={stage} />
        <button className={btn} onClick={() => { const n = ((stage + 1) % 5) as 0 | 1 | 2 | 3 | 4; setStage(n); sfx.play(n === 4 ? 'harvest' : 'click'); }}>Sonraki asama</button>
      </section>
      <section className="space-y-2"><h2>Gece sonucu</h2>
        <div style={{ position: 'relative', display: 'inline-block' }}>
          <div className={hit === 'kill' ? 'fx-shake fx-death' : ''}><PixelImg name="avatarVali" scale={2} /></div>
          {hit === 'kill' && <><div className="fx-blood" /><div className="fx-pop" style={{ position: 'absolute', right: -8, bottom: -8 }}><PixelImg name="avatarOlum" scale={1} /></div></>}
          {hit === 'protect' && <div className="fx-pop fx-glow" style={{ position: 'absolute', right: -8, bottom: -8 }}><PixelImg name="avatarSarimsakKorumasi" scale={1} /></div>}
        </div>
        <div className="flex gap-2"><button className={btn} onClick={() => play('kill')}>Oldu</button><button className={btn} onClick={() => play('protect')}>Korundu</button></div>
      </section>
      <section className="space-y-2"><h2>Sesler</h2>
        <div className="flex flex-wrap gap-2">{SFX.map((s) => <button key={s} className={btn} onClick={() => sfx.play(s)}>{s}</button>)}</div>
      </section>
    </main>
  );
}
