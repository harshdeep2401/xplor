# Detector evaluation: 400 plans from `D:\TrainXPLOR\data\processed\test`

Means over plans (eval/evaluate.py explains each metric). Count errors: |found - true| / true, lower is better; walls are counted against the oracle.

## Detection

| Detector | Wall P | Wall R | **Wall F1** | Wall IoU | Wall count err | **Door F1** | Door count err | **Window F1** | Window count err | **Rooms closed** | Room count err | ms / plan |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| opencv | 0.535 | 0.407 | 0.444 | 0.163 | 1.029 | 0.003 | 0.998 | 0.005 | 0.995 | 17.2% | 0.864 | 106 |
| unet | 0.964 | 0.925 | 0.943 | 0.719 | 0.131 | 0.920 | 0.142 | 0.883 | 0.138 | 86.5% | 0.246 | 259 |
| oracle | 0.995 | 0.959 | 0.976 | 0.854 | 0.000 | 0.997 | 0.005 | 0.999 | 0.001 | 86.3% | 0.179 | 135 |

## Import (what the stored plan gets, against the vector labels)

| Detector | Wall runs | True runs | **Run count err** | **Runs within 15%** | Plans at 2x+ | Centre P | Centre R | **Centre F1** | Thickness err | **Thickness spread** | **Exterior right** | Openings kept | Openings not fitting | Door width err | Window width err | **Rooms matched** | Room type right |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| opencv | 55.7 | 21.3 | 2.053 | 6.0% | 255 | 0.300 | 0.379 | 0.329 | 0.452 | 0.000 | n/a | n/a | n/a | n/a | n/a | 0.9% | 42.1% |
| unet | 22.7 | 21.3 | 0.163 | 63.0% | 4 | 0.921 | 0.916 | 0.918 | 0.182 | 0.067 | 91.4% | 99.4% | 0.0% | 0.069 | 0.106 | 67.3% | 23.2% |
| oracle | 21.6 | 21.3 | 0.085 | 79.8% | 0 | 0.981 | 0.962 | 0.972 | 0.121 | 0.049 | 92.4% | 99.9% | 0.0% | 0.023 | 0.016 | 69.1% | 22.3% |

`oracle` = vectorization of the ground-truth mask (upper bound for the current vectorizer). Runs within 15% is a share of plans; Plans at 2x+ is a number of plans. Room types: the app types an unlabelled room from its size at the default 40 px/m, which is not these plans' scale.

Run: date `2026-11-29T15:29:57+00:00`, plansSha256 `2ab011ccd794`, detectors `['opencv', 'unet', 'oracle']`, cleanup `{'spur_len': 1.5, 'min_isolated_len': 3.0, 'collinear_deg': 5.0, 'axis_snap_deg': 8.0, 'manhattan_share': 0.6, 'chamfer_len': 2.0, 'exterior_probe': 1.25, 'exterior_hits': 3, 'exterior_thick_ratio': 1.5, 'thickness_mode': 'run'}`, weightsSha256 `c0482029216c`, device `cuda`, outputSha256 `{'opencv': 'ec7055c9e756', 'unet': '5a730a2f38e9', 'oracle': '7ee35d97c0ac'}`, python `3.12.15`, torch `2.14.1+cu126`, opencv `4.10.0`
