'use client';
import { useEffect, useRef, useState } from 'react';
import { asset, cardFor } from '@/lib/game-assets';
import { sfx } from '@/lib/sfx';

/**
 * Rol karti. holdToReveal=true: parmak basili tutulunca acilir, birakinca kapanir
 * -> masada yanindakinin rolu gormesi zorlasir (onerilen).
 */
export function FlipCard({ role, label, width = 280, holdToReveal = true, onReveal, onHoldChange }: {
  role: string;
  /** Kartın altındaki boş isim şeridine yazılan rol adı (yalnızca kart açıkken görünür). */
  label?: string;
  width?: number;
  holdToReveal?: boolean;
  onReveal?: () => void;
  /** Kart açık/kapalı değişince haber verir; rol açıklaması yalnızca kart açıkken gösterilsin diye. */
  onHoldChange?: (open: boolean) => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const flippedRef = useRef(false);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const set = (v: boolean) => {
    if (v === flippedRef.current) return;
    flippedRef.current = v;
    if (revealTimer.current) clearTimeout(revealTimer.current);
    setFlipped(v); sfx.play('flip');
    onHoldChange?.(v);
    if (v) {
      onReveal?.();
      revealTimer.current = setTimeout(() => sfx.play('reveal'), 350);
    }
  };
  useEffect(() => () => {
    if (revealTimer.current) clearTimeout(revealTimer.current);
  }, []);
  const cardStyle: React.CSSProperties & { "--flip-card-width": string } = {
    "--flip-card-width": `${width}px`,
    perspective: 900,
    touchAction: "none",
    cursor: "pointer",
    // iPhone'da uzun basınca çıkan "Kaydet / Paylaş" menüsünü ve metin seçimini kapatır;
    // aksi halde menü açılınca dokunma iptal olur ve kart kapanır.
    WebkitTouchCallout: "none",
    WebkitUserSelect: "none",
    userSelect: "none",
    WebkitTapHighlightColor: "transparent",
  };
  // Safari 3B dönüşte arka yüzü her zaman gizlemiyor; bu yüzden yüzler dönüşün ortasında opaklıkla da değişir.
  const face: React.CSSProperties = {
    position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain',
    backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', pointerEvents: 'none',
    WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none',
    transition: 'opacity 0s linear .17s',
  };
  return (
    <div
      role="button"
      tabIndex={0}
      className="flip-card"
      aria-label={flipped ? `${role} rol kartı açık` : 'Rol kartını basılı tutarak aç'}
      aria-pressed={flipped}
      onPointerDown={holdToReveal ? (event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        set(true);
      } : undefined}
      onPointerUp={holdToReveal ? () => set(false) : undefined}
      onPointerLeave={holdToReveal ? () => set(false) : undefined}
      onPointerCancel={holdToReveal ? () => set(false) : undefined}
      onKeyDown={(event) => {
        if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
        if (holdToReveal) set(true);
        else set(!flippedRef.current);
      }}
      onKeyUp={holdToReveal ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') set(false);
      } : undefined}
      onBlur={holdToReveal ? () => set(false) : undefined}
      onClick={!holdToReveal ? () => set(!flippedRef.current) : undefined}
      onContextMenu={(event) => event.preventDefault()}
      style={cardStyle}
    >
      <div style={{ position: 'relative', width: '100%', height: '100%', transformStyle: 'preserve-3d', WebkitTransformStyle: 'preserve-3d', transition: 'transform .45s cubic-bezier(.3,1.2,.4,1)', transform: flipped ? 'rotateY(180deg)' : 'none' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="pixel" style={{ ...face, opacity: flipped ? 0 : 1 }} src={asset('kartArka')} alt="Kapali kart" draggable={false} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="pixel" style={{ ...face, transform: 'rotateY(180deg)', opacity: flipped ? 1 : 0 }} src={asset(cardFor(role))} alt="" draggable={false} />
        {label && <span className="flip-card-label" style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)', opacity: flipped ? 1 : 0, transition: 'opacity 0s linear .17s' }}>{label}</span>}
      </div>
    </div>
  );
}
