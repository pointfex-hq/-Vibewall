import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/r/"],
        disallow: ["/admin", "/host/", "/screen/", "/api/", "/auth/"],
      },
    ],
  };
}
