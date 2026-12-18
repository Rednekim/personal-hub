import { inflateSync } from "node:zlib";

function decodePdfLiteralString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i] ?? "";
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[i + 1] ?? "";
    if (next === "n") {
      out += "\n";
      i++;
    } else if (next === "r") {
      out += "\r";
      i++;
    } else if (next === "t") {
      out += "\t";
      i++;
    } else if (next === "(" || next === ")" || next === "\\") {
      out += next;
      i++;
    } else if (/[0-7]/.test(next)) {
      const octal = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0];
      if (octal) {
        out += String.fromCharCode(Number.parseInt(octal, 8));
        i += octal.length;
      }
    } else {
      out += next;
      i++;
    }
  }
  return out;
}

function readPdfLiteral(
  input: string,
  openIndex: number,
): { raw: string; nextIndex: number } | null {
  let i = openIndex + 1;
  while (i < input.length) {
    const ch = input[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === ")") {
      return { raw: input.slice(openIndex + 1, i), nextIndex: i + 1 };
    }
    i++;
  }
  return null;
}

function skipWhitespace(input: string, start: number): number {
  let i = start;
  while (i < input.length && /\s/.test(input[i] ?? "")) {
    i++;
  }
  return i;
}

function extractTextOperators(content: string): string[] {
  const lines: string[] = [];
  const btBlocks = content.match(/BT[\s\S]*?ET/g) ?? [content];

  for (const block of btBlocks) {
    let i = 0;
    while (i < block.length) {
      const ch = block[i];
      if (ch === "[") {
        let j = i + 1;
        const parts: string[] = [];
        let closed = false;
        while (j < block.length) {
          const inner = block[j];
          if (inner === "(") {
            const literal = readPdfLiteral(block, j);
            if (!literal) {
              j = block.length;
              break;
            }
            parts.push(decodePdfLiteralString(literal.raw));
            j = literal.nextIndex;
            continue;
          }
          if (inner === "]") {
            closed = true;
            j++;
            break;
          }
          j++;
        }

        if (closed) {
          const opStart = skipWhitespace(block, j);
          if (block.startsWith("TJ", opStart)) {
            const line = parts.join("").trim();
            if (line) {
              lines.push(line);
            }
            i = opStart + 2;
            continue;
          }
          i = j;
          continue;
        }
        i++;
        continue;
      }

      if (ch === "(") {
        const literal = readPdfLiteral(block, i);
        if (!literal) {
          break;
        }
        const opStart = skipWhitespace(block, literal.nextIndex);
        if (block.startsWith("Tj", opStart) || block.startsWith("TJ", opStart)) {
          const line = decodePdfLiteralString(literal.raw).trim();
          if (line) {
            lines.push(line);
          }
          i = opStart + 2;
          continue;
        }
        i = literal.nextIndex;
        continue;
      }

      i++;
    }
  }

  return lines;
}

function findSequence(haystack: Uint8Array, needle: Uint8Array, fromIndex: number): number {
  outer: for (let i = fromIndex; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        continue outer;
      }
    }
    return i;
  }
  return -1;
}

/**
 * Pure-TypeScript PDF text extractor supporting uncompressed and /FlateDecode content streams.
 * Keeps the Cloudflare Worker bundle lightweight without bundling WASM PDF engines.
 */
export function extractTextFromPdfBytes(pdfBytes: Uint8Array): string {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("latin1");
  const streamToken = encoder.encode("stream");
  const endStreamToken = encoder.encode("endstream");

  const extractedLines: string[] = [];
  let cursor = 0;

  while (cursor < pdfBytes.length) {
    const streamPos = findSequence(pdfBytes, streamToken, cursor);
    if (streamPos < 0) {
      break;
    }

    const dictStart = Math.max(0, streamPos - 256);
    const dictSlice = decoder.decode(pdfBytes.subarray(dictStart, streamPos));
    const isFlate = /\/FlateDecode/.test(dictSlice);

    let dataStart = streamPos + streamToken.length;
    if (pdfBytes[dataStart] === 0x0d && pdfBytes[dataStart + 1] === 0x0a) {
      dataStart += 2;
    } else if (pdfBytes[dataStart] === 0x0a || pdfBytes[dataStart] === 0x0d) {
      dataStart += 1;
    }

    const endPos = findSequence(pdfBytes, endStreamToken, dataStart);
    if (endPos < 0) {
      break;
    }

    const rawStream = pdfBytes.subarray(dataStart, endPos);
    let textChunk = "";
    if (isFlate) {
      try {
        const inflated = inflateSync(rawStream);
        textChunk = decoder.decode(inflated);
      } catch {
        textChunk = "";
      }
    } else {
      textChunk = decoder.decode(rawStream);
    }

    if (textChunk) {
      extractedLines.push(...extractTextOperators(textChunk));
    }

    cursor = endPos + endStreamToken.length;
  }

  if (extractedLines.length > 0) {
    return extractedLines.join("\n");
  }

  // Fallback for plain-text PDFs where operators appear outside standard stream markers.
  const rawString = decoder.decode(pdfBytes);
  const directLines = extractTextOperators(rawString);
  return directLines.join("\n");
}
