# THETA-0 curriculum v1.2 candidate

The nine core disciplines are the entry points into a subject hierarchy. Within each discipline, subfields contain more specific subjects, and worked lessons give those subjects teachable endpoints. Every lesson has one canonical subject path. The explained relationships give readers additional routes across subjects and disciplines. The 18 existing study branches remain ordered lesson sequences.

## Authored coverage

| Discipline | Subfields | Subject groups | Lesson topics | New lessons |
| --- | ---: | ---: | ---: | ---: |
| Music and poetry | 5 | 13 | 25 | 12 |
| Gymnastic and movement | 5 | 13 | 31 | 18 |
| Arithmetic and mathematical reasoning | 5 | 16 | 30 | 18 |
| Plane geometry | 4 | 12 | 22 | 10 |
| Solid geometry | 3 | 14 | 22 | 10 |
| Astronomy and historical astrology | 6 | 20 | 30 | 16 |
| Harmonics | 4 | 12 | 24 | 12 |
| Language and rhetoric | 4 | 12 | 24 | 12 |
| Dialectic and civic judgment | 4 | 11 | 25 | 12 |
| **Total** | **40** | **123** | **233** | **120** |

New lessons include the Ādi tāḷa cycle and text underlay, movement adaptation and measurement agreement, probability and approximation, ellipses and convex hulls, polyhedral duality and genus, exoplanet transits and telescope calibration, spectral aliasing and room resonance, signed phonology and corpus comparisons, and evidence provenance and collective choice. Each lesson keeps the original format of question, principle, worked example, limit and citations. Every addition has three explained connections, including at least one to an established lesson in another discipline.

The whole graph grows from 149 records and 365 distinct pairs in v1.1 to 269 records and 725 pairs in this candidate. Explained links per record rise from 2.45 to 2.70. The lesson graph has 580 distinct pairs, 335 of them across disciplines. Both graphs are connected. All 36 original inquiries still have more explained links than nodes in their worked cases. The subject hierarchy is catalog metadata. Its parent-child labels do not contribute to the relationship count.

## Coverage boundaries

The catalog gives each authored lesson a subject path and permits deeper subject groups as material is added. Some important branches still need sourced worked lessons. In music, these include other performance traditions, post-tonal analysis and improvisation. In movement, they include functional anatomy, gait and exercise metabolism. In mathematics and geometry, they include linear algebra, generating functions, projective geometry and manifold classification. Further astronomy needs stellar formation, planetary interiors and multi-messenger observation. Further harmonics needs nonlinear and coupled vibration. Further language and dialectic need typology, acquisition, nonclassical logic and institutional design. The catalog is an inventory of authored coverage.

## Rebuild and inspect

From the `curriculum` directory:

```sh
python build.py
python reader.py
```

The versioned [compact corpus](corpus.json), [subject catalog](subjects.json), [study paths](branches.json), and [coverage report](coverage.json) are generated from the source tables. The offline reader at `release/reader.html` can filter by discipline or subject and displays the path on a lesson. SQLite includes the hierarchy in `subjects` and lesson membership in `subject_lessons`, alongside full-text search. The [frozen open evaluation](../v1.1/evaluation.jsonl) is copied byte for byte into the build. The frozen v1.1 release and its benchmark pins are retained. The candidate has a separate version for future reader integration.
