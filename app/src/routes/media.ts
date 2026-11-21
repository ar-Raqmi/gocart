import { Hono } from "hono";
import type { AppEnv } from "../app-env";

export const media = new Hono<AppEnv>();

/** Streams an R2 object with its stored content-type (keys may contain slashes, e.g. stok/STK-001.png). */
media.get("/media/:key{.+}", async (c) => {
  const object = await c.env.MEDIA.get(c.req.param("key"));
  if (!object) return c.notFound();
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
      etag: object.httpEtag,
      "x-content-type-options": "nosniff",
      // Uploaded SVGs must never run script when opened directly.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
});
