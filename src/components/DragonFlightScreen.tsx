import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LEBEN,
  alleFragen,
  antworten,
  istRichtig,
  leererStand,
  naechsteBox,
  rundeBauen,
  type Antwortnotiz,
  type Frage,
  type FrageArt,
  type Kategorie,
  type Lernhilfe,
  type Stand,
  type Stufe,
} from '@pruefung/core';
import {
  ChevronUp,
  ChevronDown,
  Compass,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Star,
  Sparkles,
  Wind,
  Zap,
  ArrowLeft,
  Undo2,
  Trash2,
} from 'lucide-react';
import { audioEngine } from '../lib/audioEngine';
import { flightAudio } from '../lib/flightAudio';
import { DRAGONS } from '../lib/dragons';
import {
  beantworteteIdNotieren,
  beantworteteIdsLesen,
  fortschrittLesen,
  fortschrittSchreiben,
  verlaufNotieren,
} from '../lib/fortschritt';
import {
  KINGDOMS,
  getStageQuestionPool,
  type StageDefinition,
} from '../lib/kingdoms';
import { computeStars } from '../lib/kingdomProgress';
import { DragonCompanion } from './DragonCompanion';
import { CelebrationCanvas } from './CelebrationCanvas';
import { DragonFlightEngine } from '../three/DragonFlightEngine';
import { KINGDOM_PALETTES_3D } from '../three/kingdomWorld3D';
import type { DragonFlightState, FlightSnapshot } from '../three/types';

interface Props {
  stufe: Stufe;
  lernhilfe: Lernhilfe | null;
  laedt: boolean;
  onStufe?: (stufe: Stufe) => void;
  stage?: StageDefinition | null;
  soundEnabled?: boolean;
  onExitToMap?: () => void;
  onStageFinish?: (result: {
    score: number;
    correct: number;
    total: number;
    livesLeft: number;
  }) => void;
}

interface ReviewEntry {
  frage: Frage;
  antwort: string;
  richtig: boolean;
}

const STATE_LABEL_DE: Record<DragonFlightState, string> = {
  idle: 'Ruhe',
  takeoff_prep: 'Startbereit',
  takeoff: 'Abheben',
  cruise: 'Gleitflug',
  fast: 'Schnellflug',
  boost: 'Schub',
  climb: 'Steigflug',
  dive: 'Sturzflug',
  bank_left: 'Linkskurve',
  bank_right: 'Rechtskurve',
  landing_approach: 'Anflug',
  landing: 'Landung',
  hover: 'Schweben',
  victory: 'Siegflug',
};

const SHRINE_BADGE_DE: Record<Stufe, string> = {
  A1: 'Waldbibliothek',
  A2: 'Kristallschrift',
  B1: 'Himmelsarchiv',
  B2: 'Feuertafel',
};

const ART_LABEL_DE: Record<FrageArt, string> = {
  artikel: 'Artikel',
  plural: 'Plural',
  bedeutung: 'Bedeutung',
  gegenteil: 'Gegenteil',
  verbform: 'Verbform',
  verbluecke: 'Verblücke',
  tabelle: 'Tabelle',
  regel: 'Grammatik',
  funktion: 'Redemittel',
  phrasenluecke: 'Ausdruck',
  bauen: 'Satzbau',
};

/**
 * Deterministic shuffle helper for diverse round assembly.
 */
function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = items.slice();
  let s = (seed >>> 0) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Builds a guaranteed, rich, varied round of real @pruefung/core German questions:
 * - Never empty (prevents getting stuck on 'loading').
 * - Starts from the stage's real topicHint pool, then weaves in distinct question
 *   types (including sentence building `bauen`) from the same level so consecutive
 *   questions stay fresh, varied, and approachable.
 */
