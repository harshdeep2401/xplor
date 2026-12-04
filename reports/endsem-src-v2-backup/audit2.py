import docx, re, sys
from docx.oxml.ns import qn
D = docx.Document(sys.argv[1])
seq = []
for el in D.element.body.iterchildren():
    if el.tag == qn('w:p'):
        seq.append(''.join(t.text or '' for t in el.iter(qn('w:t'))))
    elif el.tag == qn('w:tbl'):
        for tc in el.iter(qn('w:tc')):
            seq.append(''.join(t.text or '' for t in tc.iter(qn('w:t'))))
s = next(i for i, t in enumerate(seq) if t.startswith('CHAPTER 1'))
e = next(i for i, t in enumerate(seq) if t.startswith('APPENDIX A'))
body = '\n'.join(seq[s:e])
bad = []
for ab in ['AI','API','AO','CAD','CDN','CI','CNN','CPU','CSG','CSRF','CUDA','DXF','FCN','FR','GAN','GPU','HTTPS','IoU','JPEG','JSON','mAP','MiT-B3','OCR','ORM','OWASP','PBR','PDF','PNG','REST','RFC','S3','SO','SRS','SVG','TLS','USD','VR','WCAG','XML','YOLO','CC0','CC BY','2D','3D','fps','SDG','DWG','R-CNN','KTX2']:
    defs = [m.start() for m in re.finditer(rf'\({re.escape(ab)}[),]', body)] + [m.start() for m in re.finditer(rf'{re.escape(ab)}: ', body)]
    d = min(defs) if defs else -1
    m = re.search(rf'(?<![\w-]){re.escape(ab)}(?![\w-])', body)
    if d < 0: bad.append(f'{ab}: never defined in body')
    elif m and m.start() < d - 1:
        bad.append(f'{ab}: first use before definition ...{body[max(0,m.start()-50):m.start()+15]!r}')
print(len(bad)); [print(' ', b) for b in bad]
