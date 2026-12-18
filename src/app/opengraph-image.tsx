import { ImageResponse } from "next/og";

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
          gap: "16px",
          fontSize: 28,
          fontWeight: 700,
        }}
      >
        <div style={{ width: 24, height: 24, backgroundColor: "#E52620" }} />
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