function buildDiverseStageRound(
  lernhilfe: Lernhilfe,
  stage: StageDefinition | null,
  stufe: Stufe,
  seed: number,
  sessionExcludedIds?: ReadonlySet<string>,
): Frage[] {
  const kat: Kategorie = stage?.kategorie ?? 'gemischt';
  const targetLen = stage ? Math.max(4, Math.min(stage.roundLength, 10)) : 8;
  const standFs = fortschrittLesen(stufe, kat);

  const stagePool = stage ? getStageQuestionPool(lernhilfe, stage) : [];
  const allLevelPool = alleFragen(lernhilfe, 'gemischt', lernhilfe.titel.length);
  const katPool = alleFragen(lernhilfe, kat, lernhilfe.titel.length);

  // Exclude every question already answered (whether solved right or lost on) so questions never repeat!
  const answeredRecord = beantworteteIdsLesen(stufe);
  const isUnseen = (q: Frage) =>
    !(q.id in answeredRecord) && !(sessionExcludedIds?.has(q.id) ?? false);

  const freshStagePool = stagePool.filter(isUnseen);
  const freshKatPool = katPool.filter(isUnseen);
  const freshAllPool = allLevelPool.filter(isUnseen);

  const primaryBase =
    freshStagePool.length > 0
      ? freshStagePool
      : freshKatPool.length > 0
        ? freshKatPool
        : freshAllPool;

  const primaryOrdered =
    primaryBase.length > 0 ? rundeBauen(primaryBase, standFs, seed) : [];
  const usedIds = new Set<string>();
  const picked: Frage[] = [];

  const pushUnique = (q: Frage) => {
    if (usedIds.has(q.id)) return false;
    usedIds.add(q.id);
    picked.push(q);
    return true;
  };

  // Take up to ~60% from the focused unseen stage pool, keeping varied types
  const primaryQuota = Math.max(2, Math.ceil(targetLen * 0.6));
  const seenArtCounts = new Map<FrageArt, number>();
  for (const q of primaryOrdered) {
    if (picked.length >= primaryQuota) break;
    const c = seenArtCounts.get(q.art) ?? 0;
    if (
      c >= 2 &&
      primaryOrdered.some(
        (o) => !usedIds.has(o.id) && (seenArtCounts.get(o.art) ?? 0) < 2,
      )
    ) {
      continue;
    }
    if (pushUnique(q)) seenArtCounts.set(q.art, c + 1);
  }

  // Enrich strictly from unseen questions across the whole level first
  const extrasByArt = new Map<FrageArt, Frage[]>();
  for (const q of seededShuffle(freshAllPool, seed + 7919)) {
    if (usedIds.has(q.id)) continue;
    const list = extrasByArt.get(q.art) ?? [];
    list.push(q);
    extrasByArt.set(q.art, list);
  }

  // Pull one unseen sentence-builder (`bauen`) if available and not already present
  if (!picked.some((q) => q.art === 'bauen')) {
    const bauenList = extrasByArt.get('bauen');
    if (bauenList && bauenList.length > 0) {
      const bq = bauenList.shift()!;
      pushUnique(bq);
    }
  }

  // Round-robin fill across different unseen question types so the round feels lively & varied
  const artKeys = seededShuffle(Array.from(extrasByArt.keys()), seed + 31);
  let madeProgress = true;
  while (picked.length < targetLen && madeProgress) {
    madeProgress = false;
    for (const art of artKeys) {
      if (picked.length >= targetLen) break;
      const list = extrasByArt.get(art);
      if (list && list.length > 0) {
        const nextQ = list.shift()!;
        if (pushUnique(nextQ)) madeProgress = true;
      }
    }
  }

  // Pad with any remaining unseen items from primaryOrdered or freshAllPool
  for (const q of primaryOrdered) {
    if (picked.length >= targetLen) break;
    pushUnique(q);
  }
  for (const q of seededShuffle(freshAllPool, seed + 421)) {
    if (picked.length >= targetLen) break;
    pushUnique(q);
  }

  // Fallback ONLY if 100% of all questions in the entire level have already been answered:
  // pick oldest-answered questions (excluding the current session whenever possible).
  if (picked.length < targetLen) {
    const notInSession = allLevelPool
      .filter((q) => !usedIds.has(q.id) && !(sessionExcludedIds?.has(q.id) ?? false))
      .sort((a, b) => (answeredRecord[a.id] ?? 0) - (answeredRecord[b.id] ?? 0));
    for (const q of notInSession) {
      if (picked.length >= targetLen) break;
      pushUnique(q);
    }
    if (picked.length < targetLen) {
      const anyRemaining = allLevelPool
        .filter((q) => !usedIds.has(q.id))
        .sort((a, b) => (answeredRecord[a.id] ?? 0) - (answeredRecord[b.id] ?? 0));
      for (const q of anyRemaining) {
        if (picked.length >= targetLen) break;
        pushUnique(q);
      }
    }
  }

  // Interleave so identical question types rarely appear back-to-back
  const result: Frage[] = [];
  const remaining = picked.slice();
  while (remaining.length > 0) {
    const prevArt = result.length > 0 ? result[result.length - 1]!.art : null;
    const diffIdx = remaining.findIndex((q) => q.art !== prevArt);
    const takeIdx = diffIdx >= 0 ? diffIdx : 0;
    result.push(remaining.splice(takeIdx, 1)[0]!);
  }

  return result;
}

function saatWaehlen(): number {
  const gewuenscht = Number(new URLSearchParams(window.location.search).get('saat'));
  return Number.isFinite(gewuenscht) && gewuenscht > 0 ? gewuenscht : Date.now();
}

function getArticleClass(text: string): string {
  const trimmed = text.trim().toLowerCase();
  if (trimmed === 'der') return 'dk3d-opt--der';
  if (trimmed === 'die') return 'dk3d-opt--die';
  if (trimmed === 'das') return 'dk3d-opt--das';
  return '';
}

const INITIAL_SNAP: FlightSnapshot = {
  speed: 22,
  speedRatio: 0.25,
  altitude: 24,
  headingDeg: 0,
  state: 'takeoff',
  mode: 'intro',
  dashCharge: 1,
  distToTarget: 120,
  targetBearingDeg: 0,
  ringsCollected: 0,
  totalRings: 0,
  nearShrine: false,
  blurIntensity: 0,
  hurtFlash: 0,
};

