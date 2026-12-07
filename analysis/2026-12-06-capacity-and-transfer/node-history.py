"""Leave one whole workflow family out; predict the operation from prefix evidence."""
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

root = Path(__file__).resolve().parents[2]
sessions = json.loads((root / 'dogfood/2026-12-05/baseline-c70b51d.json').read_text())['sessions']
workbench = 'chat explain clarify scenario math summarize filter search stats hosting pinn taxonomy help'.split()
study = 'summary explanation revision limits sources connections path apply fact'.split()
vocabulary = sorted(workbench + ['study.' + name for name in study])


def observed(row):
    trace = row['trace']
    op = row['intent']
    if op != 'clarify' and len(trace) >= 2 and trace[0].startswith('Curriculum ') and trace[1] in study:
        op = 'study.' + trace[1]
    sources = {'study' if s['id'].startswith('curriculum-') else 'dispatch' for s in row['sources']}
    return op, '+'.join(sorted(sources)) or 'none'


def contexts(prefix):
    last, bundle = prefix[-1] if prefix else ('start', 'none')
    previous = prefix[-2][0] if len(prefix) > 1 else 'start'
    return [(), (last,), (previous, last), (previous, last, bundle)]


def fit(train):
    counts = defaultdict(Counter)
    for session in train:
        prefix = []
        for row in session['rows']:
            operation = observed(row)
            if row['pass']:
                for context in contexts(prefix):
                    counts[context][operation[0]] += 1
            prefix.append(operation)
    return counts


cases = []
for family in sorted({s['family'] for s in sessions}):
    counts = fit([s for s in sessions if s['family'] != family])
    for session in (s for s in sessions if s['family'] == family):
        prefix = []
        for row in session['rows']:
            actual = observed(row)
            probabilities = dict.fromkeys(vocabulary, 1 / len(vocabulary))
            heads = []
            for context in contexts(prefix):
                local = counts.get(context, {})
                total = sum(local.values())
                probabilities = {op: (local.get(op, 0) + 4 * p) / (total + 4)
                                 for op, p in probabilities.items()}
                heads.append({'selected': max(probabilities, key=probabilities.get),
                              'loss': -math.log(probabilities[actual[0]])})
            cases.append({'family': family, 'id': session['id'], 'turn': len(prefix) + 1,
                          'passed': row['pass'], 'observed': actual[0], 'heads': heads})
            prefix.append(actual)

print(json.dumps(cases, separators=(',', ':')))
