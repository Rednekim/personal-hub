import { deflateSync } from "node:zlib";

function escapePdfText(line: string): string {
  return line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** Generates a valid minimal PDF payment slip for the sample electricity bill reminder. */
export function buildSamplePaymentSlipPdfBytes(): Uint8Array {
  const lines = [
    "EWZ Zurich - Electricity Payment Slip",
    "Account: CH44 3199 9123 0008 8901 2",
    "Reference: 21 00000 00003 13947 14300 09017",
    "Amount Due: CHF 112.00",
    "Billing Period: November 2026",
  ];

  const ops = ["BT", "/F1 11 Tf", "48 760 Td", "16 TL"];
  lines.forEach((line, index) => {
    const escaped = escapePdfText(line);
    if (index === 0) {
      ops.push(`(${escaped}) Tj`);
    } else {
      ops.push(`T* (${escaped}) Tj`);
    }
  });
  ops.push("ET");
  const streamContent = ops.join("\n");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  out.set(typeBytes, 4);
  out.set(data, 8);

  const crcInput = new Uint8Array(4 + data.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(data, 4);
  view.setUint32(8 + data.length, crc32(crcInput), false);
  return out;
}

/** Generates a valid minimal Warm Ivory / Ink Black / Rush Red PNG card image for attachment previews. */
export function buildSampleDocumentCardPngBytes(): Uint8Array {
  const width = 160;
  const height = 100;
  const stride = 1 + width * 3;
  const raw = new Uint8Array(stride * height);

  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 3;
      const isBorder = x < 4 || x >= width - 4 || y < 4 || y >= height - 4;
      const isRedSquare = x >= 16 && x < 42 && y >= 16 && y < 42;
      const isInkBand =
        (x >= 54 && x < 140 && y >= 22 && y < 30) ||
        (x >= 16 && x < 136 && y >= 56 && y < 62) ||
        (x >= 16 && x < 104 && y >= 70 && y < 76);

      if (isRedSquare) {
        raw[px] = 0xe5;
        raw[px + 1] = 0x26;
        raw[px + 2] = 0x20;
      } else if (isBorder || isInkBand) {
        raw[px] = 0x20;
        raw[px + 1] = 0x20;
        raw[px + 2] = 0x1e;
      } else {
        raw[px] = 0xf2;
        raw[px + 1] = 0xeb;
        raw[px + 2] = 0xdd;
      }
    }
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = deflateSync(raw);
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = pngChunk("IHDR", ihdr);
  const idatChunk = pngChunk("IDAT", new Uint8Array(compressed));
  const iendChunk = pngChunk("IEND", new Uint8Array(0));

  const png = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let offset = 0;
  for (const part of [signature, ihdrChunk, idatChunk, iendChunk]) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}
