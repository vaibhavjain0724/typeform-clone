import { revalidateTag } from "next/cache";

export async function POST(request: Request) {
  const secret = process.env.REVALIDATION_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let body: unknown;
  try { body = await request.json(); }
  catch { return Response.json({ error: "invalid_json" }, { status: 400 }); }
  const slug = body && typeof body === "object" && "slug" in body ? body.slug : undefined;
  if (typeof slug !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(slug)) {
    return Response.json({ error: "invalid_slug" }, { status: 400 });
  }
  revalidateTag(`form-${slug}`, { expire: 0 });
  return Response.json({ revalidated: true });
}
