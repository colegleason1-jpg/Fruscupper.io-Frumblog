"""Numerical contracts for prefix causality, normalization and document isolation."""
import numpy as np
from byte_model import Counts, distributions, events, MAX_ORDER
model=Counts.train([b"xy",b"zw", "calibrated café".encode(),b"calibrate a sensor",b"cable"])
for prefix in (b"",b"x",b"xy",b"calibrat",b"never in the corpus",bytes([255])):
    predicted=[]
    for byte in range(256):
        parts=model.components(events(bytes([byte]),prefix))
        predicted.append([order[0] for order in distributions(parts,2.)])
    grid=np.array(predicted)
    assert np.all(grid>0) and np.allclose(grid.sum(0),1,atol=2e-13,rtol=0)
for k in (0,1,5,MAX_ORDER):
    a=distributions(model.components(events(b"rated output",b"calib")),1.)[k]
    b=distributions(model.components(events(b"rated xyz",b"calib")),1.)[k]
    assert np.array_equal(a[:6],b[:6])
assert model.components(events(b"z",b"y"))[1][0][0]==0
assert model.components(events(b"y",b"x"))[1][0][0]==1
print("Normalized at every order, prefix-causal, no cross-document transitions.")
