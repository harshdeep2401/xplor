import docx, re, sys
D = docx.Document(sys.argv[1])
paras = [p.text for p in D.paragraphs]
start = next(i for i, t in enumerate(paras) if t.startswith('CHAPTER 1'))
endb = next(i for i, t in enumerate(paras) if t.startswith('APPENDIX A'))
body = paras[start:endb]
# include table text in document order is hard; collect separately
tables = []
for t in D.tables:
    for r in t.rows:
        for c in r.cells: tables.append(c.text)
alltext = '\n'.join(paras[:endb]) + '\n' + '\n'.join(tables)
bodytext = '\n'.join(body)
ok = True
def rep(name, items):
    global ok
    items = sorted(set(items))
    print(f'{name}: {len(items)}', items[:25]); ok &= not items
skip = {'Realization', 'Authorization', 'skeletonize', 'size', 'sizes', 'resize', 'resized', 'Size'}
rep('American -ize/-yze', [w for w in re.findall(r'\b\w*(?:iz(?:e|es|ed|ing|ation|ations|er|ers)|yz(?:e|ed|es|ing))\b', alltext) if w not in skip and 'optimization of furniture' not in w])
rep('catalog (US)', re.findall(r'\bcatalogs?\b', alltext))
rep('color/center/behavior', re.findall(r'\b(?:color|center|behavior|analyze|modeling|labeled)\b', alltext))
pre = '\n'.join(paras[:start])
ackdecl = re.search(r'DECLARATION(.*?)TABLE OF CONTENTS', pre, re.S).group(1)
rep('first person outside declaration/ack', re.findall(r'\b(?:we|We|our|Our|ours|us)\b', alltext.replace(ackdecl, '')))
rep('contractions', re.findall(r"\b\w+(?:n['’]t|['’](?:re|ll|ve|d))\b", alltext))
rep('overstatement', re.findall(r'(?i)\b(?:remarkabl\w*|excellent|seamless\w*|clearly|obviously|biggest|comfortabl\w*|perfectly|huge|massive|guarantee\w*|routinely|every claim|right call|far above)\b', alltext))
fut = re.search(r'6\.4 Future Work(.*?)CHAPTER 7', bodytext, re.S).group(1)
rep('"will" outside future work', re.findall(r'[^.]*\bwill\b[^.]*', bodytext.replace(fut, '')))
# figure/table mentions outside captions
caps = [t for t in paras if re.match(r'^(Figure|Table) \d+: ', t)]
nf = sum(1 for t in caps if t.startswith('Figure')); nt = sum(1 for t in caps if t.startswith('Table'))
text_nocap = '\n'.join(t for t in paras[:endb] if not re.match(r'^(Figure|Table) \d+: ', t)) + '\n' + '\n'.join(tables)
rep('figures never cited', [f'Figure {i}' for i in range(1, nf + 1) if not re.search(rf'\bFigure {i}\b', text_nocap)])
rep('tables never cited', [f'Table {i}' for i in range(1, nt + 1) if not re.search(rf'\bTable {i}\b', text_nocap)])
# abbreviations: first bare use in body must not precede the first "(ABBR)" definition
body_all = bodytext + '\n'.join(tables)
bad = []
for ab in ['AI','API','AO','CAD','CDN','CI','CNN','CPU','CSG','CSRF','CUDA','DXF','FCN','FR','GAN','GPU','HTTPS','IoU','JPEG','JSON','mAP','MiT-B3','OCR','ORM','OWASP','PBR','PDF','PNG','REST','RFC','S3','SO','SRS','SVG','TLS','USD','VR','WCAG','XML','YOLO','CC0','CC BY','2D','3D','fps','TP']:
    d = bodytext.find(f'({ab})')
    m = re.search(rf'(?<![\w-]){re.escape(ab)}(?![\w-])', bodytext)
    if d < 0: bad.append(f'{ab}: no definition in body')
    elif m and m.start() < d - 1 and bodytext[max(0,m.start()-1)] != '(':
        bad.append(f'{ab}: used at {m.start()} before definition at {d}: ...{bodytext[max(0,m.start()-40):m.start()+20]!r}')
rep('abbreviations used before definition', bad)
# small numbers as numerals in running prose (not tables/code), excluding units/decimals/refs/labels
small = []
for t in body:
    if re.match(r'^(Figure|Table) \d', t) or t.startswith(('function', '    ')): continue
    for m in re.finditer(r'(?<![\w.\[–\-/×])([1-9])(?![\w.%\]–\-:/×])(?!\s*(?:m\b|s\b|h\b|mm\b|cm\b|GB\b|kB\b|W\b|px|pixels|min\b|ms\b|degrees|of 30|\(|°|×))', t):
        ctx = t[max(0, m.start()-25):m.end()+15]
        if re.search(r'(Algorithm|Algorithms|Section|Chapter|Objective|Phase|Phases|Stage|F|P|SO|TC|FR|Std|React|Express|Prisma|Konva|Vite|epoch|WebGL|level|Rating|S)\s*$', t[:m.start()]): continue
        small.append(ctx)
print('small numerals in prose (review):', len(small)); [print('   ', repr(s)) for s in small[:30]]
print('ALL CLEAN' if ok else 'ISSUES FOUND')
