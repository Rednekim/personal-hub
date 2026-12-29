import { describe, expect, it } from "vitest";

import { renderReminderEmail } from "./reminder-email-template";

describe("renderReminderEmail", () => {
  it("renders branded HTML and plain text with logo, notes, attachments, and CTA", () => {
    const { html, text } = renderReminderEmail({
      locale: "en",
      title: "Electricity bill",
      dueDate: "2026-12-22",
      alertLabel: "2 days before",
      notes: "Pay CHF 112.00\nRef 42",
      appUrl: "https://hub.example.ch/reminders?foo=bar",
      attachedFilenames: ["bill.pdf"],
      skippedFilenames: ["huge-scan.pdf"],
    });

    expect(html).toContain("#F2EBDD");
    expect(html).toContain("#F8F3E9");
    expect(html).toContain("#E52620");
    expect(html).toContain('src="https://hub.example.ch/icons/icon-192.png"');
    expect(html).toContain('href="https://hub.example.ch/reminders"');
    expect(html).toContain("Electricity bill");
    expect(html).toContain("2026-12-22");
    expect(html).toContain("Pay CHF 112.00<br />Ref 42");
    expect(html).toContain("Attached (1):");
    expect(html).toContain("bill.pdf");
    expect(html).toContain("huge-scan.pdf");

    expect(text).toContain("Reminder: Electricity bill (2 days before)");
    expect(text).toContain("Due date: 2026-12-22");
    expect(text).toContain("Attached (1): bill.pdf");
    expect(text).toContain("View in app (size limit): huge-scan.pdf");
    expect(text).toContain("Open reminders: https://hub.example.ch/reminders");
  });

  it("escapes HTML in user-provided fields and omits optional blocks when absent", () => {
    const { html, text } = renderReminderEmail({
      locale: "en",
      title: '<script>alert("x")</script>',
      dueDate: "2026-12-22",
      alertLabel: "Test alert",
      isTest: true,
      appUrl: "javascript:alert(1)",
    });

    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(html).not.toContain("javascript:alert(1)");
    expect(html).not.toContain("Open reminders");
    expect(html).not.toContain("Attached (");
    expect(text).toContain('Test alert: <script>alert("x")</script>');
  });
});
