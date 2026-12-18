/**
 * Nexora video rooms on Daily.co (https://docs.daily.co/reference/rest-api).
 *
 * Every demo and every class gets its own private room that opens shortly before the start and closes itself
 * at the end time (`exp` + `eject_at_room_exp`): demos after 45 minutes, classes after 60. Rooms are recorded in
 * the cloud; recording starts when a student joins. Only signed-in members of that demo or class get a join token.
 *
 * Switched on by the DAILY_API_KEY environment variable (added by the owner in Vercel). Without it the old
 * behaviour stays: the teacher's Zoom link or a public Jitsi room.
 */
const API = "https://api.daily.co/v1";

type Fetch = typeof fetch;
let fetcher: Fetch = (...a) => fetch(...a);
let keyOverride: string | null = null;
/** Tests only: replace the HTTP call and the key. */
export function setDailyForTests(f: Fetch | null, key: string | null = "test-key") {
  fetcher = f ?? ((...a) => fetch(...a));
  keyOverride = f ? key : null;
}

const apiKey = () => keyOverride ?? process.env.DAILY_API_KEY ?? "";
export const videoEnabled = () => apiKey().length > 0;

export class VideoError extends Error {}

async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<{ status: number; data: T }> {
  const res = await fetcher(`${API}${path}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

const secs = (d: Date) => Math.floor(d.getTime() / 1000);

/** Room names: one per demo, and one per class time of a teacher's batch (all students at that hour share it). */
export const demoRoomName = (demoId: string) => `nt-demo-${demoId}`;
export const classRoomName = (batchCode: string, startsAt: Date) =>
  `nt-class-${batchCode.replace(/[^A-Za-z0-9_-]/g, "")}-${startsAt.toISOString().slice(0, 13).replace(/[-T:]/g, "")}`;

/** Creates the room (or updates its times if it already exists) and returns its URL. */
export async function ensureRoom(name: string, opensAt: Date, endsAt: Date): Promise<string> {
  const properties = {
    nbf: secs(opensAt), exp: secs(endsAt), eject_at_room_exp: true,
    enable_recording: "cloud", enable_prejoin_ui: true, enable_chat: true, enable_screenshare: true, lang: "en",
  };
  const created = await call<{ url?: string; info?: string; error?: string }>("/rooms", { method: "POST", body: { name, privacy: "private", properties } });
  if (created.status < 300 && created.data.url) return created.data.url;
  const existing = await call<{ url?: string }>(`/rooms/${name}`);
  if (existing.status < 300 && existing.data.url) {
    await call(`/rooms/${name}`, { method: "POST", body: { properties } });
    return existing.data.url;
  }
  throw new VideoError(`Couldn't open the video room (${created.data.info ?? created.data.error ?? created.status}).`);
}

/** A join token for one person; it stops working when the class ends. Students' tokens start the recording. */
export async function joinToken(room: string, o: { userName: string; teacher: boolean; endsAt: Date }): Promise<string> {
  const r = await call<{ token?: string }>("/meeting-tokens", {
    method: "POST",
    body: { properties: { room_name: room, user_name: o.userName, is_owner: o.teacher, exp: secs(o.endsAt), eject_at_token_exp: true, start_cloud_recording: !o.teacher } },
  });
  if (!r.data.token) throw new VideoError("Couldn't create your video room pass.");
  return r.data.token;
}

export type Recording = { id: string; room_name: string; start_ts: number; duration: number; status: string };

/** Recent recordings (newest first), up to `max`. */
export async function listRecordings(max = 500): Promise<Recording[]> {
  const out: Recording[] = [];
  let after: string | undefined;
  while (out.length < max) {
    const r = await call<{ data?: Recording[] }>(`/recordings?limit=100${after ? `&starting_after=${after}` : ""}`);
    const page = r.data.data ?? [];
    out.push(...page);
    if (page.length < 100) break;
    after = page[page.length - 1]!.id;
  }
  return out;
}

export async function getRecording(id: string): Promise<Recording | null> {
  if (!/^[A-Za-z0-9-]+$/.test(id)) return null;
  const r = await call<Recording>(`/recordings/${id}`);
  return r.status < 300 && r.data.room_name ? r.data : null;
}

/** A short-lived link to watch or download a recording. */
export async function recordingLink(id: string): Promise<string | null> {
  const r = await call<{ download_link?: string }>(`/recordings/${id}/access-link`);
  return r.data.download_link ?? null;
}
