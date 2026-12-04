"""Figures for the XPLOR end-semester report. Usage: python figs.py <outdir>"""
import sys
from pathlib import Path

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
plt.rcParams['font.family'] = 'Times New Roman'
plt.rcParams['font.size'] = 11

BLUE = '#2a6fdb'
LBLUE = '#dce8fb'
GREEN = '#2e9e5b'
LGREEN = '#dcf2e4'
ORANGE = '#e08a1e'
LORANGE = '#fdebd3'
GREY = '#666666'
LGREY = '#eeeeee'
PURPLE = '#7a4fc9'
LPURPLE = '#ebe3f8'


def box(ax, x, y, w, h, text, fc=LBLUE, ec=BLUE, fs=10, bold=False):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle='round,pad=0.02,rounding_size=0.08',
                                fc=fc, ec=ec, lw=1.4))
    ax.text(x + w / 2, y + h / 2, text, ha='center', va='center', fontsize=fs,
            fontweight='bold' if bold else 'normal', wrap=True)


def arrow(ax, x1, y1, x2, y2, text=None, color=GREY, fs=8.5, both=False):
    ax.annotate('', xy=(x2, y2), xytext=(x1, y1),
                arrowprops=dict(arrowstyle='<->' if both else '->', color=color, lw=1.3))
    if text:
        ax.text((x1 + x2) / 2, (y1 + y2) / 2, text, fontsize=fs, ha='center', va='center',
                bbox=dict(fc='white', ec='none', pad=1))


def canvas(w, h):
    fig, ax = plt.subplots(figsize=(w, h))
    ax.set_xlim(0, w * 10)
    ax.set_ylim(0, h * 10)
    ax.axis('off')
    return fig, ax


def save(fig, name):
    fig.savefig(OUT / name, dpi=200, bbox_inches='tight', facecolor='white')
    plt.close(fig)


# 1. System architecture ------------------------------------------------------
fig, ax = canvas(10, 6.4)
ax.add_patch(FancyBboxPatch((2, 44), 96, 18, boxstyle='round,pad=0.3', fc='#fafafa', ec='#bbbbbb', ls='--'))
ax.text(4, 60.2, 'Client (browser): React 19 + TypeScript + Vite', fontsize=10, fontweight='bold')
box(ax, 4, 46, 20, 11, 'Dashboard\nimport image / DXF', fs=9)
box(ax, 27, 46, 20, 11, '2D editor\n(Konva)', fs=9)
box(ax, 50, 46, 20, 11, '3D editor, walk,\ndollhouse (R3F)', fs=9)
box(ax, 73, 46, 23, 11, '@xplor/home\ncommands, rules, undo', fc=LPURPLE, ec=PURPLE, fs=9)

ax.add_patch(FancyBboxPatch((2, 18), 60, 21, boxstyle='round,pad=0.3', fc='#fafafa', ec='#bbbbbb', ls='--'))
ax.text(4, 37.2, 'Main API (cloud): Express 5 + Prisma 6 + Zod', fontsize=10, fontweight='bold')
box(ax, 4, 20, 17, 13, 'Auth\ncookie session,\nCSRF, rate limits', fc=LGREEN, ec=GREEN, fs=8.5)
box(ax, 23, 20, 17, 13, 'Projects\nhome-v1 document,\nautosave, restyle', fc=LGREEN, ec=GREEN, fs=8.5)
box(ax, 42, 20, 18, 13, 'Jobs + import\ndetection bridge,\nDXF parser, suggestions', fc=LGREEN, ec=GREEN, fs=8.5)

ax.add_patch(FancyBboxPatch((66, 18), 32, 21, boxstyle='round,pad=0.3', fc='#fafafa', ec='#bbbbbb', ls='--'))
ax.text(68, 37.2, 'AI service (GPU workstation)', fontsize=10, fontweight='bold')
box(ax, 68, 20, 28, 13, 'FastAPI + PyTorch\nMiT-B3 U-Net segmenter\n+ vectoriser', fc=LORANGE, ec=ORANGE, fs=8.5)

