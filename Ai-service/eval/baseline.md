# Detector evaluation: 400 plans from `D:\TrainXPLOR\data\processed\test`

Means over plans (eval/evaluate.py explains each metric). Count errors: |found - true| / true, lower is better; walls are counted against the oracle.

| Detector | Wall P | Wall R | **Wall F1** | Wall IoU | Wall count err | **Door F1** | Door count err | **Window F1** | Window count err | **Rooms closed** | Room count err | ms / plan |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| opencv | 0.535 | 0.407 | 0.444 | 0.163 | 0.968 | 0.003 | 0.998 | 0.005 | 0.995 | 17.2% | 0.864 | 103 |
| unet | 0.967 | 0.930 | 0.947 | 0.726 | 0.140 | 0.920 | 0.142 | 0.883 | 0.138 | 86.3% | 0.256 | 249 |
| oracle | 0.995 | 0.963 | 0.978 | 0.863 | 0.000 | 0.997 | 0.005 | 0.999 | 0.001 | 86.1% | 0.182 | 131 |

`oracle` = vectorization of the ground-truth mask (upper bound for the current vectorizer).

Run: date `2026-11-23T11:48:05+00:00`, plansSha256 `2ab011ccd794`, detectors `['opencv', 'unet', 'oracle']`, weightsSha256 `c0482029216c`, device `cuda`, outputSha256 `{'opencv': 'ba7d657b8418', 'unet': 'f299e2be9cb9', 'oracle': '02a12839da7d'}`, python `3.12.15`, torch `2.14.1+cu126`, opencv `4.10.0`
