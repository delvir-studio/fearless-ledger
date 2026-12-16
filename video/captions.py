# Builds captions.srt from narration.json + timing.json (+ optional word timings from a transcript of the voice track).
# python3 captions.py [transcript.json]
import json, re, sys
nar = {l["id"]: l["text"] for l in json.load(open("narration.json"))["lines"]}
tim = json.load(open("timing.json"))["lines"]
words = json.load(open(sys.argv[1])) if len(sys.argv) > 1 else None

def cues_of(text):
    out = []
    for s in re.split(r"(?<=[.?!])\s+", text.strip()):
        while len(s) > 84:
            cut = max((m.start() for m in re.finditer(r",\s|:\s", s) if 25 < m.start() < 84 and len(s) - m.start() > 20), default=None)
            if cut is None:
                cut = min((m.start() for m in re.finditer(" ", s)), key=lambda k: abs(k - len(s) // 2))
            out.append(s[: cut + 1].strip()); s = s[cut + 1 :].strip()
        if s: out.append(s)
    return out

def wrap(c):
    if len(c) <= 42: return c
    mid = len(c) // 2
    i = min((m.start() for m in re.finditer(" ", c)), key=lambda k: abs(k - mid))
    return c[:i] + "\n" + c[i + 1 :]

def ts(t):
    ms = int(round(t * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"

srt, n = [], 0
for l in tim:
    a, b = l["start"], l["start"] + l["dur"]
    cs = cues_of(nar[l["id"]])
    wc = [len(c.split()) for c in cs]; tot = sum(wc)
    tw = [w for w in (words or []) if a - 0.2 <= w["start"] < b + 0.2]
    t0, acc = a, 0
    for k, c in enumerate(cs):
        acc += wc[k]
        if tw:
            idx = min(len(tw) - 1, max(0, round(acc / tot * len(tw)) - 1))
            t1 = b if k == len(cs) - 1 else min(b, tw[idx]["end"] + 0.15)
        else:
            t1 = a + (b - a) * acc / tot
        n += 1
        srt.append(f"{n}\n{ts(t0)} --> {ts(t1)}\n{wrap(c)}\n")
        t0 = t1
open("captions.srt", "w").write("\n".join(srt))
print(n, "cues")
