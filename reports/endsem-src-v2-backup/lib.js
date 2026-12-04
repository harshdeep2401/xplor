// Helpers for the XPLOR report: styles, paragraphs with light markup, tables, figures.
const fs = require('fs')
const path = require('path')
const d = require('docx')

const FONT = 'Times New Roman'
const TEXT_W = 11906 - 2160 - 1440 // A4 width minus 1.5" left and 1" right, in DXA
const LINE = 360 // 1.5 line spacing

// Citations: groups like "[3]", "[1], [12]–[15]" are renumbered in order of
// first appearance (pass 1 records, pass 2 rewrites).
const CITE = /\[(\d+)\](?:\s*(?:,|–)\s*\[\d+\])*/g
function cite(text) {
  return text.replace(CITE, (group) => {
    const nums = []
    const parts = group.match(/\[\d+\]|–|,/g)
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] === '–') {
        const a = nums[nums.length - 1]
        const b = Number(parts[i + 1].slice(1, -1))
        for (let n = a + 1; n <= b; n++) nums.push(n)
        i++
      } else if (parts[i] !== ',') nums.push(Number(parts[i].slice(1, -1)))
    }
    if (reg.pass === 1) {
      for (const n of nums) if (!reg.cites.has(n)) reg.cites.set(n, reg.cites.size + 1)
      return group
    }
    const mapped = [...new Set(nums.map((n) => reg.cites.get(n)))].sort((x, y) => x - y)
    const out = []
    for (let i = 0; i < mapped.length; ) {
      let j = i
      while (j + 1 < mapped.length && mapped[j + 1] === mapped[j] + 1) j++
      if (j - i >= 2) out.push(`[${mapped[i]}]–[${mapped[j]}]`)
      else for (let k = i; k <= j; k++) out.push(`[${mapped[k]}]`)
      i = j + 1
    }
    return out.join(', ')
  })
}

// Inline markup: **bold**, *italic*, [[placeholder]] (yellow highlight).
function runs(text, base = {}) {
  text = cite(text)
  const out = []
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|\[\[[^\]]+\]\])/g
  let last = 0
  let m
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new d.TextRun({ text: text.slice(last, m.index), ...base }))
    const tok = m[0]
    if (tok.startsWith('**')) out.push(new d.TextRun({ text: tok.slice(2, -2), ...base, bold: true }))
    else if (tok.startsWith('[['))
      out.push(new d.TextRun({ text: '[' + tok.slice(2, -2) + ']', ...base, highlight: 'yellow' }))
    else out.push(new d.TextRun({ text: tok.slice(1, -1), ...base, italics: true }))
    last = m.index + tok.length
  }
  if (last < text.length) out.push(new d.TextRun({ text: text.slice(last), ...base }))
  return out
}

const P = (text, o = {}) =>
  new d.Paragraph({
    children: runs(text, o.run || {}),
    alignment: o.align || d.AlignmentType.JUSTIFIED,
    spacing: { line: o.line || LINE, after: o.after ?? 120, before: o.before ?? 0 },
    indent: o.indent,
    keepNext: o.keepNext,
    pageBreakBefore: o.pageBreakBefore,
  })

const C = (text, o = {}) => P(text, { ...o, align: d.AlignmentType.CENTER })

const H1 = (text) =>
  new d.Paragraph({ heading: d.HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new d.TextRun(text)] })
const H2 = (text) => new d.Paragraph({ heading: d.HeadingLevel.HEADING_2, children: [new d.TextRun(text)] })
const H3 = (text) => new d.Paragraph({ heading: d.HeadingLevel.HEADING_3, children: [new d.TextRun(text)] })
const H4 = (text) => new d.Paragraph({ heading: d.HeadingLevel.HEADING_4, children: [new d.TextRun(text)] })

const bullet = (text, level = 0) =>
  new d.Paragraph({
    children: runs(text),
    numbering: { reference: 'bullets', level },
    alignment: d.AlignmentType.JUSTIFIED,
    spacing: { line: LINE, after: 60 },
  })

