export interface ExportSection {
  title: string;
  content: string;
  isHeader?: boolean;
}

export function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeXml(str: string): string {
  return String(str || "")
    // Strip invalid XML 1.0 control characters
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Standard CRC-32 table for valid PKZIP archives
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function createZipArchive(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed to extract (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression method: 0 (STORE)
    lv.setUint16(10, 0, true); // File last mod time
    lv.setUint16(12, 0x5421, true); // File last mod date
    lv.setUint32(14, crc, true); // CRC-32
    lv.setUint32(18, data.length, true); // Compressed size
    lv.setUint32(22, data.length, true); // Uncompressed size
    lv.setUint16(26, nameBytes.length, true); // File name length
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed to extract
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint16(10, 0, true); // Compression method: 0 (STORE)
    cv.setUint16(12, 0, true); // Last mod time
    cv.setUint16(14, 0x5421, true); // Last mod date
    cv.setUint32(16, crc, true); // CRC-32
    cv.setUint32(20, data.length, true); // Compressed size
    cv.setUint32(24, data.length, true); // Uncompressed size
    cv.setUint16(28, nameBytes.length, true); // File name length
    cv.setUint16(30, 0, true); // Extra field length
    cv.setUint16(32, 0, true); // File comment length
    cv.setUint16(34, 0, true); // Disk number start
    cv.setUint16(36, 0, true); // Internal file attributes
    cv.setUint32(38, 0, true); // External file attributes
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralDirSize = centralParts.reduce((acc, part) => acc + part.length, 0);

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // EOCD signature
  ev.setUint16(4, 0, true); // Number of this disk
  ev.setUint16(6, 0, true); // Disk where central directory starts
  ev.setUint16(8, entries.length, true); // Entries on this disk
  ev.setUint16(10, entries.length, true); // Total entries
  ev.setUint32(12, centralDirSize, true); // Size of central directory
  ev.setUint32(16, offset, true); // Offset of central directory
  ev.setUint16(20, 0, true); // Comment length

  const totalLength = offset + centralDirSize + eocd.length;
  const result = new Uint8Array(totalLength);
  let cursor = 0;

  for (const part of localParts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  result.set(eocd, cursor);

  return result;
}

function buildDocumentXml(sections: ExportSection[]): string {
  const paragraphs: string[] = [];

  for (const sec of sections) {
    if (sec.isHeader) {
      paragraphs.push(
        `<w:p>` +
          `<w:pPr><w:spacing w:before="0" w:after="60"/></w:pPr>` +
          `<w:r><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr>` +
          `<w:t xml:space="preserve">${escapeXml(sec.title)}</w:t></w:r>` +
        `</w:p>`
      );

      const headerLines = String(sec.content || "").split(/\r?\n/).filter((l) => l.trim().length > 0);
      headerLines.forEach((line, idx) => {
        const isLast = idx === headerLines.length - 1;
        paragraphs.push(
          `<w:p>` +
            `<w:pPr>` +
              (isLast
                ? `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="6" w:color="CBD5E1"/></w:pBdr>`
                : "") +
              `<w:spacing w:before="0" w:after="${isLast ? 180 : 40}"/>` +
            `</w:pPr>` +
            `<w:r><w:rPr>${idx === 0 ? "<w:b/>" : ""}<w:color w:val="${idx === 0 ? "4F46E5" : "475569"}"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>` +
            `<w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>` +
          `</w:p>`
        );
      });
      continue;
    }

    // Section heading with bottom border (ECMA-376 strict order: keepNext -> pBdr -> spacing)
    paragraphs.push(
      `<w:p>` +
        `<w:pPr>` +
          `<w:keepNext/>` +
          `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="6366F1"/></w:pBdr>` +
          `<w:spacing w:before="200" w:after="80"/>` +
        `</w:pPr>` +
        `<w:r><w:rPr><w:b/><w:color w:val="4F46E5"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>` +
        `<w:t xml:space="preserve">${escapeXml(sec.title.toUpperCase())}</w:t></w:r>` +
      `</w:p>`
    );

    const lines = String(sec.content || "").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        paragraphs.push(`<w:p><w:pPr><w:spacing w:before="0" w:after="60"/></w:pPr></w:p>`);
        continue;
      }
      paragraphs.push(
        `<w:p>` +
          `<w:pPr><w:spacing w:before="0" w:after="70" w:line="276" w:lineRule="auto"/></w:pPr>` +
          `<w:r><w:rPr><w:color w:val="1E293B"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr>` +
          `<w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>` +
        `</w:p>`
      );
    }
  }

  if (paragraphs.length === 0) {
    paragraphs.push(`<w:p/>`);
  }

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<w:body>` +
        paragraphs.join("") +
        `<w:sectPr>` +
          `<w:pgSz w:w="12240" w:h="15840"/>` +
          `<w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="720" w:footer="720" w:gutter="0"/>` +
        `</w:sectPr>` +
      `</w:body>` +
    `</w:document>`
  );
}

/**
 * Generates a genuine OOXML .docx Blob that opens cleanly in Microsoft Word,
 * LibreOffice Writer, and Google Docs without format errors.
 */
export function buildDocxBlob(sections: ExportSection[]): Blob {
  const encoder = new TextEncoder();

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
      `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `</Types>`;

  const relsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const documentRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
      `<w:docDefaults>` +
        `<w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault>` +
      `</w:docDefaults>` +
      `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>` +
    `</w:styles>`;

  const documentXml = buildDocumentXml(sections);

  const zipBytes = createZipArchive([
    { name: "[Content_Types].xml", data: encoder.encode(contentTypesXml) },
    { name: "_rels/.rels", data: encoder.encode(relsXml) },
    { name: "word/_rels/document.xml.rels", data: encoder.encode(documentRelsXml) },
    { name: "word/styles.xml", data: encoder.encode(stylesXml) },
    { name: "word/document.xml", data: encoder.encode(documentXml) },
  ]);

  const buffer = new ArrayBuffer(zipBytes.byteLength);
  new Uint8Array(buffer).set(zipBytes);

  return new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

function normalizeWinAnsiText(input: string): string {
  return String(input || "")
    .replace(/[\u2022\u25CF\u25E6\u25AA\u2043]/g, "\u0095")
    .replace(/\u2013/g, "\u0096")
    .replace(/\u2014/g, "\u0097")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2192/g, "->")
    .replace(/[\u2713\u2714]/g, "*")
    .replace(/\u00A0/g, " ")
    .replace(/\t/g, "  ");
}

function escapePdfLiteral(input: string): string {
  const normalized = normalizeWinAnsiText(input);
  let out = "";
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (code === 0x5c) {
      out += "\\\\";
    } else if (code === 0x28) {
      out += "\\(";
    } else if (code === 0x29) {
      out += "\\)";
    } else if (code >= 0x20 && code <= 0x7e) {
      out += normalized[i];
    } else if (code === 0x95 || code === 0x96 || code === 0x97 || (code >= 0xa0 && code <= 0xff)) {
      out += `\\${code.toString(8).padStart(3, "0")}`;
    } else if (code > 0xff) {
      // Skip non-WinAnsi symbols such as emojis rather than emitting broken glyphs
    }
  }
  return out;
}

