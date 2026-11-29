# Detector evaluation: 400 plans from `D:\TrainXPLOR\data\processed\test`

Means over plans (eval/evaluate.py explains each metric). Count errors: |found - true| / true, lower is better; walls are counted against the oracle.

## Detection

| Detector | Wall P | Wall R | **Wall F1** | Wall IoU | Wall count err | **Door F1** | Door count err | **Window F1** | Window count err | **Rooms closed** | Room count err | ms / plan |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| opencv | 0.535 | 0.407 | 0.444 | 0.163 | 0.968 | 0.003 | 0.998 | 0.005 | 0.995 | 17.2% | 0.864 | 111 |
| unet | 0.967 | 0.930 | 0.947 | 0.726 | 0.140 | 0.920 | 0.142 | 0.883 | 0.138 | 86.3% | 0.256 | 269 |
| oracle | 0.995 | 0.963 | 0.978 | 0.863 | 0.000 | 0.997 | 0.005 | 0.999 | 0.001 | 86.1% | 0.182 | 142 |

## Import (what the stored plan gets, against the vector labels)

| Detector | Wall runs | True runs | **Run count err** | **Runs within 15%** | Plans at 2x+ | Centre P | Centre R | **Centre F1** | Thickness err | **Thickness spread** | Openings kept | Openings not fitting | Door width err | Window width err | **Rooms matched** | Room type right |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| opencv | 55.7 | 21.3 | 2.053 | 6.0% | 255 | 0.300 | 0.379 | 0.329 | 0.452 | 0.000 | n/a | n/a | n/a | n/a | 0.9% | 42.1% |
| unet | 24.6 | 21.3 | 0.245 | 48.2% | 9 | 0.919 | 0.916 | 0.917 | 0.182 | 0.146 | 99.4% | 4.0% | 0.071 | 0.115 | 67.1% | 23.1% |
| oracle | 23.2 | 21.3 | 0.146 | 65.8% | 3 | 0.978 | 0.960 | 0.969 | 0.113 | 0.083 | 99.9% | 0.5% | 0.023 | 0.016 | 69.1% | 22.5% |

`oracle` = vectorization of the ground-truth mask (upper bound for the current vectorizer). Runs within 15% is a share of plans; Plans at 2x+ is a number of plans. Room types: the app types an unlabelled room from its size at the default 40 px/m, which is not these plans' scale.

Run: date `2026-11-29T11:50:02+00:00`, plansSha256 `2ab011ccd794`, detectors `['opencv', 'unet', 'oracle']`, weightsSha256 `c0482029216c`, device `cuda`, outputSha256 `{'opencv': 'ba7d657b8418', 'unet': 'f299e2be9cb9', 'oracle': '02a12839da7d'}`, python `3.12.15`, torch `2.14.1+cu126`, opencv `4.10.0`