let numList = 0
function numbered(items) {
  const ref = 'num' + numList++
  numberedRefs.push(ref)
  return items.map(
    (t) =>
      new d.Paragraph({
        children: runs(t),
        numbering: { reference: ref, level: 0 },
        alignment: d.AlignmentType.JUSTIFIED,
        spacing: { line: LINE, after: 60 },
      }),
  )
}
const numberedRefs = []

// Code / pseudocode block: single spaced, Courier New 9.5 pt, shaded.
function code(lines) {
  return lines.map(
    (l, i) =>
      new d.Paragraph({
        children: [new d.TextRun({ text: cite(l) || ' ', font: 'Courier New', size: 19 })],
        shading: { type: d.ShadingType.CLEAR, fill: 'F3F3F3', color: 'auto' },
        spacing: { line: 240, after: 0, before: i === 0 ? 120 : 0 },
        keepLines: true,
        keepNext: i < lines.length - 1,
        indent: { left: 200, right: 200 },
      }),
  )
}

// ---- numbering of figures and tables (two passes: refs resolve in pass 2) ----
const reg = { fig: {}, tab: {}, nfig: 0, ntab: 0, pass: 1, lof: [], lot: [], cites: new Map() }
function reset(pass) {
  reg.pass = pass
  reg.nfig = 0
  reg.ntab = 0
  reg.lof = []
  reg.lot = []
  numList = 0
  numberedRefs.length = 0
}
const fref = (k) => (reg.fig[k] ? `Figure ${reg.fig[k]}` : 'Figure ?')
const tref = (k) => (reg.tab[k] ? `Table ${reg.tab[k]}` : 'Table ?')

function caption(label, n, text) {
  return new d.Paragraph({
    alignment: d.AlignmentType.CENTER,
    spacing: { before: label === 'Table' ? 160 : 60, after: label === 'Table' ? 60 : 200, line: 240 },
    keepNext: label === 'Table',
    children: [
      new d.TextRun({ text: `${label} `, bold: true, size: 20 }),
      new d.SequentialIdentifier(label),
      new d.TextRun({ text: ': ', bold: true, size: 20 }),
      new d.TextRun({ text, size: 20 }),
    ],
  })
}

function pngSize(file) {
  const b = fs.readFileSync(file)
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
}

// Figure from a PNG file, scaled to `width` inches (max text width ~5.75").
function figure(key, file, text, width = 5.7) {
  reg.nfig += 1
  reg.fig[key] = reg.nfig
  reg.lof.push([reg.nfig, text])
  const { w, h } = pngSize(file)
  const pxW = Math.round(width * 96)
  const pxH = Math.round((pxW * h) / w)
  return [
    new d.Paragraph({
      alignment: d.AlignmentType.CENTER,
      keepNext: true,
      spacing: { before: 120, after: 60 },
      children: [new d.ImageRun({ type: 'png', data: fs.readFileSync(file), transformation: { width: pxW, height: pxH } })],
    }),
    caption('Figure', reg.nfig, text),
  ]
}

// A placeholder frame for a screenshot the team must insert.
function shot(key, what, text) {
  reg.nfig += 1
  reg.fig[key] = reg.nfig
  reg.lof.push([reg.nfig, text])
  const cell = new d.TableCell({
    width: { size: TEXT_W - 1600, type: d.WidthType.DXA },
    verticalAlign: d.VerticalAlign.CENTER,
    children: [
      new d.Paragraph({
        alignment: d.AlignmentType.CENTER,
        children: [new d.TextRun({ text: `[Insert screenshot: ${what}]`, highlight: 'yellow', size: 22 })],
      }),
    ],
  })
  return [
    new d.Table({
      alignment: d.AlignmentType.CENTER,
      width: { size: TEXT_W - 1600, type: d.WidthType.DXA },
      columnWidths: [TEXT_W - 1600],
      rows: [new d.TableRow({ height: { value: 3400, rule: d.HeightRule.ATLEAST }, children: [cell] })],
    }),
    caption('Figure', reg.nfig, text),
  ]
}

