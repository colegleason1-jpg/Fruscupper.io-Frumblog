"""Replay the second development bracket using its small public parameter manifest."""
import json
import sys
from pathlib import Path

import score_text

grid, corpus, data, output = map(Path, sys.argv[1:])
parameters = json.loads(grid.read_text())
score_text.ORDERS = parameters["order"]
score_text.STRENGTHS = parameters["strength"]
score_text.MIXES = parameters["mix"]
score_text.run("fit", corpus, data, output)
