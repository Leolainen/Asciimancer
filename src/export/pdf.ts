/**
 * Minimal PDF writer: pages with JPEG images, lines and Helvetica text. Enough for print
 * exports without pulling in a PDF library. Units are PDF points (1/72 in), origin top-left
 * (converted to PDF's bottom-left internally).
 */

export interface PdfImage {
  /** JPEG file bytes. */
  jpeg: Uint8Array;
  width: number;
  height: number;
}

type Op =
  | { t: 'image'; img: number; x: number; y: number; w: number; h: number }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; gray: number; dash?: number[] }
  | { t: 'rect'; x: number; y: number; w: number; h: number; width: number; gray: number }
  | { t: 'text'; x: number; y: number; size: number; text: string; bold: boolean; gray: number; align: 'left' | 'center' | 'right' };

export class PdfPage {
  readonly ops: Op[] = [];
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  image(img: number, x: number, y: number, w: number, h: number) {
    this.ops.push({ t: 'image', img, x, y, w, h });
  }
  line(x1: number, y1: number, x2: number, y2: number, o: { width?: number; gray?: number; dash?: number[] } = {}) {
    this.ops.push({ t: 'line', x1, y1, x2, y2, width: o.width ?? 0.5, gray: o.gray ?? 0, dash: o.dash });
  }
  rect(x: number, y: number, w: number, h: number, o: { width?: number; gray?: number } = {}) {
    this.ops.push({ t: 'rect', x, y, w, h, width: o.width ?? 0.5, gray: o.gray ?? 0 });
  }
  /** `y` is the text baseline. */
  text(x: number, y: number, text: string, o: { size?: number; bold?: boolean; gray?: number; align?: 'left' | 'center' | 'right' } = {}) {
    this.ops.push({ t: 'text', x, y, text, size: o.size ?? 10, bold: o.bold ?? false, gray: o.gray ?? 0, align: o.align ?? 'left' });
  }
}

export class PdfDoc {
  readonly pages: PdfPage[] = [];
  readonly images: PdfImage[] = [];
  addImage(img: PdfImage) {
    this.images.push(img);
    return this.images.length - 1;
  }
  addPage(width: number, height: number) {
    const p = new PdfPage(width, height);
    this.pages.push(p);
    return p;
  }
  toBytes(): Uint8Array {
    return writePdf(this);
  }
}

const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** Text in WinAnsi (Latin-1 covers å, ä, ö, é…); anything else becomes '?'. */
function pdfString(s: string) {
  let out = '(';
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
    else if (c >= 32 && c < 127) out += ch;
    else if (c >= 160 && c <= 255) out += '\\' + c.toString(8).padStart(3, '0');
    else if (c === 0x2013 || c === 0x2014) out += '\\226';
    else if (c === 0x2192) out += '->';
    else if (c === 0xb7) out += '\\267';
    else out += '?';
  }
  return out + ')';
}

/** Helvetica advance widths (per 1000 em) for ASCII; good enough for centring short labels. */
const HELV =
  '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584'
    .split(',')
    .map(Number);

export function textWidth(s: string, size: number, bold = false) {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    w += c >= 32 && c < 127 ? HELV[c - 32]! : 556;
  }
  return (w / 1000) * size * (bold ? 1.06 : 1);
}

function contentStream(p: PdfPage): string {
  const H = p.height;
  const lines: string[] = [];
  for (const op of p.ops) {
    switch (op.t) {
      case 'image':
        lines.push(`q ${n(op.w)} 0 0 ${n(op.h)} ${n(op.x)} ${n(H - op.y - op.h)} cm /Im${op.img} Do Q`);
        break;
      case 'line':
        lines.push(
          `q ${n(op.gray)} G ${n(op.width)} w [${(op.dash ?? []).map(n).join(' ')}] 0 d ` +
            `${n(op.x1)} ${n(H - op.y1)} m ${n(op.x2)} ${n(H - op.y2)} l S Q`,
        );
        break;
      case 'rect':
        lines.push(`q ${n(op.gray)} G ${n(op.width)} w ${n(op.x)} ${n(H - op.y - op.h)} ${n(op.w)} ${n(op.h)} re S Q`);
        break;
      case 'text': {
        const w = textWidth(op.text, op.size, op.bold);
        const x = op.align === 'center' ? op.x - w / 2 : op.align === 'right' ? op.x - w : op.x;
        lines.push(`BT ${n(op.gray)} g /${op.bold ? 'F2' : 'F1'} ${n(op.size)} Tf ${n(x)} ${n(H - op.y)} Td ${pdfString(op.text)} Tj ET`);
        break;
      }
    }
  }
  return lines.join('\n');
}

function writePdf(doc: PdfDoc): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let length = 0;
  const offsets: number[] = [];
  const push = (b: Uint8Array | string) => {
    const bytes = typeof b === 'string' ? enc.encode(b) : b;
    chunks.push(bytes);
    length += bytes.length;
  };

  // Object numbers: 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, then images, then
  // two objects (page + content) per page.
  const imgObj = (i: number) => 5 + i;
  const pageObj = (i: number) => 5 + doc.images.length + i * 2;
  const total = 4 + doc.images.length + doc.pages.length * 2;

  const obj = (num: number, body: string | (() => void)) => {
    offsets[num] = length;
    push(`${num} 0 obj\n`);
    if (typeof body === 'string') push(body);
    else body();
    push('\nendobj\n');
  };

  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${doc.pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] /Count ${doc.pages.length} >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  doc.images.forEach((img, i) =>
    obj(imgObj(i), () => {
      push(
        `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpeg.length} >>\nstream\n`,
      );
      push(img.jpeg);
      push('\nendstream');
    }),
  );
  doc.pages.forEach((p, i) => {
    const used = [...new Set(p.ops.flatMap((o) => (o.t === 'image' ? [o.img] : [])))];
    const xobjects = used.map((k) => `/Im${k} ${imgObj(k)} 0 R`).join(' ');
    obj(
      pageObj(i),
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(p.width)} ${n(p.height)}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${xobjects} >> >> /Contents ${pageObj(i) + 1} 0 R >>`,
    );
    const content = enc.encode(contentStream(p));
    obj(pageObj(i) + 1, () => {
      push(`<< /Length ${content.length} >>\nstream\n`);
      push(content);
      push('\nendstream');
    });
  });

  const xref = length;
  let table = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= total; i++) table += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