box(ax, 4, 2, 26, 10, 'Neon PostgreSQL\nusers, projects, jobs, assets', fc=LGREY, ec=GREY, fs=8.5)
box(ax, 34, 2, 26, 10, 'Object storage\nlocal disk (dev) / Cloudflare R2', fc=LGREY, ec=GREY, fs=8.5)
box(ax, 68, 2, 28, 10, 'Cloudflare Tunnel\nshared secret (Bearer)', fc=LGREY, ec=GREY, fs=8.5)

arrow(ax, 37, 44, 31, 39.5, 'HTTPS / JSON\n(httpOnly cookie)')
arrow(ax, 62.5, 26.5, 66, 26.5)
arrow(ax, 82, 18, 82, 12.3)
arrow(ax, 20, 18, 17, 12.3, 'Prisma')
arrow(ax, 40, 18, 47, 12.3, 'signed URLs')
save(fig, 'fig_architecture.png')

# 2. Import workflow ----------------------------------------------------------
fig, ax = canvas(10, 4.6)
steps = [
    ('Upload plan\nimage / DXF', LBLUE, BLUE),
    ('Job queued\n(Postgres)', LGREEN, GREEN),
    ('Segment\nMiT-B3 U-Net\n5 classes', LORANGE, ORANGE),
    ('Vectorise\nskeleton, simplify,\nclean-up', LORANGE, ORANGE),
    ('detection-v1\n(validated)', LGREY, GREY),
]
steps2 = [
    ('Bridge\nweld, split,\nfit openings', LGREEN, GREEN),
    ('home-v1\ndocument\n(metres)', LPURPLE, PURPLE),
    ('2D editor\ntrace, calibrate', LBLUE, BLUE),
    ('3D view\nlight, PBR,\nfurniture', LBLUE, BLUE),
    ('Walk /\ndollhouse', LBLUE, BLUE),
]
for i, (t, fc, ec) in enumerate(steps):
    box(ax, 2 + i * 19.5, 27, 16, 14, t, fc=fc, ec=ec, fs=9)
    if i:
        arrow(ax, 2 + i * 19.5 - 3.4, 34, 2 + i * 19.5, 34)
for i, (t, fc, ec) in enumerate(reversed(steps2)):
    box(ax, 2 + i * 19.5, 4, 16, 14, t, fc=fc, ec=ec, fs=9)
    if i:
        arrow(ax, 2 + i * 19.5, 11, 2 + i * 19.5 - 3.4, 11)
arrow(ax, 88, 27, 88, 18.3)
ax.text(91, 22.5, 'image path', fontsize=8.5, color=GREY)
ax.text(2, 44, 'DXF path: server parses layers -> face pairs -> centre lines -> same bridge (no AI)',
        fontsize=8.5, color=GREY, style='italic')
save(fig, 'fig_workflow.png')

# 3. Deployment ---------------------------------------------------------------
fig, ax = canvas(10, 5)
box(ax, 2, 20, 18, 14, 'User browser\n(desktop Chrome /\nEdge / Firefox)', fs=9)
box(ax, 34, 38, 24, 9, 'Static host\nReact build (CDN)', fc=LGREEN, ec=GREEN, fs=9)
box(ax, 34, 20, 24, 13, 'Managed API host\nExpress container\n(Docker image)', fc=LGREEN, ec=GREEN, fs=9)
box(ax, 34, 2, 24, 11, 'Cloudflare R2\nfiles + catalogue', fc=LGREY, ec=GREY, fs=9)
box(ax, 74, 36, 22, 11, 'Neon PostgreSQL\n(managed)', fc=LGREY, ec=GREY, fs=9)
box(ax, 74, 8, 22, 22, 'GPU workstation\n(Quadro P6000)\nDocker:\nFastAPI AI service\n+ cloudflared tunnel',
    fc=LORANGE, ec=ORANGE, fs=8.5)
arrow(ax, 20, 30, 34, 42, 'HTTPS')
arrow(ax, 20, 27, 34, 27, 'API calls')
arrow(ax, 20, 23, 34, 8, 'signed URL', fs=8)
arrow(ax, 58, 30, 74, 40, 'database (TLS)', fs=8)
arrow(ax, 58, 24, 74, 20, 'tunnel + secret', fs=8)
arrow(ax, 46, 20, 46, 13.3)
save(fig, 'fig_deployment.png')

