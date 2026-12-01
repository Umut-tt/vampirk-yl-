'use client';
import { PixelImg } from './PixelImg';

const STAGES = ['ekinBaslangic', 'ekinBuyume', 'ekinYetis', 'ekinFinal', 'ekinToplanmis'];

/** stage 0..4 (4 = hasat edildi). Her asamada kisa 'pop' animasyonu. */
export function CropGrow({ stage, scale = 3 }: { stage: 0 | 1 | 2 | 3 | 4; scale?: number }) {
  return <div key={stage} className="fx-pop" style={{ display: 'inline-block' }}><PixelImg name={STAGES[stage]} scale={scale} alt="Ekin" /></div>;
}
