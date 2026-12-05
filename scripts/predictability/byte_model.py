"""Causal UTF-8 byte observation model. Only preceding bytes form a context."""
from dataclasses import dataclass
import gzip
import hashlib
import numpy as np

MAX_ORDER = 20
FIELDS = ("title","question","explanation","worked_example","situation","reasoning",
          "changed_observation","revised_judgment","boundary")

def record_bytes(record):
    parts = [record[key] for key in FIELDS if record.get(key)]
    parts.extend(edge["rationale"] for edge in record.get("case_bridges", []))
    return "\n\n".join(parts).encode("utf8")

def events(target, prompt=b""):
    """The prompt is context only. Source indices advance after predicting each byte."""
    full = np.frombuffer(prompt + target, dtype=np.uint8)
    return full, len(prompt)

@dataclass
class Level:
    keys: np.ndarray
    frequency: np.ndarray
    totals: np.ndarray
    diversity: np.ndarray

    def transitions(self, states, symbols):
        encoded = (states.astype(np.uint64) << 8) | symbols
        positions = np.searchsorted(self.keys, encoded)
        if len(self.keys)==0:
            return np.zeros(len(states),dtype=np.uint32), np.zeros(len(states),dtype=np.uint32)
        safe = np.minimum(positions, len(self.keys)-1)
        found = (states != 0) & (positions < len(self.keys)) & (self.keys[safe] == encoded)
        ids = np.where(found, safe+1, 0).astype(np.uint32)
        counts = np.where(found, self.frequency[safe], 0)
        return ids, counts

def advance(ids, starts=None):
    states = np.zeros(len(ids),dtype=np.uint32)
    states[1:] = ids[:-1]
    if starts is not None:
        states[starts] = 0
    return states

@dataclass
class Counts:
    levels: list

    @classmethod
    def train(cls, documents):
        docs = [np.frombuffer(doc,dtype=np.uint8) for doc in documents if doc]
        if not docs: raise ValueError("At least one observed byte is required")
        data = np.concatenate(docs)
        starts = np.cumsum([0]+[len(d) for d in docs[:-1]],dtype=np.int64)
        states=np.ones(len(data),dtype=np.uint32)
        levels=[]; number_of_states=2
        for order in range(MAX_ORDER+1):
            valid=states!=0
            encoded=(states[valid].astype(np.uint64)<<8) | data[valid]
            keys, frequency=np.unique(encoded,return_counts=True)
            prefixes, first, unique=np.unique(keys>>8,return_index=True,return_counts=True)
            totals=np.zeros(number_of_states,dtype=np.uint32)
            diversity=np.zeros(number_of_states,dtype=np.uint16)
            if len(first):
                totals[prefixes]=np.add.reduceat(frequency,first)
                diversity[prefixes]=unique
            level=Level(keys,frequency.astype(np.uint32),totals,diversity)
            levels.append(level)
            if order<MAX_ORDER:
                ids,_=level.transitions(states,data)
                states=advance(ids,starts);number_of_states=len(keys)+1
        return cls(levels)

    def components(self,sample):
        data, offset=sample
        states=np.ones(len(data),dtype=np.uint32);parts=[]
        for level in self.levels:
            ids,counts=level.transitions(states,data)
            parts.append((counts[offset:],level.totals[states[offset:]],level.diversity[states[offset:]]))
            states=advance(ids)
        return parts

    def footprint(self,order):
        # Only the transition table and level lengths need to persist; lookup totals are derived.
        dtype=np.dtype([("key","<u8"),("count","<u4")],align=False)
        segments=[];entries=runtime=0
        for level in self.levels[:order+1]:
            packed=np.empty(len(level.keys),dtype=dtype)
            packed["key"],packed["count"]=level.keys,level.frequency
            segments.extend([len(packed).to_bytes(4,"little"),packed.tobytes()])
            entries+=len(packed)
            runtime+=sum(a.nbytes for a in (level.keys,level.frequency,level.totals,level.diversity))
        raw=b"".join(segments)
        return {"transition_entries":entries,"count_state_bytes":len(raw),"lookup_array_bytes":runtime,
                "gzip_state_bytes":len(gzip.compress(raw,mtime=0)),"state_sha256":hashlib.sha256(raw).hexdigest()}

def distributions(parts, strength):
    """Interpolated counts reserve probability for unobserved events at every context."""
    p = np.full(len(parts[0][0]), 1/256., dtype=np.float64)
    result=[]
    for count,total,diversity in parts:
        backoff = strength * diversity
        denominator = total + backoff
        p = np.divide(count + backoff*p, denominator, out=p.copy(), where=denominator!=0)
        result.append(p)
    return result