# 4. Work breakdown structure --------------------------------------------------
fig, ax = canvas(10, 5.2)
box(ax, 38, 42, 24, 8, 'XPLOR platform', fc=LPURPLE, ec=PURPLE, fs=10, bold=True)
cols = [
    ('1 Research &\nrequirements', ['Literature survey', 'SRS', 'Architecture']),
    ('2 AI model', ['Dataset (CubiCasa5k)', 'Training 3 models', 'Evaluation harness']),
    ('3 Import\npipeline', ['Vectoriser + clean-up', 'Detection bridge', 'DXF import']),
    ('4 Editors', ['home-v1 + commands', '2D editor', '3D editor']),
    ('5 Realism &\nwalkthrough', ['Light, PBR, AO', 'Walk + dollhouse', 'Catalogue + styles']),
    ('6 Quality &\ndeployment', ['Tests + CI', 'Security', 'Docker + tunnel']),
]
for i, (h, subs) in enumerate(cols):
    x = 1 + i * 16.5
    box(ax, x, 28, 15, 8, h, fs=8.5)
    arrow(ax, 50, 42, x + 7.5, 36.3)
    for j, s in enumerate(subs):
        box(ax, x + 1, 18 - j * 8, 13, 6, s, fc='white', ec='#999999', fs=7.5)
    ax.plot([x + 0.5, x + 0.5], [28, 21 - (len(subs) - 1) * 8], color='#999999', lw=1)
save(fig, 'fig_wbs.png')

# 5. Gantt chart ----------------------------------------------------------------
tasks = [
    ('Requirements, literature, proposal', 0, 1.2),
    ('Dataset preparation (CubiCasa5k)', 1, 2.2),
    ('Model training and comparison', 2, 4.5),
    ('Deterministic draw -> 3D pipeline', 5, 0.8),
    ('Image import + trained model', 6, 1.6),
    ('UI polish, editor features', 7.4, 0.6),
    ('Suggestion engine', 7.8, 0.6),
    ('Foundations F1-F9 (security, home-v1)', 8.3, 0.7),
    ('P1 accurate import + DXF', 8.85, 0.25),
    ('P2 realism, P3 walkthrough', 8.95, 0.2),
    ('P5 catalogue and styles', 9.0, 0.3),
    ('Testing, report, demo', 9.0, 0.8),
]
fig, ax = plt.subplots(figsize=(10, 4.6))
for i, (t, s, d) in enumerate(tasks):
    ax.barh(i, d, left=s, color=[BLUE, GREEN, ORANGE, PURPLE][i % 4], edgecolor='black', lw=0.4)
ax.set_yticks(range(len(tasks)))
ax.set_yticklabels([t for t, *_ in tasks], fontsize=9)
ax.invert_yaxis()
months = ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
ax.set_xticks([m + 0.5 for m in range(10)])
ax.set_xticklabels(months)
ax.set_xlim(0, 10)
for m in range(11):
    ax.axvline(m, color='#dddddd', lw=0.6, zorder=0)
ax.set_xlabel('2026')
save(fig, 'fig_gantt.png')

# 6. Model comparison ------------------------------------------------------------
fig, ax = plt.subplots(figsize=(7, 3.6))
models = ['U-Net\nResNet-34\n(24.4 M)', 'DeepLabV3+\nResNet-50\n(26.7 M)', 'U-Net\nMiT-B3\n(47.4 M)']
clean = [0.889, 0.885, 0.902]
photo = [0.855, 0.853, 0.873]
xs = range(3)
b1 = ax.bar([x - 0.18 for x in xs], clean, 0.36, label='Clean test images', color=BLUE)
b2 = ax.bar([x + 0.18 for x in xs], photo, 0.36, label='Simulated smartphone photographs', color=ORANGE)
ax.bar_label(b1, fmt='%.3f', fontsize=9)
ax.bar_label(b2, fmt='%.3f', fontsize=9)
ax.axhline(0.86, color=GREY, ls='--', lw=1)
ax.text(2.45, 0.861, 'benchmark 0.860', fontsize=8.5, color=GREY, va='bottom', ha='right')
ax.set_xticks(list(xs))
ax.set_xticklabels(models, fontsize=9)
ax.set_ylim(0.8, 0.92)
ax.set_ylabel('Mean F1 (5 classes)')
ax.legend(fontsize=9, loc='upper left')
ax.spines[['top', 'right']].set_visible(False)
save(fig, 'fig_models.png')

