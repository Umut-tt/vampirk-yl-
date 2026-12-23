"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { FarmView } from "@/lib/game";
import { asset } from "@/lib/game-assets";
import {
  BED_COUNT, beaverRuns, cropStage, hitPoints, ripeCrops, seedBedStage, shuffledBeds, thirstDelay, THIRST_WINDOW_MS,
  type SeedBed,
} from "@/lib/night-games";
import type { Season } from "@/lib/season";
import { sfx } from "@/lib/sfx";

const TITLES = { plant: "Hasat ek", defend: "Kunduzları kov", harvest: "Hasadı biç" } as const;
const NIGHT_NAMES = { plant: "ekim", defend: "koruma", harvest: "hasat" } as const;
const HINTS = {
  plant: "Boş toprağa dokun, tohum at. Damla çıkınca hemen sula; geç kalırsan kurur.",
  defend: "Kunduza yolda ya da ekini kemirirken dokun. Yetişemezsen ekini yer.",
  harvest: "Altın rengine dönen ekinleri parmağını kaydırarak biç. Bekletirsen kargalar yer.",
} as const;

type Float = { id: number; bed: number; text: string; at: number; bad?: boolean };

function Sprite({ name, className }: { name: string; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={asset(name)} alt="" className={className} draggable={false} />;
}

/** Uzun dikey ekranda 3, yatayda ve kısa dikey ekranda 4 sütun: yataklar her iki yönde de parmakla rahat vurulacak büyüklükte kalır. */
function useColumns() {
  const [columns, setColumns] = useState(4);
  useEffect(() => {
    const query = window.matchMedia("(orientation: portrait) and (min-height: 741px)");
    const update = () => setColumns(query.matches ? 3 : 4);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return columns;
}

/**
 * Gece tarla oyunu. Gece sırayla ekim, kunduz kovma ve hasat oynanır; bütün zamanlama
 * src/lib/night-games.ts içindeki saf işlevlerden gelir.
 */
export function NightField({ farm, night, season, durationMs, startedAt, sound, onScore }: {
  farm: FarmView;
  night: number;
  season: Season;
  durationMs: number;
  /** Oyunun başladığı an (bu cihazın saati). */
  startedAt: number;
  /** Hasat sesleri: masada tek bir cihazdan çıksın diye biçme sesi yalnızca kurucuda çalar. */
  sound: boolean;
  onScore: (count: number, points: number) => void;
}) {
  const { mode, seed } = farm;
  const columns = useColumns();
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  const seedBeds = useRef<SeedBed[]>(Array(BED_COUNT).fill(null));
  // Biten yataklar: ekimde sulanan, kovalamada kurtarılan, hasatta biçilen.
  const done = useRef(new Map<number, number>());
  const count = useRef(0);
  const points = useRef(0);
  const combo = useRef(0);
  const floats = useRef<Float[]>([]);
  const noticed = useRef(new Set<string>());
  const sweeping = useRef(false);
  const [sickle, setSickle] = useState<{ x: number; y: number } | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  // Akış gecenin başında sabitlenir; sunucudan gelen yenilemeler oyunu baştan başlatmaz.
  const [plan] = useState(() => ({ planted: farm.planted, beavers: farm.beaverCount, crops: farm.cropCount }));
  const plantedBeds = useMemo(() => new Set(shuffledBeds(seed, plan.planted)), [seed, plan]);
  const beavers = useMemo(() => mode === "defend" ? beaverRuns(seed, plan.planted, plan.beavers, durationMs) : [], [mode, seed, plan, durationMs]);
  const crops = useMemo(() => mode === "harvest" ? ripeCrops(seed, plan.crops, durationMs) : [], [mode, seed, plan, durationMs]);

  useEffect(() => {
    const timer = window.setInterval(repaint, 60);
    return () => window.clearInterval(timer);
  }, []);

  const now = Date.now() - startedAt;
  const timeUp = now >= durationMs;
  const missedBeavers = beavers.filter((run) => !done.current.has(run.bed) && now >= run.eatAt);
  const eatenCrops = crops.filter((crop) => !done.current.has(crop.bed) && cropStage(crop, now) === "eaten");
  const goal = mode === "plant" ? BED_COUNT : mode === "defend" ? beavers.length : crops.length;
  const finished = timeUp || done.current.size + missedBeavers.length + eatenCrops.length >= goal;

  // Kaçırılan kunduz ve konan karga için bir kez uyarı.
  useEffect(() => {
    const once = (key: string, bed: number, text: string, sound: "escape" | "crow") => {
      if (noticed.current.has(key)) return;
      noticed.current.add(key);
      combo.current = 0;
      floats.current.push({ id: noticed.current.size + 1000, bed, text, at: now, bad: true });
      sfx.play(sound);
    };
    missedBeavers.forEach((run) => once(`beaver-${run.id}`, run.bed, "Yedi!", "escape"));
    eatenCrops.forEach((crop) => once(`crop-${crop.bed}`, crop.bed, "Karga yedi", "crow"));
  });

  function hit(bed: number, quickness: number) {
    done.current.set(bed, now);
    count.current += 1;
    combo.current += 1;
    const gained = hitPoints(combo.current, quickness);
    points.current += gained;
    floats.current.push({ id: count.current, bed, text: `+${gained}`, at: now });
    onScore(count.current, points.current);
    if (combo.current > 0 && combo.current % 4 === 0) sfx.play("combo");
  }

  function touchBed(bed: number, dragging: boolean) {
    if (timeUp) return;
    if (mode === "plant") {
      if (dragging || done.current.has(bed)) return;
      const state = seedBeds.current[bed];
      const stage = seedBedStage(state, now);
      if (stage === "empty" || stage === "dry") {
        const attempt = state ? state.attempt + 1 : 0;
        if (stage === "dry") combo.current = 0;
        seedBeds.current[bed] = { sownAt: now, thirstAt: now + thirstDelay(seed, bed, attempt), attempt };
        sfx.play("plant");
      } else if (stage === "thirsty" && state) {
        sfx.play("water");
        hit(bed, 1 - (now - state.thirstAt) / THIRST_WINDOW_MS);
      }
    } else if (mode === "defend") {
      const run = beavers.find((item) => item.bed === bed && !done.current.has(bed) && now >= item.arriveAt && now < item.eatAt);
      if (run && !dragging) touchBeaver(run.id);
    } else {
      const crop = crops.find((item) => item.bed === bed);
      if (!crop || done.current.has(bed)) return;
      const stage = cropStage(crop, now);
      if (stage === "green" && !dragging) {
        combo.current = 0;
        floats.current.push({ id: 5000 + floats.current.length, bed, text: "Daha ham", at: now, bad: true });
      }
      if (stage !== "ripe" && stage !== "crow") return;
      if (sound) sfx.play("harvest");
      hit(bed, stage === "ripe" ? 1 - (now - crop.ripeAt) / (crop.crowAt - crop.ripeAt) : 0);
    }
    repaint();
  }

  function touchBeaver(id: number) {
    const run = beavers[id];
    if (timeUp || !run || done.current.has(run.bed) || now < run.spawnAt || now >= run.eatAt) return;
    sfx.play("whack");
    hit(run.bed, 1 - (now - run.spawnAt) / (run.eatAt - run.spawnAt));
    repaint();
  }

  // Dokunmatik ekranda hareket olayları hep ilk dokunulan öğeye gider; parmağın altındaki öğe ayrıca bulunur.
  function touchAt(x: number, y: number, dragging: boolean) {
    const element = document.elementFromPoint(x, y);
    const beaver = element?.closest<HTMLElement>("[data-beaver]");
    if (beaver) {
      if (!dragging) touchBeaver(Number(beaver.dataset.beaver));
      return;
    }
    const bed = element?.closest<HTMLElement>("[data-plot-index]");
    if (bed && boardRef.current?.contains(bed)) touchBed(Number(bed.dataset.plotIndex), dragging);
  }

  function moveSickle(x: number, y: number) {
    const box = overlayRef.current?.getBoundingClientRect();
    if (mode === "harvest" && box) setSickle({ x: x - box.left, y: y - box.top });
  }

  function endSweep() {
    sweeping.current = false;
    setSickle(null);
  }

  const secondsLeft = Math.max(0, Math.ceil((durationMs - now) / 1000));
  const resultText = mode === "plant" ? `${count.current} ekin ekildi`
    : mode === "defend" ? `${count.current}/${goal} kunduz kovuldu`
      : `${count.current}/${goal} ekin toplandı`;
  floats.current = floats.current.filter((item) => now - item.at < 900);

  return <div
    ref={overlayRef}
    className={`field-game-overlay mode-${mode} field-${season}`}
    role="group"
    aria-label={`Gece mini oyunu: ${TITLES[mode]}`}
    onPointerDown={(event) => {
      event.preventDefault();
      sweeping.current = true;
      moveSickle(event.clientX, event.clientY);
      touchAt(event.clientX, event.clientY, false);
    }}
    onPointerMove={(event) => {
      if (!sweeping.current || mode !== "harvest") return;
      moveSickle(event.clientX, event.clientY);
      // Hızlı kaydırmada aradaki yataklar atlanmasın.
      const steps = event.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const step of steps.length ? steps : [event.nativeEvent]) touchAt(step.clientX, step.clientY, true);
    }}
    onPointerUp={endSweep}
    onPointerCancel={endSweep}
    onPointerLeave={endSweep}
  >
    <div className="field-game-heading">
      <div className="field-game-title"><span>Gece {night} · {NIGHT_NAMES[mode]}</span><h2>{TITLES[mode]}</h2></div>
      <div className="field-game-hud">
        {combo.current > 1 && <span className="combo-chip" key={combo.current}>{combo.current} seri</span>}
        <span className="score-chip">{mode === "plant" ? "Ekilen" : mode === "defend" ? "Kovulan" : "Toplanan"} {count.current}/{goal}</span>
        <span className="score-chip score-points">Puan {points.current}</span>
        <span className={`score-chip score-time${secondsLeft <= 5 ? " is-low" : ""}`}>00:{String(secondsLeft).padStart(2, "0")}</span>
      </div>
      <span className="field-time-bar" aria-hidden="true"><span style={{ transform: `scaleX(${Math.max(0, 1 - now / durationMs)})` }} /></span>
    </div>
    <div className="farm-field">
      <span className="farm-fence farm-fence-top" aria-hidden="true" />
      <div ref={boardRef} className="farm-board" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {Array.from({ length: BED_COUNT }, (_, bed) => {
          const doneAt = done.current.get(bed);
          const isDone = doneAt !== undefined;
          let crop: string | null = null;
          let status = "";
          let label = `Yatak ${bed + 1}`;
          let thirst = 0;
          if (mode === "plant") {
            const state = seedBeds.current[bed];
            const stage = seedBedStage(state, now);
            status = isDone ? "watered" : stage;
            crop = isDone ? "ekinYetis" : stage === "sown" ? "ekinBaslangic" : stage === "thirsty" ? "ekinBuyume" : null;
            if (!isDone && stage === "thirsty" && state) thirst = 1 - (now - state.thirstAt) / THIRST_WINDOW_MS;
            label = isDone ? `Yatak ${bed + 1} sulandı` : stage === "thirsty" ? `Yatak ${bed + 1} sula` : `Ekin ek ${bed + 1}`;
          } else if (mode === "defend") {
            const run = beavers.find((item) => item.bed === bed);
            const eaten = run && !isDone && now >= run.eatAt;
            status = eaten ? "eaten" : plantedBeds.has(bed) ? "growing" : "empty";
            crop = !plantedBeds.has(bed) ? null : eaten ? "ekinToplanmis" : "ekinYetis";
          } else {
            const item = crops.find((entry) => entry.bed === bed);
            const stage = item ? cropStage(item, now) : null;
            status = isDone ? "cut" : stage ?? "empty";
            crop = !item ? null : isDone || stage === "eaten" ? "ekinToplanmis" : stage === "green" ? "ekinYetis" : "ekinTopla";
            label = item ? `Hasadı topla ${bed + 1}` : label;
          }
          const run = mode === "defend" ? beavers.find((item) => item.bed === bed) : undefined;
          const runVisible = run && now >= run.spawnAt && (isDone ? now - doneAt! < 520 : now < run.eatAt + 620);
          const column = bed % columns;
          return <button
            type="button"
            key={bed}
            data-plot-index={bed}
            data-status={status}
            className="farm-plot"
            style={{ zIndex: runVisible ? 4 : undefined }}
            aria-label={label}
            aria-pressed={isDone}
            onClick={(event) => { if (event.detail === 0) touchBed(bed, false); }}
          >
            {crop && <Sprite key={`${crop}-${isDone}`} name={crop} className="farm-crop" />}
            {status === "thirsty" && <span className="farm-thirst"><Sprite name="damla" className="farm-drop" /><span style={{ transform: `scaleX(${thirst})` }} /></span>}
            {mode === "harvest" && isDone && now - doneAt! < 420 && <Sprite name="ekinAnimasyon" className="farm-chaff" />}
            {status === "crow" && <Sprite name="karga" className="farm-crow" />}
            {run && runVisible && <span
              data-beaver={run.id}
              className={`farm-beaver${isDone ? " is-hit" : now >= run.eatAt ? " is-leaving" : now >= run.arriveAt ? " is-eating" : ""}`}
              style={{ "--enter": column < columns / 2 ? "-62cqw" : "62cqw", "--face": column < columns / 2 ? 1 : -1, "--run-ms": `${run.arriveAt - run.spawnAt}ms` } as React.CSSProperties}
            >
              <Sprite name={isDone ? "vurulmusKundur" : now >= run.arriveAt && now < run.eatAt ? "kudnuz" : "kacanKunduz"} className="farm-beaver-img" />
            </span>}
            {floats.current.filter((item) => item.bed === bed).map((item) => <span key={item.id} className={`farm-float${item.bad ? " is-bad" : ""}`}>{item.text}</span>)}
          </button>;
        })}
      </div>
      <span className="farm-fence farm-fence-bottom" aria-hidden="true" />
      {finished && <div className="field-finish" role="status">
        <strong>{resultText}</strong>
        <span>{points.current} puan</span>
      </div>}
    </div>
    <div className="field-game-footer">{finished ? "Tarla işi bitti. Gece sürüyor, sessizce bekle." : HINTS[mode]}</div>
    {sickle && <span className="farm-sickle" style={{ left: sickle.x, top: sickle.y }}><Sprite name="orak" className="farm-sickle-img" /></span>}
  </div>;
}
