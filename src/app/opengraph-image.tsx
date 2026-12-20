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
          gap: "18px",
          fontSize: 32,
          fontWeight: 700,
          letterSpacing: "-0.03em",
        }}
      >
        <svg width="56" height="56" viewBox="0 0 512 512">
          <rect width="512" height="512" rx="112" fill="#20201E" />
          <rect x="110" y="110" width="136" height="166" rx="24" fill="#F2EBDD" />
          <rect x="144" y="165" width="68" height="56" rx="12" fill="#20201E" />
          <rect x="184" y="183" width="30" height="20" rx="10" fill="#F2EBDD" />
          <circle cx="194" cy="193" r="5" fill="#20201E" />
          <rect x="110" y="296" width="136" height="106" rx="24" fill="#F2EBDD" />
          <rect x="266" y="110" width="136" height="106" rx="24" fill="#E52620" />
          <circle cx="334" cy="147" r="14" fill="#F2EBDD" />
          <path
            d="M308 189c0-13.5 11.6-22 26-22s26 8.5 26 22a4 4 0 0 1-4 4h-44a4 4 0 0 1-4-4Z"
            fill="#F2EBDD"
          />
          <rect x="266" y="236" width="136" height="166" rx="24" fill="#F2EBDD" />
          <circle cx="334" cy="285" r="5.5" fill="#20201E" />
          <path
            d="M334 288c-14.5 0-23 10.5-23 24v12l-6.5 9.5a4 4 0 0 0 3.3 6.5h52.4a4 4 0 0 0 3.3-6.5L357 324v-12c0-13.5-8.5-24-23-24Z"
            fill="#20201E"
          />
          <path d="M324 345a10 10 0 0 0 20 0Z" fill="#20201E" />
        </svg>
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
