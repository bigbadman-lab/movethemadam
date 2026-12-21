import type { MetadataRoute } from "next";

import {
  PRODUCTION_SITE_URL,
  SOCIAL_IMAGE_PATH,
  allowSearchIndexing,
} from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  if (!allowSearchIndexing()) {
    return {
      rules: {
        userAgent: "*",
        allow: [
          SOCIAL_IMAGE_PATH,
          "/favicon.ico",
          "/favicon-32x32.png",
          "/apple-touch-icon.png",
        ],
        disallow: "/",
      },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: "/api/",
    },
    sitemap: `${PRODUCTION_SITE_URL}/sitemap.xml`,
    host: PRODUCTION_SITE_URL,
  };
}
