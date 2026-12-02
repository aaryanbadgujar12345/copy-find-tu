"use client";

import { CalendarPlus, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useState, type ChangeEvent } from "react";
import { EmptyState, Section, buttonStyles } from "@/components/ui/basics";
import type { Lecture } from "@/data/types";
import {
  formatDay,
  formatTime,
  useCampusTime,
  type CampusTime,
} from "@/lib/campus-time";
import { copy } from "@/lib/copy";
import {
  clearTimetable,
  exampleLectures,
  nextLecture,
  saveTimetable,
  upcomingLectures,
  useTimetable,
} from "@/lib/data/timetable";
import { parseIcs } from "@/lib/timetable/ics";
import { locateLecture } from "@/lib/timetable/locate";
import { LectureCard } from "./LectureCard";

const MAX_FILE_BYTES = 5_000_000;
const LIST_LIMIT = 30;

export function TimetableView() {
  const timetable = useTimetable();
  const now = useCampusTime();
  const params = useSearchParams();

  if (timetable === null || !now) return null;

  const upcoming = timetable ? upcomingLectures(timetable.lectures, now) : [];
  const next = timetable ? nextLecture(timetable.lectures, now) : null;
  const chosenId = params.get("lecture");
  const chosen =
    (chosenId && timetable
      ? timetable.lectures.find((lecture) => lecture.id === chosenId)
      : null) ?? next;

  return (
    <>
      <p className="-mt-1 px-5 text-[14px] text-ink-2">
        {copy.timetable.intro}
      </p>

      {chosen ? (
        <Section>
          <LectureCard
            key={chosen.id}
            lecture={chosen}
            now={now}
            label={
              chosen.id === next?.id
                ? copy.timetable.next
                : copy.timetable.selected
            }
          />
        </Section>
      ) : timetable ? (
        <EmptyState
          icon={<CalendarPlus size={22} />}
          title={copy.timetable.noneLeft}
          body={copy.timetable.noneLeftHint}
        />
      ) : null}

      {upcoming.length > 1 ? (
        <Section title={copy.timetable.comingUp}>
          <LectureList
            lectures={upcoming.slice(0, LIST_LIMIT)}
            now={now}
            chosenId={chosen?.id ?? null}
          />
        </Section>
      ) : null}

      <ImportSection
        now={now}
        replacing={!!timetable}
        source={
          timetable
            ? copy.timetable.importedFrom(
                timetable.source,
                timetable.lectures.length,
              )
            : null
        }
        isExample={
          !!timetable && timetable.source === copy.timetable.exampleSource
        }
      />
    </>
  );
}

