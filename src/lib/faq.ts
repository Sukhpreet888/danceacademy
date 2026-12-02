/** Teacher-written quick questions for a class: students tap one and get the teacher's answer instantly (no AI needed). */
export interface Faq { q: string; a: string }

export const FAQ_LIMITS = { max: 15, q: 200, a: 1500 } as const;

/**
 * Parse the editor text:
 *   Q: Do I need experience?
 *   A: No — beginners are welcome.
 * Lines after an A: line continue the answer. Blank lines are ignored.
 */
export function parseFaqText(text: string): { faqs: Faq[]; error?: string } {
  const faqs: Faq[] = [];
  let cur: { q: string; a: string[] } | null = null;
  let inAnswer = false;
  const flush = () => { if (cur) faqs.push({ q: cur.q.trim(), a: cur.a.join("\n").trim() }); cur = null; };
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    const q = /^\s*q\s*[:.)-]\s*(.*)$/i.exec(line);
    const a = /^\s*a\s*[:.)-]\s*(.*)$/i.exec(line);
    if (q) { flush(); cur = { q: q[1]!, a: [] }; inAnswer = false; }
    else if (a) {
      if (!cur) return { faqs, error: "Each answer (A:) needs a question (Q:) above it." };
      cur.a.push(a[1]!); inAnswer = true;
    } else if (line.trim()) {
      if (!cur) return { faqs, error: "Start each question with \"Q:\" and each answer with \"A:\"." };
      if (inAnswer) cur.a.push(line); else cur.q += ` ${line.trim()}`;
    } else if (cur && inAnswer) cur.a.push("");
  }
  flush();
  for (const f of faqs) {
    if (!f.q) return { faqs, error: "One of the questions is empty." };
    if (!f.a) return { faqs, error: `Add an answer (A:) for "${f.q.slice(0, 60)}".` };
    if (f.q.length > FAQ_LIMITS.q) return { faqs, error: `Keep questions under ${FAQ_LIMITS.q} characters.` };
    if (f.a.length > FAQ_LIMITS.a) return { faqs, error: `Keep answers under ${FAQ_LIMITS.a} characters.` };
  }
  if (faqs.length > FAQ_LIMITS.max) return { faqs, error: `Add at most ${FAQ_LIMITS.max} questions.` };
  return { faqs };
}

export function faqToText(faqs: Faq[]) {
  return faqs.map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n\n");
}

/** Read the stored JSON defensively. */
export function readFaqs(v: unknown): Faq[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is Faq => !!x && typeof x.q === "string" && typeof x.a === "string");
}
