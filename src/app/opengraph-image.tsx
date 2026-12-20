import { ImageResponse } from "next/og";

import { BentoHubIcon } from "@/components/layout/bento-hub-icon";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        height: "100%",
        width: "100%",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#F2EBDD",
        color: "#20201E",
        padding: "64px",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "18px",
          fontSize: 32,
          fontWeight: 700,
          letterSpacing: "-0.03em",
        }}
      >
        <BentoHubIcon size={56} />
        <span>PersonalHub</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        <div style={{ fontSize: 58, fontWeight: 700, lineHeight: 1.05, letterSpacing: "-0.03em" }}>
          Every expense and deadline in one calm ledger.
        </div>
        <div style={{ fontSize: 26, color: "#5C5952" }}>
          CSV &amp; PDF statement import · Multi-alert reminders
        </div>
      </div>
    </div>,
    size,
  );
}