function LectureList({
  lectures,
  now,
  chosenId,
}: {
  lectures: Lecture[];
  now: CampusTime;
  chosenId: string | null;
}) {
  const days = new Map<string, Lecture[]>();
  for (const lecture of lectures) {
    days.set(lecture.date, [...(days.get(lecture.date) ?? []), lecture]);
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {[...days].map(([date, items]) => (
        <div key={date}>
          <h3 className="mb-1 text-[14px] font-semibold">
            {formatDay(date, now.date)}
          </h3>
          <ul role="list">
            {items.map((lecture) => {
              const where = locateLecture(lecture.location);
              const current = lecture.id === chosenId;
              return (
                <li key={lecture.id}>
                  <Link
                    href={`/timetable?lecture=${lecture.id}`}
                    replace
                    aria-current={current ? "true" : undefined}
                    className={`-mx-2 flex gap-3 rounded-2xl px-2 py-2.5 transition ${
                      current ? "bg-brand-soft" : "hover:bg-mist"
                    }`}
                  >
                    <span className="w-12 shrink-0 pt-0.5 text-[13px] font-medium text-ink-2 tabular-nums">
                      {formatTime(lecture.start)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">
                        {lecture.title}
                      </span>
                      <span className="block truncate text-[13px] text-ink-2">
                        {where.label ??
                          (lecture.location || copy.timetable.noLocation)}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function ImportSection({
  now,
  replacing,
  source,
  isExample,
}: {
  now: CampusTime;
  replacing: boolean;
  source: string | null;
  isExample: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const fileId = useId();
  const pasteId = useId();
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  function store(name: string, lectures: Lecture[]) {
    if (lectures.length === 0) {
      setMessage({ tone: "error", text: copy.timetable.empty });
      return;
    }
    saveTimetable(name, lectures);
    setPasted("");
    setMessage({ tone: "ok", text: copy.timetable.imported(lectures.length) });
    const next = nextLecture(lectures, now);
    router.replace(next ? `${pathname}?lecture=${next.id}` : pathname, {
      scroll: false,
    });
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setMessage({ tone: "error", text: copy.timetable.tooBig });
      return;
    }
    setBusy(true);
    try {
      store(file.name, parseIcs(await file.text()));
    } catch {
      setMessage({ tone: "error", text: copy.timetable.unreadable });
    } finally {
      setBusy(false);
    }
  }

  function onPaste() {
    try {
      store(copy.timetable.pasted, parseIcs(pasted));
    } catch {
      setMessage({ tone: "error", text: copy.timetable.unreadable });
    }
  }

  function onRemove() {
    clearTimetable();
    setMessage({ tone: "ok", text: copy.timetable.removed });
    router.replace(pathname, { scroll: false });
  }

  return (
    <Section
      title={replacing ? copy.timetable.replaceTitle : copy.timetable.addTitle}
      className="border-t border-line"
    >
      {source ? <p className="mb-2 text-[14px] font-medium">{source}</p> : null}
      {isExample ? (
        <p className="mb-2 text-[13px] text-ink-2">
          {copy.timetable.exampleNote}
        </p>
      ) : null}
      <p className="text-[14px] leading-5 text-ink-2">{copy.timetable.howTo}</p>

      <div className="mt-4 grid gap-3">
        <label
          htmlFor={fileId}
          className={`${buttonStyles.primary} cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-navy`}
        >
          <Upload aria-hidden size={18} />
          {busy ? copy.timetable.importing : copy.timetable.pickFile}
          <input
            id={fileId}
            type="file"
            accept=".ics,text/calendar"
            onChange={(event) => void onFile(event)}
            disabled={busy}
            className="sr-only"
          />
        </label>

        <details className="rounded-2xl bg-mist px-4 py-3">
          <summary className="cursor-pointer text-[14px] font-medium">
            {copy.timetable.pasteLabel}
          </summary>
          <label htmlFor={pasteId} className="sr-only">
            {copy.timetable.pasteLabel}
          </label>
          <textarea
            id={pasteId}
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
            placeholder={copy.timetable.pastePlaceholder}
            rows={5}
            className="mt-3 w-full rounded-xl bg-paper p-3 font-mono text-[12px] focus:ring-2 focus:ring-brand focus:outline-none"
          />
          <button
            type="button"
            onClick={onPaste}
            disabled={!pasted.trim()}
            className={`${buttonStyles.secondary} mt-2 bg-paper`}
          >
            {copy.timetable.import}
          </button>
        </details>

        <button
          type="button"
          onClick={() =>
            store(copy.timetable.exampleSource, exampleLectures(now.date))
          }
          className={`${buttonStyles.quiet} justify-self-start`}
        >
          {copy.timetable.example}
        </button>

        {replacing ? (
          <button
            type="button"
            onClick={onRemove}
            className={`${buttonStyles.quiet} justify-self-start text-ink-2`}
          >
            <Trash2 aria-hidden size={16} />
            {copy.timetable.remove}
          </button>
        ) : null}
      </div>

      <p
        role="status"
        className={`mt-3 text-[14px] empty:hidden ${
          message?.tone === "error" ? "text-warning-ink" : "text-ink-2"
        }`}
      >
        {message?.text}
      </p>
    </Section>
  );
}
