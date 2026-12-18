import type { MetadataRoute } from "next";

import { env } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

  return {
    rules: [
      {
        userAgent: ["GPTBot", "ClaudeBot", "PerplexityBot", "*"],
        allow: ["/", "/privacy", "/llms.txt"],
        disallow: ["/api/", "/account", "/expenses", "/reminders"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
