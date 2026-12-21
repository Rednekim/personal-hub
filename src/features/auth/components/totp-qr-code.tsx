"use client";

import { QRCodeSVG } from "qrcode.react";

interface TotpQrCodeProps {
  value: string;
  size?: number;
}

/** Renders the authenticator setup QR code, loaded lazily when 2FA enrollment begins. */
export function TotpQrCode({ value, size = 180 }: TotpQrCodeProps) {
  return <QRCodeSVG value={value} size={size} />;
}
