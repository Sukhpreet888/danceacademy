import { asPlatform } from "../db";
import { demoTime, demoWhen } from "@/lib/tutoring";
import { classRoomName, demoRoomName, getRecording, listRecordings, recordingLink, videoEnabled } from "./daily";

/** MEMBER: anyone checking a single recording (teacher or student of it). */
export type Viewer = { userId: string; as: "TEACHER" | "STUDENT" | "ADMIN" | "MEMBER" };
type RoomInfo = { title: string; when: string; startsAt: Date };

/** The video rooms a person may see recordings of: their own demos and classes (the Super Admin: all, last 120 days). */
async function roomsFor(v: Viewer, now = new Date()): Promise<Map<string, RoomInfo>> {
  const since = new Date(now.getTime() - 120 * 86_400_000);
  const who = v.as === "TEACHER" ? { teacherUserId: v.userId } : v.as === "STUDENT" ? { studentUserId: v.userId } : v.as === "MEMBER" ? { OR: [{ teacherUserId: v.userId }, { studentUserId: v.userId }] } : {};
  return asPlatform(async (tx) => {
    const demos = await tx.demoBooking.findMany({
      where: { ...who, startsAt: { gte: since, lte: now } },
      include: { teacher: { select: { displayName: true } }, student: { select: { name: true } } },
    });
    const classes = await tx.tutorClass.findMany({
      where: { ...who, startsAt: { gte: since, lte: now }, classStatus: { not: "CANCELLED" } },
      include: { link: { select: { batchCode: true, student: { select: { name: true } }, teacher: { select: { displayName: true } } } } },
    });
    const m = new Map<string, RoomInfo>();
    for (const d of demos) {
      m.set(demoRoomName(d.id), { title: `${d.subject} demo · ${v.as === "STUDENT" ? d.teacher.displayName : v.as === "TEACHER" ? d.student.name : `${d.teacher.displayName} with ${d.student.name}`}`, when: demoTime(d.startsAt), startsAt: d.startsAt });
    }
    for (const c of classes) {
      const name = classRoomName(c.link.batchCode, c.startsAt);
      // Several students of one batch share a room: list it once.
      if (m.has(name) && v.as !== "STUDENT") { const r = m.get(name)!; r.title = r.title.replace(/ · .*$/, " · batch"); continue; }
      m.set(name, { title: `${c.subject} class · ${v.as === "STUDENT" ? c.link.teacher.displayName : v.as === "TEACHER" ? c.link.student.name : `${c.link.teacher.displayName} with ${c.link.student.name}`}`, when: demoWhen(c.startsAt), startsAt: c.startsAt });
    }
    return m;
  });
}

export type RecordingRow = { id: string; title: string; when: string; minutes: number; ready: boolean };

/** The viewer's recordings, newest first. */
export async function recordingsFor(v: Viewer, now = new Date()): Promise<{ enabled: boolean; rows: RecordingRow[]; error?: string }> {
  if (!videoEnabled()) return { enabled: false, rows: [] };
  try {
    const [rooms, recs] = await Promise.all([roomsFor(v, now), listRecordings()]);
    const rows = recs
      .filter((r) => rooms.has(r.room_name))
      .map((r) => ({ id: r.id, ...rooms.get(r.room_name)!, minutes: Math.max(1, Math.round((r.duration ?? 0) / 60)), ready: r.status === "finished" }))
      .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
      .map(({ startsAt: _s, ...r }) => r);
    return { enabled: true, rows };
  } catch {
    return { enabled: true, rows: [], error: "Recordings couldn't be loaded right now. Try again in a minute." };
  }
}

/** A watch link for one recording, only if it belongs to one of the viewer's demos or classes (or the viewer is the Super Admin). */
export async function recordingLinkFor(v: Viewer, id: string, now = new Date()): Promise<string | null> {
  if (!videoEnabled()) return null;
  const rec = await getRecording(id);
  if (!rec) return null;
  if (v.as !== "ADMIN" && !(await roomsFor(v, now)).has(rec.room_name)) return null;
  return recordingLink(id);
}

