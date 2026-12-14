import { DurableObject } from "cloudflare:workers";
import { handle, takeSlot } from "./gateway.js";

// A single transaction reserves both quotas before any paid request.
export class Quota extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.salt = await ctx.storage.get("salt");
      if (!this.salt) {
        this.salt = crypto.randomUUID();
        await ctx.storage.put("salt", this.salt);
      }
    });
  }
  async take(ip, check) {
    const bytes = new TextEncoder().encode(this.salt + "|" + ip);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const id = btoa(String.fromCharCode(...new Uint8Array(digest)));
    return this.ctx.storage.transaction(async (tx) => {
      const { next, ...decision } = takeSlot(
        await tx.get("entries"),
        Date.now(),
        id,
        check,
      );
      if (next) await tx.put("entries", next);
      return decision;
    });
  }
}
export default {
  fetch(request, env) {
    return handle(request, env);
  },
};
