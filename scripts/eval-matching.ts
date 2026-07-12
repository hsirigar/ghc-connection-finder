// Offline evaluation of matching quality (see EVALUATION.md for metric
// definitions). Run: npm run eval
// Prints a snapshot and stores it in the Meta table so trends are comparable
// across runs. Optional: with GROQ_API_KEY set, an LLM judge scores a sample
// of explanations for specificity and faithfulness.

import { prisma } from "../lib/db";
import { fromJson } from "../lib/serialize";

type SectionStats = { name: string; counts: number[]; topPercents: number[] };

function pct(n: number, d: number): string {
  return d === 0 ? "n/a" : `${Math.round((n / d) * 100)}%`;
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

async function llmJudge(samples: { context: string; explanation: string }[]): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key || samples.length === 0) return "skipped (no GROQ_API_KEY)";
  const prompt = `Score each match explanation 1-5 on two axes: SPECIFIC (cites concrete shared topics/skills, not filler) and FAITHFUL (asserts nothing absent from the context). Reply one line per item: "N: specific=X faithful=Y".\n\n${samples
    .map((s, i) => `${i + 1}. CONTEXT: ${s.context}\nEXPLANATION: ${s.explanation}`)
    .join("\n\n")}`;
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: prompt }],
      temperature: 0,
    }),
  });
  if (!res.ok) return `judge call failed (${res.status})`;
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "no response";
}

async function main() {
  const [attendees, results, sessions, companies] = await Promise.all([
    prisma.attendee.findMany({ where: { emailVerified: true } }),
    prisma.matchResult.findMany(),
    prisma.session.findMany(),
    prisma.company.findMany(),
  ]);

  const sections: SectionStats[] = [
    { name: "speakers", counts: [], topPercents: [] },
    { name: "sessions", counts: [], topPercents: [] },
    { name: "people", counts: [], topPercents: [] },
    { name: "companies", counts: [], topPercents: [] },
  ];
  const keys = ["topSpeakers", "topSessions", "topPeople", "topCompanies"] as const;

  const judgeSamples: { context: string; explanation: string }[] = [];
  for (const r of results) {
    keys.forEach((k, i) => {
      const list = JSON.parse(r[k]) as { percent: number; why?: string }[];
      sections[i].counts.push(list.length);
      if (list[0]) sections[i].topPercents.push(list[0].percent);
      if (list[0]?.why && judgeSamples.length < 10) judgeSamples.push({ context: k, explanation: list[0].why });
    });
  }

  const withAbstract = sessions.filter((s) => s.sessionAbstract.trim().length > 0).length;
  const matchableCompanies = companies.filter(
    (c) => fromJson(c.rolesHiring).length > 0 || fromJson(c.seniorityLevels).length > 0
  ).length;

  console.log("=== Matching evaluation snapshot ===");
  console.log(`verified attendees: ${attendees.length}, match results: ${results.length}`);
  for (const s of sections) {
    console.log(
      `${s.name}: median matches=${median(s.counts)}, zero-match rate=${pct(s.counts.filter((c) => c === 0).length, s.counts.length)}, median top %=${median(s.topPercents)}`
    );
  }
  console.log(`catalog: ${withAbstract}/${sessions.length} sessions have abstracts (matching sharpens as this rises)`);
  console.log(`companies matchable (with role data): ${matchableCompanies}/${companies.length}`);
  console.log("\n=== LLM judge (sampled explanations) ===");
  console.log(await llmJudge(judgeSamples));

  // Persist the snapshot for trend comparison.
  const snapshot = {
    at: new Date().toISOString(),
    attendees: attendees.length,
    sections: sections.map((s) => ({ name: s.name, median: median(s.counts), zeroRate: s.counts.filter((c) => c === 0).length })),
    sessionsWithAbstract: withAbstract,
    totalSessions: sessions.length,
  };
  await prisma.meta.upsert({
    where: { key: "last_eval" },
    create: { key: "last_eval", value: JSON.stringify(snapshot) },
    update: { value: JSON.stringify(snapshot) },
  });
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
