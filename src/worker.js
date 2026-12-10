// Einstieg: statische Dateien liefert Cloudflare selbst aus (public/),
// alles unter /api, /ws und /medien geht an das Durable Object „Feier“.
export { Feier } from "./feier.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;
    if (p === "/ws" || p.startsWith("/api/") || p.startsWith("/medien/")) {
      const stub = env.FEIER.get(env.FEIER.idFromName("feier-2026"));
      return stub.fetch(request);
    }
    if (p === "/admin") return Response.redirect(new URL("/admin.html", url), 302);
    return new Response("Nicht gefunden", { status: 404 });
  },
};