export function DragonFlightScreen({
  stufe,
  lernhilfe,
  laedt,
  stage = null,
  soundEnabled,
  onExitToMap,
  onStageFinish,
}: Props) {
  const dragon = DRAGONS[stufe];
  const kingdom = KINGDOMS[stufe];
  const palette3d = KINGDOM_PALETTES_3D[stufe];
  const ton = soundEnabled ?? audioEngine.isEnabled();

  const [phase, setPhase] = useState<'loading' | 'flight' | 'ende'>('loading');
  const [kategorie, setKategorie] = useState<Kategorie>(stage?.kategorie ?? 'gemischt');
  const [fragen, setFragen] = useState<Frage[]>([]);
  const [nr, setNr] = useState(0);
  const [stand, setStand] = useState<Stand>(leererStand());
  const [verlauf, setVerlauf] = useState<ReviewEntry[]>([]);
  const [lastStageStars, setLastStageStars] = useState<0 | 1 | 2 | 3>(0);

  const [snap, setSnap] = useState<FlightSnapshot>(INITIAL_SNAP);
  const [questionOpen, setQuestionOpen] = useState(false);
  const [answered, setAnswered] = useState<{
    given: string;
    richtig: boolean;
  } | null>(null);
  const [builtIndices, setBuiltIndices] = useState<number[]>([]);
  const [paused, setPaused] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [runSeed, setRunSeed] = useState(0);

  // Refs to keep Three.js engine mounted smoothly across React state updates
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<DragonFlightEngine | null>(null);
  const standRef = useRef(stand);
  const fragenRef = useRef(fragen);
  const nrRef = useRef(nr);
  const kategorieRef = useRef(kategorie);
  const questionOpenRef = useRef(questionOpen);
  const answeredRef = useRef(answered);
  const pausedRef = useRef(paused);
  const phaseRef = useRef(phase);
  const tonRef = useRef(ton);
  const onStageFinishRef = useRef(onStageFinish);
  const autoStartedRef = useRef<string | null>(null);
  const sessionAnsweredRef = useRef<Set<string>>(new Set());

  standRef.current = stand;
  fragenRef.current = fragen;
  nrRef.current = nr;
  kategorieRef.current = kategorie;
  questionOpenRef.current = questionOpen;
  answeredRef.current = answered;
  pausedRef.current = paused;
  phaseRef.current = phase;
  tonRef.current = ton;
  onStageFinishRef.current = onStageFinish;

  // Pointer-drag camera look-around state (pointerId-isolated for multi-touch)
  const dragRef = useRef<{
    active: boolean;
    id: number | null;
    lastX: number;
    lastY: number;
  }>({
    active: false,
    id: null,
    lastX: 0,
    lastY: 0,
  });

  // Mobile virtual joystick state (pointerId-isolated)
  const joystickRef = useRef<{
    active: boolean;
    id: number | null;
    originX: number;
    originY: number;
    maxR: number;
  }>({ active: false, id: null, originX: 0, originY: 0, maxR: 42 });
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState(false);

  const currentFrage = fragen[nr] ?? null;

  const shrineLabels = useMemo(
    () =>
      fragen.map((f, i) =>
        f.hinweis ? `${i + 1}. ${f.hinweis}` : `${i + 1}. Station`,
      ),
    [fragen],
  );

  // Build real, varied question round from @pruefung/core (never empty!)
  const startRound = useCallback(
    (seedOffset = 0) => {
      if (!lernhilfe) return;
      const kat: Kategorie = stage?.kategorie ?? 'gemischt';
      const round = buildDiverseStageRound(
        lernhilfe,
        stage,
        stufe,
        saatWaehlen() + seedOffset,
        sessionAnsweredRef.current,
      );

      setKategorie(kat);
      setFragen(round);
      setNr(0);
      setStand(leererStand());
      setVerlauf([]);
      setLastStageStars(0);
      setQuestionOpen(false);
      setAnswered(null);
      setBuiltIndices([]);
      setPaused(false);
      setShowGuide(true);
      setContextLost(false);
      setSnap(INITIAL_SNAP);
      setPhase(round.length > 0 ? 'flight' : 'loading');
      setRunSeed((n) => n + 1);
    },
    [lernhilfe, stage, stufe],
  );

  // Auto-start once lernhilfe is ready
  useEffect(() => {
    if (!lernhilfe) return;
    const key = stage?.id ?? `free-${stufe}`;
    if (autoStartedRef.current === key) return;
    autoStartedRef.current = key;
    startRound(0);
  }, [lernhilfe, stage, stufe, startRound]);

  // Auto-dismiss first-entry flight guide after 7s
  useEffect(() => {
    if (phase !== 'flight' || !showGuide) return;
    const t = window.setTimeout(() => setShowGuide(false), 7000);
    return () => window.clearTimeout(t);
  }, [phase, showGuide]);

  // Sync environmental wind audio & soft background music with soundEnabled & phase
  useEffect(() => {
    if (phase === 'flight' && ton && !paused) {
      flightAudio.startAmbience(stufe);
      audioEngine.startMusic();
    } else {
      flightAudio.stopAmbience();
      audioEngine.stopMusic();
    }
    return () => {
      flightAudio.stopAmbience();
      audioEngine.stopMusic();
    };
  }, [phase, ton, paused, stufe]);

  // Mount & manage the real Three.js DragonFlightEngine
  useEffect(() => {
    if (phase !== 'flight' || fragen.length === 0) return;
    const container = mountRef.current;
    if (!container) return;

    let engine: DragonFlightEngine | null = null;
    try {
      engine = new DragonFlightEngine(container, stufe, shrineLabels, {
        onSnapshot: (nextSnap) => {
          setSnap(nextSnap);
          if (tonRef.current && !pausedRef.current) {
            flightAudio.updateWind(nextSnap.speedRatio);
          }
        },
        onArriveShrine: (shrineIdx) => {
          if (tonRef.current) flightAudio.playShrineArrival();
          let clampedIdx = Math.max(0, Math.min(fragenRef.current.length - 1, shrineIdx));
          const candidate = fragenRef.current[clampedIdx];
          if (candidate && sessionAnsweredRef.current.has(candidate.id)) {
            const firstUnanswered = fragenRef.current.findIndex(
              (q) => !sessionAnsweredRef.current.has(q.id),
            );
            if (firstUnanswered >= 0) {
              clampedIdx = firstUnanswered;
            }
          }
          nrRef.current = clampedIdx;
          setNr(clampedIdx);
          setQuestionOpen(true);
          setAnswered(null);
          setBuiltIndices([]);
        },
        onRingCollect: () => {
          if (tonRef.current) flightAudio.playRingPass();
          const cur = standRef.current;
          const updated: Stand = { ...cur, punkte: cur.punkte + 15 };
          standRef.current = updated;
          setStand(updated);
        },
        onWingFlap: (strength) => {
          if (tonRef.current && !pausedRef.current && !questionOpenRef.current) {
            flightAudio.playWingFlap(strength);
          }
        },
        onBoostStart: () => {
          if (tonRef.current) flightAudio.playBoost();
        },
        onLanded: () => {
          setShowGuide(false);
        },
        onContextLost: () => {
          setContextLost(true);
          // Auto-recovery attempt after 1.4s for mobile WebViews that temporarily lose context
          window.setTimeout(() => {
            setContextLost(false);
            setRunSeed((n) => n + 1);
          }, 1400);
        },
        onContextRestored: () => {
          setContextLost(false);
          setRunSeed((n) => n + 1);
        },
        onWebGLUnsupported: (reason) => {
          setWebglError(reason);
        },
      });
      engineRef.current = engine;
      setWebglError(null);
      setContextLost(false);
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : '3D-Grafik konnte nicht gestartet werden.',
      );
      engineRef.current = null;
    }

    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
    // Intentionally keyed to runSeed + stufe + phase so React HUD updates never recreate WebGL
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, stufe, runSeed]);

  // If WebGL fails completely, still allow direct shrine question answering
  useEffect(() => {
    if (webglError && phase === 'flight' && !questionOpen) {
      setQuestionOpen(true);
    }
  }, [webglError, phase, questionOpen]);

  // Answer validation & Leitner / score / history persistence (100% preserved)
  const submitAnswer = useCallback(
    (answerText: string) => {
      const f = fragenRef.current[nrRef.current];
      if (!f || answeredRef.current) return;

      const richtig = istRichtig(f, answerText);
      const neu = antworten(standRef.current, richtig);
      standRef.current = neu;
      setStand(neu);

      const kat = kategorieRef.current;
      const fs = fortschrittLesen(stufe, kat);
      fortschrittSchreiben(stufe, kat, {
        ...fs,
        boxen: {
          ...fs.boxen,
          [f.id]: naechsteBox(fs.boxen[f.id] ?? 0, richtig),
        },
      });
      const notiz: Antwortnotiz = {
        id: f.id,
        kategorie: f.kategorie,
        antwort: answerText,
        richtig,
        zeit: Date.now(),
      };
      sessionAnsweredRef.current.add(f.id);
      beantworteteIdNotieren(stufe, f.id);
      verlaufNotieren(stufe, notiz);
      setVerlauf((prev) => [...prev, { frage: f, antwort: answerText, richtig }]);
      setAnswered({ given: answerText, richtig });

      engineRef.current?.notifyAnswer(richtig);

      if (tonRef.current) {
        if (richtig) {
          audioEngine.playRight();
          audioEngine.playFireworkPop(standRef.current.serie >= 2);
        } else {
          audioEngine.playWrong();
        }
      }
    },
    [stufe],
  );

  // Advance to next shrine or complete stage with real star calculation
  const advanceAfterQuestion = useCallback(() => {
    const alle = fragenRef.current;
    const jetzt = nrRef.current;
    const s = standRef.current;
    const kat = kategorieRef.current;

    const currentF = alle[jetzt];
    if (currentF) sessionAnsweredRef.current.add(currentF.id);
    const nextIdx = alle.findIndex((q) => !sessionAnsweredRef.current.has(q.id));

    if (s.leben <= 0 || nextIdx === -1) {
      const fs = fortschrittLesen(stufe, kat);
      fortschrittSchreiben(stufe, kat, {
        ...fs,
        bestePunkte: Math.max(fs.bestePunkte, s.punkte),
        besteSerie: Math.max(fs.besteSerie, s.besteSerie),
        gespielt: fs.gespielt + 1,
      });
      const stars = computeStars(s.richtig, alle.length, s.leben);
      setLastStageStars(stars);
      onStageFinishRef.current?.({
        score: s.punkte,
        correct: s.richtig,
        total: alle.length,
        livesLeft: s.leben,
      });
      if (tonRef.current) {
        if (s.leben <= 0) audioEngine.playGameOver();
        else audioEngine.playVictory();
      }
      setQuestionOpen(false);
      setAnswered(null);
      setPhase('ende');
      return;
    }

    setNr(nextIdx);
    setAnswered(null);
    setBuiltIndices([]);
    setQuestionOpen(webglError !== null);
    engineRef.current?.resumeFlightAfterQuestion(nextIdx);
  }, [stufe, webglError]);

  const togglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev;
      engineRef.current?.setPaused(next);
      return next;
    });
  }, []);

  // Desktop keyboard controls (never interfere with answering questions!)
  useEffect(() => {
    if (phase !== 'flight') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        togglePause();
        return;
      }

      if (pausedRef.current) return;

      // When question overlay is open, only Enter/Space advances AFTER answering
      if (questionOpenRef.current) {
        if (
          answeredRef.current &&
          (e.key === 'Enter' || e.key === ' ')
        ) {
          e.preventDefault();
          advanceAfterQuestion();
        }
        return;
      }

      const eng = engineRef.current;
      if (!eng) return;

      switch (e.key) {
        case 'w':
        case 'W':
        case 'ArrowUp':
          eng.setInput({ forward: true });
          setShowGuide(false);
          e.preventDefault();
          break;
        case 's':
        case 'S':
        case 'ArrowDown':
          eng.setInput({ backward: true });
          setShowGuide(false);
          e.preventDefault();
          break;
        case 'a':
        case 'A':
        case 'ArrowLeft':
          eng.setInput({ left: true });
          setShowGuide(false);
          e.preventDefault();
          break;
        case 'd':
        case 'D':
        case 'ArrowRight':
          eng.setInput({ right: true });
          setShowGuide(false);
          e.preventDefault();
          break;
        case ' ':
          eng.setInput({ climb: true, flap: true });
          setShowGuide(false);
          e.preventDefault();
          break;
        case 'c':
        case 'C':
        case 'Control':
          eng.setInput({ descend: true });
          setShowGuide(false);
          break;
        case 'Shift':
          eng.triggerBoost();
          setShowGuide(false);
          e.preventDefault();
          break;
        case 'f':
        case 'F':
          eng.flyToActiveShrine();
          setShowGuide(false);
          break;
        case 'e':
        case 'E':
          eng.enterShrineNow();
          setShowGuide(false);
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      switch (e.key) {
        case 'w':
        case 'W':
        case 'ArrowUp':
          eng.setInput({ forward: false });
          break;
        case 's':
        case 'S':
        case 'ArrowDown':
          eng.setInput({ backward: false });
          break;
        case 'a':
        case 'A':
        case 'ArrowLeft':
          eng.setInput({ left: false });
          break;
        case 'd':
        case 'D':
        case 'ArrowRight':
          eng.setInput({ right: false });
          break;
        case ' ':
          eng.setInput({ climb: false });
          break;
        case 'c':
        case 'C':
        case 'Control':
          eng.setInput({ descend: false });
          break;
      }
    };

    const onBlur = () => {
      joystickRef.current = { active: false, id: null, originX: 0, originY: 0, maxR: 42 };
      dragRef.current = { active: false, id: null, lastX: 0, lastY: 0 };
      setJoyActive(false);
      setKnobOffset({ x: 0, y: 0 });
      engineRef.current?.setInput({
        forward: false,
        backward: false,
        left: false,
        right: false,
        climb: false,
        descend: false,
        steerX: 0,
        steerY: 0,
        steerPitch: 0,
      });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [phase, togglePause, advanceAfterQuestion]);

  const camOffsetRef = useRef({ yaw: 0, pitch: 0 });

  // Multi-touch safe camera look-around drag over canvas
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (
      target.closest('button') ||
      target.closest('.dk3d-shrine-wrap') ||
      target.closest('.dk3d-touch') ||
      target.closest('.dk3d-hud-top') ||
      target.closest('.dk3d-hud-bottom')
    ) {
      return;
    }
    if (joystickRef.current.active && joystickRef.current.id === e.pointerId) return;
    if (dragRef.current.active) return;
    dragRef.current = {
      active: true,
      id: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      !dragRef.current.active ||
      dragRef.current.id !== e.pointerId ||
      questionOpenRef.current ||
      pausedRef.current
    ) {
      return;
    }
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) {
      dragRef.current.active = false;
      dragRef.current.id = null;
      return;
    }
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    const eng = engineRef.current;
    if (!eng) return;

    const yawScale = e.pointerType === 'touch' ? -0.0068 : -0.0055;
    const pitchScale = e.pointerType === 'touch' ? 0.0046 : 0.0038;
    camOffsetRef.current.yaw = Math.max(
      -1.05,
      Math.min(1.05, camOffsetRef.current.yaw + dx * yawScale),
    );
    camOffsetRef.current.pitch = Math.max(
      -0.34,
      Math.min(0.48, camOffsetRef.current.pitch + dy * pitchScale),
    );
    eng.setInput({
      camYawOffset: camOffsetRef.current.yaw,
      camPitchOffset: camOffsetRef.current.pitch,
    });
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || dragRef.current.id !== e.pointerId) return;
    dragRef.current = { active: false, id: null, lastX: 0, lastY: 0 };
    camOffsetRef.current = { yaw: 0, pitch: 0 };
  };

  // Smooth response curve for virtual flight stick (precision center deadzone + responsive full bank)
  const shapeStickAxis = (v: number): number => {
    const dead = 0.08;
    const av = Math.abs(v);
    if (av <= dead) return 0;
    const norm = (av - dead) / (1 - dead);
    return Math.sign(v) * Math.pow(norm, 1.18);
  };

  // Virtual touch joystick handlers (mobile/tablet multi-touch safe)
  const updateJoyFromPoint = (
    px: number,
    py: number,
    cx: number,
    cy: number,
    maxR: number,
  ) => {
    const rawX = px - cx;
    const rawY = py - cy;
    const dist = Math.hypot(rawX, rawY);
    const scale = dist > maxR ? maxR / dist : 1;
    const dx = rawX * scale;
    const dy = rawY * scale;
    setKnobOffset({ x: dx, y: dy });

    const nx = shapeStickAxis(dx / maxR);
    const ny = shapeStickAxis(-dy / maxR); // +1 up, -1 down
    engineRef.current?.setInput({
      steerX: nx,
      // Slight gentle forward acceleration when actively steering, full intuitive up/down pitch!
      steerY: Math.abs(ny) > 0.15 ? 0.18 : 0,
      steerPitch: ny,
    });
  };

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(34, Math.round(rect.width * 0.4));
    joystickRef.current = {
      active: true,
      id: e.pointerId,
      originX: cx,
      originY: cy,
      maxR,
    };
    setJoyActive(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture restrictions on older browsers
    }
    setShowGuide(false);
    updateJoyFromPoint(e.clientX, e.clientY, cx, cy, maxR);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joystickRef.current.active || joystickRef.current.id !== e.pointerId) return;
    e.stopPropagation();
    updateJoyFromPoint(
      e.clientX,
      e.clientY,
      joystickRef.current.originX,
      joystickRef.current.originY,
      joystickRef.current.maxR,
    );
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joystickRef.current.active || joystickRef.current.id !== e.pointerId) return;
    e.stopPropagation();
    joystickRef.current = { active: false, id: null, originX: 0, originY: 0, maxR: 42 };
    setJoyActive(false);
    setKnobOffset({ x: 0, y: 0 });
    engineRef.current?.setInput({ steerX: 0, steerY: 0, steerPitch: 0 });
  };

  const handleExit = () => {
    flightAudio.stopAmbience();
    audioEngine.stopMusic();
    onExitToMap?.();
  };

  // --- Loading screen ---
  if (phase === 'loading') {
    return (
      <section className="dk3d-loading">
        <DragonCompanion stufe={stufe} size={96} mood="idle" />
        <h2>{stage ? stage.landmark : kingdom.name}</h2>
        <p className="notiz">
          {laedt
            ? `Inhalte für ${stufe} werden geladen …`
            : `${dragon.name} bereitet den Flug vor …`}
        </p>
      </section>
    );
  }

  // --- End / Stage Completion Screen (preserves real stars & review) ---
  if (phase === 'ende') {
    const rekord = fortschrittLesen(stufe, kategorie);
    const falsche = verlauf.filter((v) => !v.richtig);
    const conquered = lastStageStars > 0;
    return (
      <div className="dk3d-end-wrap">
        <div className={`ws ws--end ${conquered ? 'ws--end-conquered' : ''}`}>
          <CelebrationCanvas
            active={conquered}
            stufe={stufe}
            intensity={lastStageStars === 3 ? 'grand' : 'normal'}
          />
          <div
            className={`ws__end-banner ${conquered ? 'ws__end-banner--conquered' : ''}`}
            style={{ '--dragon-glow': dragon.glowHex } as React.CSSProperties}
          >
            <DragonCompanion
              stufe={stufe}
              size={84}
              mood={conquered ? 'celebrate' : 'locked'}
            />
            <div>
              <h2>
                {conquered
                  ? stage
                    ? `${stage.landmark} gemeistert!`
                    : 'Flug abgeschlossen!'
                  : 'Versuch es noch einmal'}
              </h2>
              <p className="notiz">
                {kingdom.name} · {stufe}
                {stage ? ` · Etappe ${stage.number}/${kingdom.stages.length}` : ''}
              </p>
              {stage && (
                <div
                  className="dk-stage-panel__stars"
                  aria-label={`${lastStageStars} von 3 Sternen`}
                >
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      size={22}
                      className={n <= lastStageStars ? 'dk-star-pop' : ''}
                      style={
                        n <= lastStageStars
                          ? ({ '--star-delay': `${0.12 + (n - 1) * 0.18}s` } as React.CSSProperties)
                          : undefined
                      }
                      fill={n <= lastStageStars ? '#f5c451' : 'transparent'}
                      stroke={n <= lastStageStars ? '#f5c451' : 'var(--mute)'}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="ws__bilanz">
            <div className="punktestand">
              <span className="punktestand__zahl tabular-nums">{stand.punkte}</span>
              <span>Punkte</span>
            </div>
            <p className="notiz">
              {stand.richtig} von {fragen.length} richtig · beste Serie{' '}
              {stand.besteSerie} · Rekord {rekord.bestePunkte}
              {snap.ringsCollected > 0
                ? ` · ${snap.ringsCollected} Ringe`
                : ''}
            </p>
          </div>

          {falsche.length > 0 && (
            <section className="ws__fehler">
              <h3>Noch einmal ansehen</h3>
              <ul>
                {falsche.map((v, i) => (
                  <li key={i}>
                    <strong dir="auto">{v.frage.frage}</strong>
                    <span className="notiz" dir="auto">
                      Richtig: <em>{v.frage.loesung}</em> — {v.frage.erklaerung}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="aktionen">
            {onExitToMap && (
              <button
                type="button"
                className="knopf knopf--gross knopf--primaer"
                onClick={handleExit}
              >
                Zur Karte
              </button>
            )}
            <button
              type="button"
              className={`knopf knopf--gross ${onExitToMap ? '' : 'knopf--primaer'}`}
              onClick={() => startRound(1)}
            >
              Nochmal fliegen
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- Active 3D Flight Gameplay View ---
  const bearingClamped = Math.max(-90, Math.min(90, snap.targetBearingDeg));
  const compassPct = 50 + (bearingClamped / 90) * 44;
  const builtWords = currentFrage
    ? builtIndices.map((idx) => currentFrage.optionen[idx] ?? '').filter(Boolean)
    : [];

  return (
    <section
      className={`dk3d-flight dk3d-flight--${stufe.toLowerCase()}`}
      style={{ '--realm-accent': palette3d.accentHex } as React.CSSProperties}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
      aria-label={`${kingdom.name} — 3D Drachenflug`}
    >
      {/* Full-viewport Real-Time Three.js World */}
      <div ref={mountRef} className="dk3d-flight__canvas" />

      {/* Speed-responsive radial speed lines / directional motion blur (zero blur at cruise) */}
      <div
        className="dk3d-speedlines"
        style={{ opacity: questionOpen ? 0 : Math.min(0.85, snap.blurIntensity) }}
        aria-hidden="true"
      />

      {/* Subtle damage vignette flash */}
      <div
        className="dk3d-hurtflash"
        style={{ opacity: Math.min(0.75, snap.hurtFlash * 0.65) }}
        aria-hidden="true"
      />

      {/* Top Minimal HUD */}
      <header className="dk3d-hud-top">
        <div className="dk3d-hud-group">
          <button
            type="button"
            className="dk3d-hud-btn"
            onClick={handleExit}
            aria-label="Zurück zur Karte"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span className="dk3d-hide-xs">{onExitToMap ? 'Karte' : 'Zurück'}</span>
          </button>

          <div className="dk3d-hud-pilot">
            <img src={dragon.portrait} alt={dragon.name} />
            <div className="dk3d-hud-pilot__meta">
              <strong>{stage ? stage.landmark : kingdom.name}</strong>
              <span className="tabular-nums">
                {nr + 1}/{fragen.length} · {stufe}
              </span>
            </div>
          </div>
        </div>

        {/* Center Compass Bearing to Active Learning Sanctuary */}
        {!questionOpen && !webglError && (
          <div className="dk3d-compass" aria-label={`Ziel in ${snap.distToTarget} Metern`}>
            <div className="dk3d-compass__track">
              <span className="dk3d-compass__center" aria-hidden="true" />
              <span
                className="dk3d-compass__marker"
                style={{ left: `${compassPct}%` }}
                aria-hidden="true"
              >
                <Compass size={14} />
              </span>
            </div>
            <span className="dk3d-compass__dist tabular-nums">
              {snap.distToTarget} m
            </span>
          </div>
        )}

        <div className="dk3d-hud-group dk3d-hud-group--right">
          <span className="dk3d-lives" aria-label={`${stand.leben} Leben`}>
            {Array.from({ length: LEBEN }, (_, i) => (
              <span
                key={i}
                className={i < stand.leben ? 'dk3d-life--full' : 'dk3d-life--empty'}
              >
                {i < stand.leben ? '♥' : '♡'}
              </span>
            ))}
          </span>

          <div className="dk3d-score tabular-nums">
            <strong>{stand.punkte}</strong>
            {stand.serie > 1 && (
              <span className="dk3d-streak">×{Math.min(5, stand.serie)}</span>
            )}
          </div>

          <div className="dk3d-dash" title="Flugschub (Shift)">
            <Zap size={12} aria-hidden="true" />
            <div className="dk3d-dash__bar">
              <div
                className="dk3d-dash__fill"
                style={{
                  width: `${Math.round(snap.dashCharge * 100)}%`,
                  background: dragon.glowHex,
                }}
              />
            </div>
          </div>

          <button
            type="button"
            className="dk3d-hud-btn dk3d-hud-btn--icon"
            onClick={togglePause}
            aria-label={paused ? 'Fortsetzen' : 'Pause'}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
        </div>
      </header>

      {/* First-entry dismissible flight guide */}
      {showGuide && !questionOpen && !paused && !webglError && (
        <div
          className="dk3d-guide"
          role="status"
          onClick={() => setShowGuide(false)}
        >
          <span>
            <strong>WASD / Pfeile</strong> Fliegen · <strong>Leertaste</strong>{' '}
            Steigen · <strong>C</strong> Sinken · <strong>Shift</strong> Schub ·{' '}
            <strong>F</strong> Zum Schrein · <strong>Maus ziehen</strong> Kamera
          </span>
        </div>
      )}

      {/* WebGL context-lost warning */}
      {contextLost && (
        <div className="dk3d-context-warn" role="alert">
          <span>3D-Kontext unterbrochen.</span>
          <button
            type="button"
            className="dk3d-hud-btn"
            onClick={() => setRunSeed((n) => n + 1)}
          >
            Neu laden
          </button>
        </div>
      )}

      {/* Bottom Flight Telemetry & Quick Arrival Dock */}
      {!questionOpen && !paused && !webglError && (
        <footer className="dk3d-hud-bottom">
          <div className="dk3d-telemetry tabular-nums">
            <span>{STATE_LABEL_DE[snap.state]}</span>
            <span aria-hidden="true">·</span>
            <span>
              <Wind size={13} aria-hidden="true" /> {snap.speed}
            </span>
            <span aria-hidden="true">·</span>
            <span>{snap.altitude} m</span>
            {snap.totalRings > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  <Sparkles size={13} aria-hidden="true" /> {snap.ringsCollected}/
                  {snap.totalRings}
                </span>
              </>
            )}
          </div>

          <div className="dk3d-hud-actions">
            <button
              type="button"
              className="dk3d-action-btn dk3d-action-btn--boost"
              onClick={() => {
                setShowGuide(false);
                engineRef.current?.triggerBoost();
              }}
            >
              <Zap size={16} aria-hidden="true" />
              <span>Schub (Shift)</span>
            </button>
            <button
              type="button"
              className="dk3d-action-btn"
              onClick={() => {
                setShowGuide(false);
                engineRef.current?.flyToActiveShrine();
              }}
            >
              <Navigation size={16} aria-hidden="true" />
              <span>Autopilot (F)</span>
            </button>
            <button
              type="button"
              className="dk3d-action-btn dk3d-action-btn--primary"
              onClick={() => {
                setShowGuide(false);
                engineRef.current?.enterShrineNow();
              }}
            >
              <span>{snap.nearShrine ? 'Frage öffnen (E)' : 'Sofort zur Frage (E)'}</span>
            </button>
          </div>
        </footer>
      )}

      {/* Live Real-Map Minimap (displays user's illustrated kingdom map + live dragon & shrine pins) */}
      {!questionOpen && !paused && !webglError && snap.shrinesMini && snap.shrinesMini.length > 0 && (
        <button
          type="button"
          className="dk3d-minimap"
          onClick={() => {
            setShowGuide(false);
            engineRef.current?.flyToActiveShrine();
          }}
          title="Klicken für Autopilot zum aktiven Schrein"
          aria-label="Live-Weltkarte — klicken für Autopilot"
        >
          <img
            src={kingdom.mapImage}
            alt=""
            className="dk3d-minimap__img"
            referrerPolicy="no-referrer"
          />
          <span className="dk3d-minimap__shade" aria-hidden="true" />
          {snap.shrinesMini.map((sh) => {
            const left = Math.max(8, Math.min(92, 50 + (sh.x / 185) * 44));
            const top = Math.max(8, Math.min(92, 50 + (sh.z / 185) * 44));
            return (
              <span
                key={sh.id}
                className={`dk3d-minimap__pin ${
                  sh.completed
                    ? 'dk3d-minimap__pin--done'
                    : sh.active
                      ? 'dk3d-minimap__pin--active'
                      : ''
                }`}
                style={{ left: `${left}%`, top: `${top}%` }}
                aria-hidden="true"
              />
            );
          })}
          {typeof snap.playerX === 'number' && typeof snap.playerZ === 'number' && (
            <span
              className="dk3d-minimap__player"
              style={{
                left: `${Math.max(8, Math.min(92, 50 + (snap.playerX / 185) * 44))}%`,
                top: `${Math.max(8, Math.min(92, 50 + (snap.playerZ / 185) * 44))}%`,
                transform: `translate(-50%, -50%) rotate(${-((snap.playerYaw ?? 0) * 180) / Math.PI}deg)`,
              }}
              aria-hidden="true"
            />
          )}
          <span className="dk3d-minimap__label">{kingdom.name}</span>
        </button>
      )}

      {/* Mobile / Tablet Touch Virtual Flight Stick & Thumb Action Cluster */}
      {!questionOpen && !paused && !webglError && (
        <div className="dk3d-touch" aria-label="Touch-Steuerung">
          <div
            className={`dk3d-joy ${joyActive ? 'dk3d-joy--active' : ''}`}
            onPointerDown={handleJoyStart}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyEnd}
            onPointerCancel={handleJoyEnd}
            role="application"
            aria-label="Flugsteuerung — Hoch, Runter, Links, Rechts"
          >
            <span className="dk3d-joy__cross" aria-hidden="true" />
            <div
              className="dk3d-joy__knob"
              style={{
                transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
              }}
            />
          </div>

          <div className="dk3d-touch-cluster">
            <div className="dk3d-touch-row">
              <button
                type="button"
                className="dk3d-touch-btn"
                aria-label="Autopilot zum Schrein"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setShowGuide(false);
                  engineRef.current?.flyToActiveShrine();
                }}
              >
                <Navigation size={19} />
              </button>
              <button
                type="button"
                className="dk3d-touch-btn"
                aria-label="Steigen"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setShowGuide(false);
                  engineRef.current?.setInput({ climb: true, flap: true });
                }}
                onPointerUp={() => engineRef.current?.setInput({ climb: false })}
                onPointerLeave={() => engineRef.current?.setInput({ climb: false })}
                onPointerCancel={() => engineRef.current?.setInput({ climb: false })}
              >
                <ChevronUp size={22} />
              </button>
            </div>

            <div className="dk3d-touch-row">
              <button
                type="button"
                className="dk3d-touch-btn dk3d-touch-btn--shrine"
                aria-label={snap.nearShrine ? 'Frage öffnen' : 'Sofort zur Frage'}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setShowGuide(false);
                  engineRef.current?.enterShrineNow();
                }}
              >
                <Sparkles size={19} />
                <span>Frage</span>
              </button>
              <button
                type="button"
                className="dk3d-touch-btn dk3d-touch-btn--boost"
                aria-label="Flugschub"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setShowGuide(false);
                  engineRef.current?.triggerBoost();
                }}
              >
                <Zap size={22} />
              </button>
              <button
                type="button"
                className="dk3d-touch-btn"
                aria-label="Sinken"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setShowGuide(false);
                  engineRef.current?.setInput({ descend: true });
                }}
                onPointerUp={() => engineRef.current?.setInput({ descend: false })}
                onPointerLeave={() => engineRef.current?.setInput({ descend: false })}
                onPointerCancel={() => engineRef.current?.setInput({ descend: false })}
              >
                <ChevronDown size={22} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Creative Biome-Themed Learning Sanctuary Question Overlay */}
      {questionOpen && currentFrage && (
        <div className="dk3d-shrine-wrap" role="dialog" aria-modal="true">
          <div className={`dk3d-shrine dk3d-shrine--${stufe.toLowerCase()}`}>
            <div className="dk3d-shrine__head">
              <span className="dk3d-shrine__badge">{SHRINE_BADGE_DE[stufe]}</span>
              <span className="dk3d-shrine__type">{ART_LABEL_DE[currentFrage.art]}</span>
              <span className="dk3d-shrine__hint" dir="auto">
                {currentFrage.hinweis}
              </span>
              <span className="dk3d-shrine__step tabular-nums">
                {nr + 1} / {fragen.length}
              </span>
            </div>

            {webglError && (
              <p className="dk3d-shrine__fallback-note">
                3D-Ansicht nicht verfügbar ({webglError}) — Lernmodus aktiv.
              </p>
            )}

            <h2 className="dk3d-shrine__question" dir="auto">
              {currentFrage.frage}
            </h2>
            {currentFrage.vorlage && (
              <p className="dk3d-shrine__template" dir="auto">
                {currentFrage.vorlage}
              </p>
            )}

            {/* Sentence Assembly Mode (`art === 'bauen'`) */}
            {currentFrage.art === 'bauen' ? (
              <div className="dk3d-builder">
                <div className="dk3d-builder__slots" dir="auto">
                  {builtWords.length > 0 ? (
                    builtWords.map((word, idx) => (
                      <button
                        key={`built-${idx}`}
                        type="button"
                        className="dk3d-chip dk3d-chip--placed"
                        disabled={answered !== null}
                        onClick={() =>
                          setBuiltIndices((prev) =>
                            prev.filter((_, pos) => pos !== idx),
                          )
                        }
                      >
                        {word}
                      </button>
                    ))
                  ) : (
                    <span className="dk3d-builder__placeholder">
                      Tippe die Wörter in der richtigen Reihenfolge an …
                    </span>
                  )}
                </div>

                <div className="dk3d-builder__bank" dir="auto">
                  {currentFrage.optionen.map((word, optIdx) => {
                    const used = builtIndices.includes(optIdx);
                    return (
                      <button
                        key={`opt-${optIdx}`}
                        type="button"
                        className={`dk3d-chip ${used ? 'dk3d-chip--used' : ''}`}
                        disabled={used || answered !== null}
                        onClick={() =>
                          setBuiltIndices((prev) => [...prev, optIdx])
                        }
                      >
                        {word}
                      </button>
                    );
                  })}
                </div>

                {!answered && (
                  <div className="dk3d-builder__actions">
                    <button
                      type="button"
                      className="dk3d-hud-btn"
                      disabled={builtIndices.length === 0}
                      onClick={() =>
                        setBuiltIndices((prev) => prev.slice(0, -1))
                      }
                    >
                      <Undo2 size={14} aria-hidden="true" />
                      <span>Zurück</span>
                    </button>
                    <button
                      type="button"
                      className="dk3d-hud-btn"
                      disabled={builtIndices.length === 0}
                      onClick={() => setBuiltIndices([])}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>Leeren</span>
                    </button>
                    <button
                      type="button"
                      className="dk3d-submit-btn"
                      disabled={builtIndices.length < currentFrage.optionen.length}
                      onClick={() => submitAnswer(builtWords.join(' '))}
                    >
                      Prüfen
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* Multiple Choice / Article / Grammar / Vocabulary Options */
              <div
                className={`dk3d-options ${
                  currentFrage.art === 'artikel' ? 'dk3d-options--artikel' : ''
                }`}
              >
                {currentFrage.optionen.map((opt, i) => {
                  const isSelected = answered?.given === opt;
                  const isCorrectOpt = istRichtig(currentFrage, opt);
                  const stateCls = answered
                    ? isCorrectOpt
                      ? 'dk3d-opt--correct'
                      : isSelected
                        ? 'dk3d-opt--wrong'
                        : 'dk3d-opt--dim'
                    : '';
                  return (
                    <button
                      key={`${nr}-${i}`}
                      type="button"
                      className={`dk3d-opt ${getArticleClass(opt)} ${stateCls}`}
                      disabled={answered !== null}
                      onClick={() => submitAnswer(opt)}
                      dir="auto"
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Elaborated Feedback & Continue to Next Sanctuary */}
            {answered && (
              <div
                className={`dk3d-feedback ${
                  answered.richtig ? 'dk3d-feedback--ok' : 'dk3d-feedback--bad'
                }`}
                role="status"
              >
                <strong>
                  {answered.richtig ? 'Richtig!' : 'Nicht ganz richtig.'}
                </strong>
                {!answered.richtig && (
                  <p dir="auto">
                    Richtige Lösung: <em>{currentFrage.loesung}</em>
                  </p>
                )}
                <p dir="auto">{currentFrage.erklaerung}</p>
                <button
                  type="button"
                  className="dk3d-submit-btn dk3d-submit-btn--wide"
                  onClick={advanceAfterQuestion}
                  autoFocus
                >
                  {stand.leben <= 0 || nr + 1 >= fragen.length
                    ? 'Zum Ergebnis'
                    : 'Weiterfliegen →'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pause Overlay (`Esc`) */}
      {paused && (
        <div className="dk3d-pause" role="dialog" aria-modal="true">
          <div className="dk3d-pause__card">
            <h2>Pause</h2>
            <p className="notiz">
              {stage ? stage.landmark : kingdom.name} · {nr + 1}/{fragen.length}
            </p>
            <div className="dk3d-pause__actions">
              <button
                type="button"
                className="dk3d-submit-btn dk3d-submit-btn--wide"
                onClick={togglePause}
              >
                <Play size={16} aria-hidden="true" />
                <span>Weiterfliegen</span>
              </button>
              <button
                type="button"
                className="dk3d-hud-btn dk3d-pause__btn"
                onClick={() => {
                  setPaused(false);
                  startRound(1);
                }}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Neu starten</span>
              </button>
              {onExitToMap && (
                <button
                  type="button"
                  className="dk3d-hud-btn dk3d-pause__btn"
                  onClick={handleExit}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Zur Karte</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
