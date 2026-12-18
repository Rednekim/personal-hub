import type { Thing, WithContext } from "schema-dts";

/** Serializes typed JSON-LD while escaping characters that can break out of script tags. */
export function serializeJsonLd<T extends Thing>(data: WithContext<T>): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

interface JsonLdProps<T extends Thing> {
  data: WithContext<T>;
}

/** Renders a server-side JSON-LD script tag from a typed schema-dts payload. */
export function JsonLd<T extends Thing>({ data }: JsonLdProps<T>) {
  return (
    <script
      type="application/ld+json"
      // oxlint-disable-next-line react/no-danger -- Output is escaped via serializeJsonLd.
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
