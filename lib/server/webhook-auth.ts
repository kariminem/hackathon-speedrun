import { timingSafeEqual } from "node:crypto";

/**
 * Webhooks are reachable by anyone who has your tunnel link. With WEBHOOK_TOKEN set, only requests
 * with "Authorization: Bearer <token>" get in. `./run.sh deepslate:assistant` sends it for you.
 */
export function webhookAllowed(req: Request): boolean {
  const token = process.env.WEBHOOK_TOKEN?.trim();
  if (!token) return true;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${token}`);
  return got.length === want.length && timingSafeEqual(got, want);
}
