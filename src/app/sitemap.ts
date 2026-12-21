import type { MetadataRoute } from "next";

import { PRODUCTION_SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${PRODUCTION_SITE_URL}/`,
    },
  ];
}
