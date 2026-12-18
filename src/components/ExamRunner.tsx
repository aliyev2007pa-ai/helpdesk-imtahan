"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { mmss } from "@/lib/score";
import { az } from "@/lib/i18n/az";

export type AnsweredState = {
  status: string;
  isCorrect: boolean | null;
  score: number | null;
  userAnswer: unknown;
  correctAnswer: unknown;
  explanation: string;
  evidenceSeconds: number | null;
};

export type RunnerQuestion = {
  id: string;
  type: "mcq" | "image_mcq" | "true_false" | "open";
  source: "lesson" | "ai_extra";
  difficulty: 1 | 2 | 3;
  prompt: string;
  options: string[] | null;
  imageUrl: string | null;
  topicName: string | null;
  answered: AnsweredState | null;
};

/** "Geri al" bildiriminin omru (Bolum 6.6). */
const UNDO_MS = 5000;
/** Neçe sualin sekli evvelceden yuklenir (Bolum 6.8). */
const PRELOAD_AHEAD = 3;

export function ExamRunner({
  examId,
  questions,
}: {
  examId: string;
  questions: RunnerQuestion[];
}) {
  const router = useRouter();

  const [state, setState] = useState<Record<string, AnsweredState>>(() => {
    const initial: Record<string, AnsweredState> = {};
    for (const q of questions) if (q.answered) initial[q.id] = q.answered;
    return initial;
  });

  // Ilk cavablanmamis sualdan baslayiriq: yarida cixib qayidanda
  // istifadeci qaldigi yerden davam edir.
  const [index, setIndex] = useState(() => {
    const first = questions.findIndex((q) => !q.answered);
    return first === -1 ? questions.length - 1 : first;
  });

  /** Secim derhal "secildi" gorunur, netice serverden gelende boyanir. */
  const [picked, setPicked] = useState<unknown>(null);
  /** Acig uclu sualin metn qutusu. */
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [undoFor, setUndoFor] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  /** Sekil gelmedi (imzali unvanin vaxti kecib ve s.). */
  const [imageBroken, setImageBroken] = useState(false);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Suala kecid: secim ve xeta mesaji sifirlanir. */
  function goTo(next: number) {
    setIndex(next);
    setPicked(null);
    setDraft("");
    setNote(null);
    setImageBroken(false);
  }

  const question = questions[index];
  const answered = state[question.id] ?? null;
  const answeredCount = Object.keys(state).length;
  const allAnswered = answeredCount >= questions.length;

  // Sonraki suallarin sekilleri evvelceden yuklenir ki, kecid gozlemesin.
  useEffect(() => {
    for (let k = index + 1; k <= index + PRELOAD_AHEAD && k < questions.length; k++) {
      const url = questions[k].imageUrl;
      if (!url) continue;
      const img = new Image();
      img.src = url;
    }
  }, [index, questions]);

  useEffect(() => () => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  async function send(answer: unknown) {
    if (answered || sending) return;
    setPicked(answer);
    setSending(true);
    setNote(null);
    try {
      const res = await fetch(`/api/exams/${examId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: question.id, answer }),
      });
      const data = (await res.json().catch(() => null)) as
        | {
            isCorrect?: boolean;
            score?: number;
            correctAnswer?: unknown;
            explanation?: string;
            evidenceSeconds?: number | null;
            pending?: boolean;
            error?: string;
          }
        | null;
      if (!res.ok || !data) throw new Error(data?.error ?? az.common.error);

      // Acig uclu cavab derhal puan almir: imtahan sonunda toplu
      // qiymetlendirilir (Bolum 6.4). Server `pending: true` qaytarir.
      if (data.pending) {
        setState((prev) => ({
          ...prev,
          [question.id]: {
            status: "pending",
            isCorrect: null,
            score: null,
            userAnswer: answer,
            correctAnswer: null,
            explanation: "",
            evidenceSeconds: null,
          },
        }));
        return;
      }

      setState((prev) => ({
        ...prev,
        [question.id]: {
          status: "graded",
          isCorrect: data.isCorrect ?? null,
          score: data.score ?? null,
          userAnswer: answer,
          correctAnswer: data.correctAnswer,
          explanation: data.explanation ?? "",
          evidenceSeconds: data.evidenceSeconds ?? null,
        },
      }));
    } catch (err) {
      setPicked(null);
      setNote(err instanceof Error ? err.message : az.common.error);
    } finally {
      setSending(false);
    }
  }

  async function flag() {
    const qid = question.id;
    try {
      const res = await fetch(`/api/exams/${examId}/flag`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: qid }),
      });
      if (!res.ok) throw new Error(az.common.error);

      setState((prev) => ({
        ...prev,
        [qid]: {
          status: "skipped_flagged",
          isCorrect: null,
          score: null,
          userAnswer: null,
          correctAnswer: null,
          explanation: "",
          evidenceSeconds: null,
        },
      }));
      setUndoFor(qid);
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndoFor(null), UNDO_MS);
    } catch {
      setNote(az.common.error);
    }
  }

  async function undoFlag(qid: string) {
    setUndoFor(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    try {
      await fetch(`/api/exams/${examId}/flag`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: qid, undo: true }),
      });
      setState((prev) => {
        const next = { ...prev };
        delete next[qid];
        return next;
      });
    } catch {
      setNote(az.common.error);
    }
  }

  async function finish() {
    setFinishing(true);
    try {
      const res = await fetch(`/api/exams/${examId}/finish`, { method: "POST" });
      if (!res.ok) throw new Error(az.common.error);
      // Imtahan butun sehifelerdeki reqemleri deyisdirir (bilik faizi,
      // sehv sayi, ders cubuqlari). `refresh()` brauzer kesini tam
      // sifirlayir, yoxsa `staleTimes` muddetince kohne reqemler
      // gorunerdi.
      router.refresh();
      router.push(`/imtahan/${examId}/netice`);
    } catch {
      setNote(az.common.error);
      setFinishing(false);
    }
  }

  const correctIndex =
    answered && typeof answered.correctAnswer === "number" ? answered.correctAnswer : null;
  const userIndex = typeof answered?.userAnswer === "number" ? answered.userAnswer : null;

  const flaggedNow = answered?.status === "skipped_flagged";

  const progress = useMemo(
    () => Math.round((answeredCount / questions.length) * 100),
    [answeredCount, questions.length],
  );

  return (
    <div className="space-y-3">
      {/* Irelileme */}
      <div className="space-y-1">
        <div className="flex justify-between text-xs text-ink-soft">
          <span>
            {index + 1} / {questions.length} {az.exam.progress}
          </span>
          <span>{progress}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-cream">
          <div className="h-full bg-teal transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="rounded-card border border-line bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {question.topicName ? (
            <span className="rounded-full bg-cream px-2 py-0.5 text-ink-soft">
              {question.topicName}
            </span>
          ) : null}
          {question.source === "ai_extra" ? (
            <span className="rounded-full bg-mustard px-2 py-0.5 font-semibold text-ink">
              {az.lessons.fromAi}
            </span>
          ) : null}
          <span className="rounded-full bg-cream px-2 py-0.5 text-ink-soft">
            {az.lessons.difficulty[question.difficulty]}
          </span>
        </div>

        {/*
          `key` MUTLEQDIR. Olmasa React eyni <img> elementini tekrar
          isledir, yalniz `src`-i deyisir — ve brauzer YENI sekil
          yuklenene (ve ya yuklenmese HEC VAXT) kohnesini ekranda
          saxlayir. 18.12.2026-da sahib bunu gordu: ardicil sekilli
          suallarda (19-22) sual deyisirdi, sekil qalirdi.
          `key` ile her sual oz elementini alir, kohne sekil qalmir.
        */}
        {question.imageUrl ? (
          <figure key={question.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={question.imageUrl}
              alt=""
              decoding="async"
              onError={() => setImageBroken(true)}
              className="aspect-video w-full rounded-card border border-line bg-cream object-cover"
            />
            {/* Imzali unvanin vaxti kecibse sekil gelmir — ne oldugunu
                yazmasaq istifadeci bos cercive gorur ve ne edeceyini
                bilmir. */}
            {imageBroken ? (
              <figcaption className="mt-1 text-center text-xs text-clay">
                {az.exam.imageFailed}
              </figcaption>
            ) : null}
          </figure>
        ) : null}

        <p className="text-base font-medium leading-relaxed text-ink">{question.prompt}</p>

        {/* Siklar */}
        {question.options ? (
          <ul className="space-y-2">
            {question.options.map((option, i) => {
              const isCorrect = correctIndex === i;
              const isChosen = userIndex === i || (!answered && picked === i);
              const tone = !answered
                ? isChosen
                  ? "border-teal bg-cream"
                  : "border-line"
                : isCorrect
                  ? "border-olive bg-olive/10"
                  : isChosen
                    ? "border-rust bg-rust/10"
                    : "border-line opacity-70";
              return (
                <li key={i}>
                  <button
                    type="button"
                    disabled={Boolean(answered) || sending}
                    onClick={() => void send(i)}
                    className={`w-full rounded-card border px-3 py-3 text-left text-sm text-ink ${tone}`}
                  >
                    <span className="font-medium">{String.fromCharCode(65 + i)})</span>{" "}
                    {option}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}

        {/* Dogru / sehv */}
        {question.type === "true_false" ? (
          <div className="grid grid-cols-2 gap-2">
            {[true, false].map((value) => {
              const isCorrect = answered?.correctAnswer === value;
              const isChosen =
                answered?.userAnswer === value || (!answered && picked === value);
              const tone = !answered
                ? isChosen
                  ? "border-teal bg-cream"
                  : "border-line"
                : isCorrect
                  ? "border-olive bg-olive/10"
                  : isChosen
                    ? "border-rust bg-rust/10"
                    : "border-line opacity-70";
              return (
                <button
                  key={String(value)}
                  type="button"
                  disabled={Boolean(answered) || sending}
                  onClick={() => void send(value)}
                  className={`h-12 rounded-card border text-sm font-medium text-ink ${tone}`}
                >
                  {value ? az.exam.trueLabel : az.exam.falseLabel}
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Acig uclu sual: geniş metn alani (Bolum 6.4) */}
        {question.type === "open" ? (
          answered ? (
            <div className="rounded-card border border-line bg-cream p-3">
              <p className="text-xs text-ink-soft">{az.result.yourAnswer}</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-ink">
                {String(answered.userAnswer ?? "")}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={sending}
                rows={6}
                maxLength={4000}
                placeholder={az.exam.openAnswerPlaceholder}
                className="w-full rounded-card border border-line bg-surface p-3 text-sm leading-relaxed text-ink"
              />
              <button
                type="button"
                disabled={sending || draft.trim().length === 0}
                onClick={() => void send(draft.trim())}
                className="h-11 w-full rounded-card bg-teal font-medium text-surface disabled:opacity-60"
              >
                {sending ? az.common.loading : az.exam.saveAnswer}
              </button>
            </div>
          )
        ) : null}

        {/* Acig uclu cavab yazildi: puan imtahan sonunda gelir */}
        {answered?.status === "pending" ? (
          <p className="rounded-card bg-cream p-3 text-sm text-ink-soft">
            {az.exam.answerSaved}
          </p>
        ) : null}

        {/* Geri bildirim */}
        {answered?.status === "graded" && !flaggedNow ? (
          <div className="space-y-1 rounded-card bg-cream p-3">
            <p
              className={`text-sm font-semibold ${
                answered.isCorrect ? "text-olive" : "text-rust"
              }`}
            >
              {answered.isCorrect ? az.exam.correct : az.exam.wrong}
            </p>
            {answered.explanation ? (
              <p className="text-sm leading-relaxed text-ink">{answered.explanation}</p>
            ) : null}
            {answered.evidenceSeconds !== null ? (
              <p className="text-xs text-ink-soft">
                {az.exam.source} {mmss(answered.evidenceSeconds)}
              </p>
            ) : null}
          </div>
        ) : null}

        {flaggedNow ? (
          <div className="flex items-center justify-between rounded-card bg-cream p-3">
            <span className="text-sm text-ink-soft">{az.exam.flagged}</span>
            {undoFor === question.id ? (
              <button
                type="button"
                onClick={() => void undoFlag(question.id)}
                className="text-sm font-medium text-teal underline"
              >
                {az.exam.undo}
              </button>
            ) : null}
          </div>
        ) : null}

        {note ? (
          <p role="status" className="text-sm text-rust">
            {note}
          </p>
        ) : null}

        {!answered ? (
          <button
            type="button"
            onClick={() => void flag()}
            className="text-xs text-ink-soft underline"
          >
            {az.exam.flagQuestion}
          </button>
        ) : null}
      </div>

      {/* Kecid */}
      <div className="flex gap-2">
        {index > 0 ? (
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            className="h-11 flex-1 rounded-card border border-line font-medium text-ink"
          >
            ←
          </button>
        ) : null}

        {index < questions.length - 1 ? (
          /*
            Evveller burada `disabled={!answered}` vardi ve bu TELE idi:
            cavab gonderilmesi ucurdusa (telefonda sebeke kesilmesi,
            serverin xetasi) `answered` HEC VAXT dolmurdu, duyme ise
            hemise solgun qalirdi. Istifadeci imtahanin ortasinda
            ilisib qalirdi — 18.12.2026-da mehz bu basa geldi.
            Kecid serbest olmalidir; cavab telebi IMTAHANI BITIR
            duymesinde qalir, orada hec ne itmir.
          */
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            className="h-11 flex-[3] rounded-card bg-teal font-medium text-surface"
          >
            {az.exam.next}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void finish()}
            disabled={!allAnswered || finishing}
            className="h-11 flex-[3] rounded-card bg-teal font-medium text-surface disabled:opacity-50"
          >
            {finishing ? az.common.loading : az.exam.finish}
          </button>
        )}
      </div>

      {/* Kecid serbest oldugu ucun sonda "niye bitire bilmirem?" sualini
          qabaqlayiriq: nece sual qaldigini ve ilkine kecidi veririk. */}
      {!allAnswered && index === questions.length - 1 ? (
        <button
          type="button"
          onClick={() => goTo(questions.findIndex((q) => !state[q.id]))}
          className="text-center text-xs text-clay underline"
        >
          {az.exam.unanswered(questions.length - answeredCount)}
        </button>
      ) : null}
    </div>
  );
}
