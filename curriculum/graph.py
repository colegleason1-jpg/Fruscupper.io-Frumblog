from collections import defaultdict
import re
import unicodedata


def organize_subjects(definitions, disciplines, lesson_ids):
    """Index each lesson under one canonical subject path."""
    assert set(definitions) == set(disciplines)
    lesson_ids = set(lesson_ids)
    subject_rows = []
    lesson_rows = []
    seen_subjects = set()
    seen_lessons = set()

    def visit(group, field, parent_id=None):
        title = group['title'].strip()
        normalized = unicodedata.normalize('NFKD', title).encode('ascii', 'ignore').decode().lower()
        slug = re.sub(r'[^a-z0-9]+', '-', normalized).strip('-')
        subject_id = f'{parent_id or field}/{slug}'
        assert slug and subject_id not in seen_subjects, subject_id
        seen_subjects.add(subject_id)
        subject_rows.append((subject_id, parent_id, field, title))

        subject = {'id': subject_id, 'title': title}
        if 'children' in group:
            assert set(group) == {'title', 'children'} and group['children'], subject_id
            subject['children'] = [visit(child, field, subject_id) for child in group['children']]
        else:
            assert set(group) == {'title', 'lessons'} and group['lessons'], subject_id
            subject['lessons'] = group['lessons']
            for lesson in group['lessons']:
                assert lesson in lesson_ids and lesson.startswith(field), (subject_id, lesson)
                assert lesson not in seen_lessons, lesson
                seen_lessons.add(lesson)
                lesson_rows.append((subject_id, lesson))
        return subject

    catalog = {}
    for field in disciplines:
        assert definitions[field] and all('children' in group for group in definitions[field]), field
        catalog[field] = [visit(group, field) for group in definitions[field]]
    assert seen_lessons == lesson_ids, sorted(lesson_ids - seen_lessons)
    return catalog, subject_rows, lesson_rows

def install_inquiries(records, edges, case_ids, bridges, connect):
    pairs = {tuple(sorted((edge['from'], edge['to']))): edge for edge in edges}
    audits = {}
    assert set(case_ids) == set(bridges)
    for case in case_ids:
        record = records[case]
        concepts = set(record['concept_ids'])
        pairs_used = set()
        adj = defaultdict(set)
        paths = []
        for a, b, reason in bridges[case]:
            pair = tuple(sorted((a, b)))
            assert a != b and a in concepts and b in concepts and pair not in pairs_used, (case, pair)
            if pair not in pairs:
                connect(a, b, 'used_together', reason, 'concept', case)
                pairs[pair] = edges[-1]
            paths.append({'from': a, 'to': b, 'rationale': reason})
            pairs_used.add(pair)
            adj[a].add(b)
            adj[b].add(a)
        seen = set()
        queue = [next(iter(concepts))]
        while queue:
            node = queue.pop()
            if node not in seen:
                seen.add(node)
                queue.extend(adj[node] - seen)
        assert seen == concepts, (case, concepts - seen)
        nodes = 1 + len(concepts)
        links = len(concepts) + len(pairs_used)
        assert links > nodes, (case, links, nodes)
        record['case_bridges'] = paths
        audits[case] = {'nodes': nodes, 'application_links': len(concepts), 'concept_links_used': len(pairs_used),
                        'explained_links_used': links, 'independent_cycles': links - nodes + 1}
    for case in case_ids:
        ids = {case, *records[case]['concept_ids']}
        audits[case]['all_internal_links'] = sum(e['from'] in ids and e['to'] in ids for e in edges)
    return audits

def audit_branches(branches, records, case_ids, edges):
    fields = defaultdict(list)
    for key, branch in branches.items():
        concepts = set(branch['sequence'])
        cases = [c for c in case_ids if concepts.intersection(records[c]['concept_ids'])]
        ids = concepts.union(cases)
        for c in cases:
            ids.update(records[c]['concept_ids'])
        links = [e for e in edges if e['from'] in ids and e['to'] in ids]
        assert cases and len(links) > len(ids), key
        branch.update({'inquiry_ids': cases, 'scope_nodes': len(ids), 'scope_links': len(links)})
        fields[branch['discipline']].append(key)
        for i, node in enumerate(branch['sequence']):
            records[node].setdefault('study_paths', []).append({'branch': key, 'stage': i+1})
    return dict(fields)
