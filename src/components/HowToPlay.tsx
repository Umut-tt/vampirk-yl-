import type { Role } from "@/lib/game";
import { ROLE_BRIEFS, ROLE_NAMES } from "@/components/player-art";

const STEPS = [
  ["Köyü kurun", "Bir kişi köyü kurar, diğerleri kod ya da QR ile katılır. En az 4 kişi gerekir; herkes aynı masada, kendi telefonundadır."],
  ["Rolünü gizlice öğren", "Kartını basılı tut, rolünü gör, bırak. Sonradan unutursan üstteki Rolüm düğmesi kartı yeniden açar."],
  ["Gece", "Herkes aynı anda tarla oyununu oynar; gizli rolü olanlar bu sırada seçimini yapar. Böylece kimin seçim yaptığı anlaşılmaz."],
  ["Gündüz", "Gece kimin öldüğü açıklanır. Masada konuşun, şüphelendiğiniz kişiyi oylayın. En çok oy alan köyden sürgün edilir; eşitlikte kimse gitmez."],
  ["Kazanmak", "Bütün vampirler giderse köy kazanır. Vampirler kalanların yarısına ulaşırsa vampirler kazanır."],
] as const;

export function HowToPlay({ onClose }: { onClose: () => void }) {
  return <div className="modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="how-to panel" role="dialog" aria-modal="true" aria-labelledby="how-to-title">
      <div className="panel-heading"><h2 id="how-to-title">Nasıl oynanır?</h2><button type="button" className="button button-secondary button-small" onClick={onClose}>Kapat</button></div>
      <ol>{STEPS.map(([title, text]) => <li key={title}><strong>{title}</strong> {text}</li>)}</ol>
      <h3>Roller</h3>
      <dl>{(Object.keys(ROLE_NAMES) as Role[]).map((role) => <div key={role}>
        <dt>{ROLE_NAMES[role]}</dt><dd>{ROLE_BRIEFS[role].night} {ROLE_BRIEFS[role].win}</dd>
      </div>)}</dl>
      <h3>Tarla oyunu</h3>
      <p>İlk gece tohum atıp damla çıkınca sularsın, ikinci gece koşan kunduzlara dokunup kovarsın, üçüncü gece altın rengine dönen ekinleri parmağını kaydırarak biçersin; sonra yeniden başlar. Art arda ve hızlı davrandıkça puan artar. İkinci ve üçüncü gecenin en yüksek puanlısı ya bir saldırıdan koruyan sarımsak ya da sonraki oylamada ek oy kazanır.</p>
    </section>
  </div>;
}
