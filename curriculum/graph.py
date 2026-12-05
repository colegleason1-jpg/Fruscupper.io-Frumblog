from collections import defaultdict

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
