export const SAMPLE_INITIAL_CSV = `Booking date;Description;Debit;Credit;Currency
2026-10-03;Wincasa Immobilien Rent October;1680.00;;CHF
2026-10-06;Coop Supermarkt Zurich HB;84.40;;CHF
2026-10-09;SBB CFF FFS Half-Fare Ticket;38.60;;CHF
2026-10-14;EWZ Electricity Monthly;112.00;;CHF
2026-10-18;Payroll Deposit;;6200.00;CHF
2026-10-21;Digitec Galaxus Electronics;249.00;;CHF
2026-10-27;Migros City Groceries;96.30;;CHF
2026-11-02;Wincasa Immobilien Rent November;1680.00;;CHF
2026-11-05;Coop Supermarkt Zurich HB;91.20;;CHF
2026-11-08;Netflix Subscription;24.90;;CHF
2026-11-12;Kaffee Zuerich Espresso;5.50;;CHF
2026-11-12;Kaffee Zuerich Espresso;5.50;;CHF
2026-11-15;SBB CFF FFS Bern Return;68.00;;CHF
2026-11-17;Esselunga Milano Groceries;52.40;;EUR
2026-11-19;Apotheke Bellevue;44.50;;CHF
`;

export const SAMPLE_OVERLAP_CSV = `Booking date;Description;Debit;Credit;Currency
2026-11-08;Netflix Subscription;24.90;;CHF
2026-11-12;Kaffee Zuerich Espresso;5.50;;CHF
2026-11-12;Kaffee Zuerich Espresso;5.50;;CHF
2026-11-15;SBB CFF FFS Bern Return;68.00;;CHF
2026-11-17;Esselunga Milano Groceries;52.40;;EUR
2026-11-19;Apotheke Bellevue;44.50;;CHF
2026-11-22;Migros City Groceries;78.90;;CHF
2026-11-25;Swisscom Mobile & Fiber;89.00;;CHF
2026-11-28;Bistro Enge Dinner;64.20;;CHF
`;

function escapePdfText(line: string): string {
  return line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** Builds a valid minimal PDF binary containing multi-line text inside a content stream. */
export function buildMinimalPdfDocument(lines: string[]): Uint8Array {
  const ops: string[] = ["BT", "/F1 10 Tf", "48 760 Td", "14 TL"];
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

  const objects: string[] = [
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
    const off = offsets[i] ?? 0;
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

/** Generates a realistic November 2026 card statement PDF for immediate local demo and testing. */
export function buildSampleStatementPdfBytes(): Uint8Array {
  return buildMinimalPdfDocument([
    "Viseca Card Statement November 2026",
    "Account Holder: PersonalHub Demo",
    "2026-11-26 Coop Supermarkt Basel CHF 54.80",
    "2026-11-27 Spotify Premium Family CHF 22.90",
    "2026-11-29 SBB Mobile App Ticket CHF 19.40",
    "2026-11-30 Hotel Krone Chur CHF 185.00",
  ]);
}