# 7. Per-class F1 photo ------------------------------------------------------------
fig, ax = plt.subplots(figsize=(6.5, 3.2))
cls = ['Wall', 'Door', 'Window', 'Room']
f1 = [0.846, 0.741, 0.822, 0.966]
b = ax.bar(cls, f1, color=[BLUE, GREEN, ORANGE, PURPLE], width=0.55)
ax.bar_label(b, fmt='%.3f', fontsize=9)
ax.set_ylim(0.6, 1.0)
ax.set_ylabel('F1 on simulated photographs')
ax.spines[['top', 'right']].set_visible(False)
save(fig, 'fig_perclass.png')

# 8. Detector comparison (400 test plans) ---------------------------------------------
fig, ax = plt.subplots(figsize=(8, 3.8))
metrics = ['Wall F1', 'Door F1', 'Window F1', 'Rooms closed']
vals = {
    'OpenCV heuristic': [0.444, 0.003, 0.005, 0.172],
    'MiT-B3 U-Net (ours)': [0.943, 0.920, 0.883, 0.865],
    'Oracle (true mask)': [0.976, 0.997, 0.999, 0.863],
}
colors = [GREY, BLUE, GREEN]
for k, (name, v) in enumerate(vals.items()):
    bars = ax.bar([i + (k - 1) * 0.26 for i in range(4)], v, 0.26, label=name, color=colors[k])
    ax.bar_label(bars, fmt='%.2f', fontsize=7.5)
ax.set_xticks(range(4))
ax.set_xticklabels(metrics)
ax.set_ylim(0, 1.12)
ax.legend(fontsize=8.5, ncol=3, loc='upper center')
ax.spines[['top', 'right']].set_visible(False)
save(fig, 'fig_detectors.png')

# 9. P1 clean-up progress -------------------------------------------------------------
fig, axs = plt.subplots(1, 3, figsize=(9.5, 3.1))
stages = ['Before\nclean-up', 'Wall\nclean-up', '+ thickness\nclasses']
for ax, (title, v, fmt) in zip(axs, [
    ('Plans with wall count\nwithin 15% (%)', [48.2, 62.5, 63.0], '%.1f'),
    ('Thickness spread\nwithin a wall (lower = better)', [0.146, 0.147, 0.067], '%.3f'),
    ('Openings not fitting\ntheir wall (%)', [4.0, 3.8, 0.0], '%.1f'),
]):
    b = ax.bar(stages, v, color=[GREY, BLUE, GREEN], width=0.6)
    ax.bar_label(b, fmt=fmt, fontsize=8.5)
    ax.set_title(title, fontsize=9.5)
    ax.tick_params(axis='x', labelsize=8)
    ax.spines[['top', 'right']].set_visible(False)
    ax.set_ylim(0, max(v) * 1.25)
fig.tight_layout()
save(fig, 'fig_cleanup.png')

# 10. Rendering budget --------------------------------------------------------------
fig, axs = plt.subplots(1, 2, figsize=(9, 3.2))
labels = ['Start (P2.1)', 'Final High', 'Final Low']
b = axs[0].bar(labels, [68, 96, 67], color=[GREY, BLUE, GREEN], width=0.55)
axs[0].bar_label(b, fontsize=9)
axs[0].axhline(300, color='red', ls='--', lw=1)
axs[0].text(2.3, 290, 'ceiling 300', color='red', fontsize=8.5, ha='right', va='top')
axs[0].set_title('Draw calls (3-room scene, overview)', fontsize=10)
axs[0].set_ylim(0, 330)
b = axs[1].bar(['Overview', 'Inside room'], [474, 576], 0.35, color=BLUE, label='High quality')
axs[1].bar_label(b, fontsize=9)
b = axs[1].bar([0.38, 1.38], [785, 991], 0.35, color=GREEN, label='Low quality')
axs[1].bar_label(b, fontsize=9)
axs[1].set_xticks([0.19, 1.19])
axs[1].set_xticklabels(['Overview', 'Inside room'])
axs[1].set_title('Median fps, 1920x1080 (Quadro P6000)', fontsize=10)
axs[1].legend(fontsize=8.5)
axs[1].set_ylim(0, 1150)
for a in axs:
    a.spines[['top', 'right']].set_visible(False)
