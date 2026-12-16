# Lays narration lines on the clock; writes timing.json. python3 timing.py
import json, subprocess
scenes = [("hook", ["hook1", "hook2"], 0.7, 0.8), ("intro", ["intro"], 0.4, 0.9), ("scout", ["scout1", "scout2", "scout3", "scout4"], 0.5, 0.8),
          ("plan", ["plan1", "plan2", "plan3", "plan4", "plan5"], 0.5, 0.9), ("method", ["method1", "method2", "method3"], 0.5, 0.8),
          ("built", ["built1", "built2", "built3"], 0.5, 0.8), ("close", ["close"], 0.6, 3.4)]
GAP = 0.5
dur = lambda i: float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f"assets/voice/{i}.wav"]))
t, out = 0.0, {"scenes": [], "lines": []}
for name, ids, lead, tail in scenes:
    s0 = t; t += lead
    for k, i in enumerate(ids):
        if k: t += GAP
        d = dur(i); out["lines"].append({"id": i, "scene": name, "start": round(t, 2), "local": round(t - s0, 2), "dur": round(d, 2)}); t += d
    t += tail
    out["scenes"].append({"id": name, "start": round(s0, 2), "dur": round(t - s0, 2)})
out["total"] = round(t, 2)
json.dump(out, open("timing.json", "w"), indent=1)
for s in out["scenes"]: print(s)
for l in out["lines"]: print(l)
print("total", out["total"])
