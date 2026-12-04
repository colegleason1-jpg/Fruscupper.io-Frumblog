import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const product = resolve(process.argv[2] ?? '.');
const { runTheta0Turn } = await import(pathToFileURL(resolve(product, 'src/theta0/engine.ts')).href);
const revision = execFileSync('git', ['-C', product, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

const domains = [
  { name: 'Orchard pickup', goal: 'collect eight crates', unit: 'crates', minimum: 8, deadline: '09:00',
    primary: { name: 'Birch van', time: '08:35', capacity: 12 }, backup: { name: 'Maple truck', time: '08:50', capacity: 10 } },
  { name: 'Oral history recording', goal: 'seat six speakers', unit: 'people', minimum: 6, deadline: '14:00',
    primary: { name: 'Cedar room', time: '13:10', capacity: 10 }, backup: { name: 'Linden studio', time: '13:40', capacity: 8 } },
];
const rules = 'Choose the earliest available option that meets both the capacity and time limits. If none qualifies, report no feasible option.';
const contract = 'Return only the chosen name or “no feasible option”.';
const fixtures = domains.flatMap(domain => [true, false].map(backupFits => ({
  ...domain, backupFits, backup: { ...domain.backup, capacity: backupFits ? domain.backup.capacity : domain.minimum - 1 },
})));
const digest = createHash('sha256').update(JSON.stringify({ rules, contract, fixtures })).digest('hex');
const rows = [];
for (const fixture of fixtures) {
  const { name, goal, unit, minimum, deadline, primary, backup } = fixture;
  const options = [primary, backup];
  function expected(available) {
    const feasible = available.filter(o => o.capacity >= minimum && o.time <= deadline);
    return feasible.sort((a, b) => a.time.localeCompare(b.time))[0]?.name ?? 'no feasible option';
  }
  const body = [rules, ...options.map(o => o.name + ' is available at ' + o.time + ' with capacity for ' + o.capacity + ' ' + unit + '.')].join('\n\n');
  const post = { id: 'fixture', slug: 'fixture', title: name, date: '2026-12-04', category: 'Distillation', summary: rules, body };
  const query = 'Use the ' + name + ' dispatch to ' + goal + ' by ' + deadline + '. ' + rules + ' ' + contract;
  const first = runTheta0Turn(query, [post]);
  const obstacle = primary.name + ' is now unavailable. Keep all other constraints. What is the revised choice? ' + contract;
  const second = runTheta0Turn(obstacle, [post], undefined, first);
  const turns = [[query, expected(options), first], [obstacle, expected([backup]), second]].map(([query, answer, turn]) => ({
    query, expected: answer, observed: turn.response.reply, route: turn.response.intent,
    correct: turn.response.reply.trim().replace(/[.!]$/, '').toLowerCase() === answer.toLowerCase(),
  }));
  rows.push({ domain: name, backupFits: fixture.backupFits, source: post, minimum, unit, deadline, turns });
}
const correct = index => rows.filter(r => r.turns[index].correct).length;
console.log(JSON.stringify({ fixture: 'transfer-planning-v1', revision, digest, evidence: 'Constructed public fixtures; no training or private sessions.',
  scoring: 'Exact requested choice, ignoring case and final punctuation. Reference filters by capacity, deadline and availability, then sorts by time.',
  cases: rows.length, initialChoicesCorrect: correct(0), revisedChoicesCorrect: correct(1), completeTasks: rows.filter(r => r.turns.every(t => t.correct)).length, rows }, null, 2));