// Table: headers + rows of strings; widths are fractions summing to 1.
function table(key, text, headers, rows, fracs, opts = {}) {
  reg.ntab += 1
  if (key) reg.tab[key] = reg.ntab
  reg.lot.push([reg.ntab, text])
  const widths = fracs.map((f) => Math.round(f * TEXT_W))
  widths[widths.length - 1] = TEXT_W - widths.slice(0, -1).reduce((a, b) => a + b, 0)
  const border = { style: d.BorderStyle.SINGLE, size: 4, color: '000000' }
  const borders = { top: border, bottom: border, left: border, right: border }
  const mkCell = (t, i, head) =>
    new d.TableCell({
      width: { size: widths[i], type: d.WidthType.DXA },
      borders,
      shading: head ? { type: d.ShadingType.CLEAR, fill: 'D9E2F3', color: 'auto' } : undefined,
      margins: { top: 40, bottom: 40, left: 80, right: 80 },
      children: String(t)
        .split('\n')
        .map(
          (line) =>
            new d.Paragraph({
              alignment: head || opts.center?.includes(i) ? d.AlignmentType.CENTER : d.AlignmentType.LEFT,
              spacing: { line: 240, after: 0 },
              children: runs(line, { size: 20, bold: head || undefined }),
            }),
        ),
    })
  return [
    caption('Table', reg.ntab, text),
    new d.Table({
      width: { size: TEXT_W, type: d.WidthType.DXA },
      columnWidths: widths,
      rows: [
        new d.TableRow({ tableHeader: true, cantSplit: true, children: headers.map((h, i) => mkCell(h, i, true)) }),
        ...rows.map((r) => new d.TableRow({ cantSplit: opts.cantSplit !== false, children: r.map((c, i) => mkCell(c, i, false)) })),
      ],
    }),
    new d.Paragraph({ spacing: { after: 120 }, children: [] }),
  ]
}

function styles() {
  const h = (size, align, extra = {}) => ({
    run: { font: FONT, size, bold: true },
    paragraph: { spacing: { before: 240, after: 120, line: LINE }, keepNext: true, alignment: align, ...extra },
  })
  return {
    default: {
      document: { run: { font: FONT, size: 24 }, paragraph: { spacing: { line: LINE } } },
      heading1: {
        ...h(32, d.AlignmentType.RIGHT, {
          border: { bottom: { style: d.BorderStyle.SINGLE, size: 24, color: '000000', space: 6 } },
          spacing: { before: 600, after: 480, line: 240 },
        }),
      },
      heading2: h(28, d.AlignmentType.LEFT),
      heading3: h(24, d.AlignmentType.LEFT),
      heading4: { run: { font: FONT, size: 24, bold: true, italics: true }, paragraph: { spacing: { before: 160, after: 80, line: LINE }, keepNext: true } },
    },
    paragraphStyles: [1, 2, 3].map((l) => ({
      id: `TOC${l}`,
      name: `toc ${l}`,
      basedOn: 'Normal',
      next: 'Normal',
      run: { font: FONT, size: 24, bold: l === 1 },
      paragraph: { spacing: { line: 300, after: 40 }, indent: { left: (l - 1) * 360 } },
    })).concat([
      {
        id: 'TableofFigures',
        name: 'table of figures',
        basedOn: 'Normal',
        next: 'Normal',
        run: { font: FONT, size: 22 },
        paragraph: { spacing: { line: 300, after: 40 } },
      },
    ]),
  }
}

function numberingConfig() {
  const config = [
    {
      reference: 'bullets',
      levels: [0, 1].map((level) => ({
        level,
        format: d.LevelFormat.BULLET,
        text: level ? '–' : '•',
        alignment: d.AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 540 + level * 360, hanging: 270 } } },
      })),
    },
  ]
  for (const ref of numberedRefs)
    config.push({
      reference: ref,
      levels: [{ level: 0, format: d.LevelFormat.DECIMAL, text: '%1.', alignment: d.AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }],
    })
  return config
}

module.exports = { d, runs, P, C, H1, H2, H3, H4, bullet, numbered, code, figure, shot, table, caption, styles, numberingConfig, reg, reset, fref, tref, TEXT_W, FONT, LINE, path, fs }
