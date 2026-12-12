import { DurableObject } from "cloudflare:workers";
import { handle, takeSlot } from "./gateway.js";

// One object per role. No prompts, keys or individual records in storage.
export class Quota extends DurableObject {
  async take() {
    return this.ctx.storage.transaction(async (tx) => {
      const { next, ...decision } = takeSlot(await tx.get("count"), Date.now());
      if (next) await tx.put("count", next);
      return decision;
    });
  }
}
export default {
  fetch(request, env) {
    return handle(request, env);
  },
};