function wrapPdfLines(text: string, maxChars: number): string[] {
  const cleaned = normalizeWinAnsiText(text).trimEnd();
  if (!cleaned.trim()) return [];
  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
      }
      continue;
    }

    if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        current = "";
        for (let i = 0; i < word.length; i += maxChars) {
          const chunk = word.slice(i, i + maxChars);
          if (i + maxChars >= word.length) {
            current = chunk;
          } else {
            lines.push(chunk);
          }
        }
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates a valid multi-page PDF 1.4 Blob using standard Helvetica fonts
 * so PDF downloads work directly without browser popup blockers.
 */
export function buildPdfBlob(sections: ExportSection[]): Blob {
  const PAGE_WIDTH = 612;
  const PAGE_HEIGHT = 792;
  const MARGIN_X = 48;
  const TOP_Y = PAGE_HEIGHT - 52;
  const BOTTOM_Y = 52;
  const RIGHT_X = PAGE_WIDTH - MARGIN_X;

  const pages: string[][] = [[]];
  let y = TOP_Y;

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < BOTTOM_Y) {
      pages.push([]);
      y = TOP_Y;
    }
  };

  const pushCmd = (cmd: string) => {
    pages[pages.length - 1].push(cmd);
  };

  const drawText = (
    font: "F1" | "F2",
    size: number,
    colorRgb: string,
    x: number,
    baselineY: number,
    text: string
  ) => {
    pushCmd(
      `BT /${font} ${size} Tf ${colorRgb} rg 1 0 0 1 ${x.toFixed(2)} ${baselineY.toFixed(2)} Tm (${escapePdfLiteral(
        text
      )}) Tj ET`
    );
  };

  const drawRule = (colorRgb: string, width: number, ruleY: number) => {
    pushCmd(
      `${colorRgb} RG ${width} w ${MARGIN_X.toFixed(2)} ${ruleY.toFixed(2)} m ${RIGHT_X.toFixed(2)} ${ruleY.toFixed(2)} l S`
    );
  };

  for (const sec of sections) {
    if (sec.isHeader) {
      const titleLines = wrapPdfLines(sec.title || "Candidate", 46);
      for (const line of titleLines.length > 0 ? titleLines : ["Candidate"]) {
        ensureSpace(22);
        drawText("F2", 18, "0.059 0.090 0.165", MARGIN_X, y, line);
        y -= 22;
      }

      const headerLines = String(sec.content || "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      headerLines.forEach((rawLine, idx) => {
        const wrapped = wrapPdfLines(rawLine, 92);
        wrapped.forEach((line) => {
          ensureSpace(14);
          drawText(
            idx === 0 ? "F2" : "F1",
            10,
            idx === 0 ? "0.310 0.275 0.898" : "0.278 0.333 0.412",
            MARGIN_X,
            y,
            line
          );
          y -= 14;
        });
      });

      y -= 4;
      ensureSpace(12);
      drawRule("0.796 0.835 0.882", 1, y);
      y -= 16;
      continue;
    }

    // Reserve room for heading + at least one body line
    y -= 6;
    ensureSpace(38);
    drawText("F2", 11, "0.310 0.275 0.898", MARGIN_X, y, (sec.title || "Section").toUpperCase());
    y -= 5;
    drawRule("0.388 0.400 0.945", 0.75, y);
    y -= 14;

    const rawLines = String(sec.content || "").split(/\r?\n/);
    for (const rawLine of rawLines) {
      if (!rawLine.trim()) {
        y -= 7;
        continue;
      }
      const wrapped = wrapPdfLines(rawLine, 90);
      for (const line of wrapped) {
        ensureSpace(14);
        drawText("F1", 10, "0.118 0.161 0.231", MARGIN_X, y, line);
        y -= 14;
      }
    }
  }

  // Build valid PDF 1.4 objects with exact ASCII byte offsets
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // index 0 unused (object numbers start at 1)
  let byteLength = 0;

  const appendAscii = (str: string) => {
    const bytes = encoder.encode(str);
    chunks.push(bytes);
    byteLength += bytes.length;
  };

  const pageCount = pages.length;
  const pageObjIds: number[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjIds.push(5 + i * 2);
  }

  const startObj = (id: number) => {
    offsets[id] = byteLength;
    appendAscii(`${id} 0 obj\n`);
  };

  appendAscii("%PDF-1.4\n");

  // 1: Catalog
  startObj(1);
  appendAscii("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // 2: Pages
  startObj(2);
  appendAscii(`<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>\nendobj\n`);

  // 3: Helvetica Regular
  startObj(3);
  appendAscii("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");

  // 4: Helvetica Bold
  startObj(4);
  appendAscii("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n");

  // Page & Content objects
  for (let i = 0; i < pageCount; i++) {
    const pageId = 5 + i * 2;
    const contentId = pageId + 1;
    const streamBody = `${pages[i].join("\n")}\n`;
    const streamBytes = encoder.encode(streamBody);

    startObj(pageId);
    appendAscii(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );

    startObj(contentId);
    appendAscii(`<< /Length ${streamBytes.length} >>\nstream\n`);
    chunks.push(streamBytes);
    byteLength += streamBytes.length;
    appendAscii("endstream\nendobj\n");
  }

  const totalObjs = 4 + pageCount * 2;
  const xrefStart = byteLength;
  appendAscii(`xref\n0 ${totalObjs + 1}\n`);
  appendAscii("0000000000 65535 f \r\n");
  for (let id = 1; id <= totalObjs; id++) {
    appendAscii(`${String(offsets[id]).padStart(10, "0")} 00000 n \r\n`);
  }

  appendAscii(
    `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
  );

  const out = new Uint8Array(byteLength);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }

  return new Blob([out.buffer], { type: "application/pdf" });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openResumePrintPdfWindow(title: string, sections: ExportSection[]): boolean {
  const printWin = window.open("", "_blank");
  if (!printWin) return false;

  const bodyHtml = sections
    .map((sec) =>
      sec.isHeader
        ? `<h1>${escapeHtml(sec.title)}</h1><div class="sub-header">${escapeHtml(sec.content)}</div>`
        : `<div class="section-title">${escapeHtml(sec.title)}</div><div class="section-content">${escapeHtml(sec.content)}</div>`
    )
    .join("");

  printWin.document.open();
  printWin.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 40px; color: #1e293b; max-width: 800px; margin: 0 auto; line-height: 1.6; }
    h1 { color: #0f172a; margin-bottom: 4px; font-size: 26px; font-weight: 800; }
    .sub-header { font-size: 12px; color: #64748b; margin-bottom: 24px; padding-bottom: 12px; border-bottom: 2px solid #e2e8f0; white-space: pre-wrap; }
    .section-title { font-size: 13px; font-weight: 700; color: #6366f1; text-transform: uppercase; letter-spacing: 0.06em; margin-top: 20px; margin-bottom: 6px; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; }
    .section-content { font-size: 13px; color: #334155; white-space: pre-wrap; margin-bottom: 14px; }
    @media print { body { padding: 16px; } }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`);
  printWin.document.close();

  window.setTimeout(() => {
    try {
      printWin.focus();
      printWin.print();
    } catch {}
  }, 250);

  return true;
}
