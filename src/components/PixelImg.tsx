import { asset, SIZES } from '@/lib/game-assets';

/** Keskin piksel gosterimi. scale tam sayi olmali (2, 3, 4) -> bulaniklik olmaz. */
export function PixelImg({ name, scale = 3, className = '', alt = '' }: { name: string; scale?: number; className?: string; alt?: string }) {
  const [w, h] = SIZES[name] ?? [64, 64];
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={asset(name)} alt={alt} width={w * scale} height={h * scale} draggable={false}
    className={`pixel select-none ${className}`} style={{ width: w * scale, maxWidth: '100%', height: 'auto' }} />;
}