fig.tight_layout()
save(fig, 'fig_render.png')

# 11. Use case diagram -----------------------------------------------------------------
fig, ax = canvas(9, 5.6)
ax.add_patch(FancyBboxPatch((18, 2), 54, 52, boxstyle='round,pad=0.3', fc='#fbfbfb', ec='#999999'))
ax.text(45, 51.5, 'XPLOR', ha='center', fontsize=11, fontweight='bold')
uses = ['Register / sign in', 'Create project', 'Import plan image', 'Import DXF',
        'Draw / edit walls in 2D', 'Place furniture', 'Get suggestions / restyle',
        'View 3D, walk, dollhouse', 'Export GLB']
for i, u in enumerate(uses):
    y = 46 - i * 5
    ax.add_patch(matplotlib.patches.Ellipse((45, y), 34, 4.2, fc=LBLUE, ec=BLUE))
    ax.text(45, y, u, ha='center', va='center', fontsize=8.5)
    arrow(ax, 9, 26, 28, y, color='#aaaaaa')
ax.add_patch(matplotlib.patches.Circle((6, 33), 2, fc='white', ec='black'))
ax.plot([6, 6], [31, 24], 'k'); ax.plot([2.5, 9.5], [29, 29], 'k')
ax.plot([6, 3], [24, 19], 'k'); ax.plot([6, 9], [24, 19], 'k')
ax.text(6, 16, 'Homeowner', ha='center', fontsize=9)
box(ax, 76, 30, 13, 8, 'AI service', fc=LORANGE, ec=ORANGE, fs=8.5)
arrow(ax, 62, 36, 76, 34, color='#aaaaaa')
box(ax, 76, 14, 13, 8, 'Admin\n(roles)', fc=LGREY, ec=GREY, fs=8.5)
save(fig, 'fig_usecase.png')

# 12. Sequence diagram of an image import ------------------------------------------------
fig, ax = canvas(10, 5.4)
lanes = ['Browser', 'Express API', 'Job worker', 'AI service', 'Database']
for i, l in enumerate(lanes):
    x = 10 + i * 20
    box(ax, x - 7, 47, 14, 5, l, fs=9)
    ax.plot([x, x], [2, 47], color='#bbbbbb', ls='--')
msgs = [
    (0, 1, 'POST import (image)'), (1, 4, 'create Job (pending)'), (1, 0, '202 + job id'),
    (2, 4, 'claim job (SKIP LOCKED)'), (2, 3, 'POST /process-floor-plan'),
    (3, 2, 'detection-v1'), (2, 4, 'store home-v1, completed'), (0, 1, 'poll job'),
    (1, 0, 'completed -> open editor'),
]
for k, (a, b2, t) in enumerate(msgs):
    y = 43 - k * 4.6
    arrow(ax, 10 + a * 20, y, 10 + b2 * 20, y, t, fs=8)
save(fig, 'fig_sequence.png')

# 13. ER diagram (main tables) ------------------------------------------------------------
fig, ax = canvas(10, 4.6)
ents = {
    'User': (2, 24, 'id, name, email,\npassword (hash), role,\ntokenVersion'),
    'Project': (36, 24, 'id, userId, name,\ndocument (home-v1 JSON),\ndocumentVersion, lastView'),
    'Job': (70, 24, 'id, projectId, jobType,\nstatus, attempts, result,\nlockExpiresAt'),
    'Asset': (70, 2, 'id, name, category,\nfileUrl, metadata (style,\nlicence, author)'),
    'AuditLog': (2, 2, 'id, userId, action,\nipAddress, createdAt'),
    'AuthToken': (36, 2, 'id, userId, type,\ntokenHash, expiresAt'),
}
for n, (x, y, f) in ents.items():
    box(ax, x, y + 11, 26, 6, n, fc=LPURPLE, ec=PURPLE, fs=9.5, bold=True)
    box(ax, x, y, 26, 11, f, fc='white', ec=PURPLE, fs=8)
arrow(ax, 28, 32, 36, 32, '1 : N')
arrow(ax, 62, 32, 70, 32, '1 : N')
arrow(ax, 15, 24, 15, 19.3, '1 : N')
arrow(ax, 22, 24, 40, 19.3, '1 : N')
save(fig, 'fig_er.png')

print('figures written to', OUT)
