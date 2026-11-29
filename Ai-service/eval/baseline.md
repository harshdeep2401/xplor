# Detector evaluation: 400 plans from `D:\TrainXPLOR\data\processed\test`

Means over plans (eval/evaluate.py explains each metric). Count errors: |found - true| / true, lower is better; walls are counted against the oracle.

## Detection

| Detector | Wall P | Wall R | **Wall F1** | Wall IoU | Wall count err | **Door F1** | Door count err | **Window F1** | Window count err | **Rooms closed** | Room count err | ms / plan |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| opencv | 0.535 | 0.407 | 0.444 | 0.163 | 1.029 | 0.003 | 0.998 | 0.005 | 0.995 | 17.2% | 0.864 | 104 |
| unet | 0.967 | 0.926 | 0.945 | 0.722 | 0.131 | 0.920 | 0.142 | 0.883 | 0.138 | 86.5% | 0.246 | 253 |
| oracle | 0.995 | 0.961 | 0.977 | 0.860 | 0.000 | 0.997 | 0.005 | 0.999 | 0.001 | 86.3% | 0.179 | 133 |

## Import (what the stored plan gets, against the vector labels)

| Detector | Wall runs | True runs | **Run count err** | **Runs within 15%** | Plans at 2x+ | Centre P | Centre R | **Centre F1** | Thickness err | **Thickness spread** | Openings kept | Openings not fitting | Door width err | Window width err | **Rooms matched** | Room type right |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| opencv | 55.7 | 21.3 | 2.053 | 6.0% | 255 | 0.300 | 0.379 | 0.329 | 0.452 | 0.000 | n/a | n/a | n/a | n/a | 0.9% | 42.1% |
| unet | 22.7 | 21.3 | 0.162 | 62.5% | 3 | 0.921 | 0.916 | 0.918 | 0.183 | 0.147 | 99.4% | 3.8% | 0.071 | 0.115 | 67.3% | 23.2% |
| oracle | 21.6 | 21.3 | 0.085 | 80.0% | 0 | 0.981 | 0.962 | 0.972 | 0.116 | 0.081 | 99.9% | 0.5% | 0.023 | 0.016 | 69.1% | 22.3% |

`oracle` = vectorization of the ground-truth mask (upper bound for the current vectorizer). Runs within 15% is a share of plans; Plans at 2x+ is a number of plans. Room types: the app types an unlabelled room from its size at the default 40 px/m, which is not these plans' scale.

Run: date `2026-11-29T14:24:28+00:00`, plansSha256 `2ab011ccd794`, detectors `['opencv', 'unet', 'oracle']`, cleanup `{'spur_len': 1.5, 'min_isolated_len': 3.0, 'collinear_deg': 5.0, 'axis_snap_deg': 8.0, 'manhattan_share': 0.6, 'chamfer_len': 2.0}`, weightsSha256 `c0482029216c`, device `cuda`, outputSha256 `{'opencv': 'ba7d657b8418', 'unet': 'af110f445fd8', 'oracle': '62965c0f20df'}`, python `3.12.15`, torch `2.14.1+cu126`, opencv `4.10.0`
