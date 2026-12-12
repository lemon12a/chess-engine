import { eq } from "drizzle-orm";
import { db, user } from "@/db/client";
import { isValidAvatarValue } from "@/lib/avatar";
import { GameError } from "@/lib/server/errors";
import { readJson, requireUser, respond } from "@/lib/server/http";
import { validateDisplayName } from "@/lib/profile";

export const dynamic = "force-dynamic";

/** Update the caller's display name and/or avatar. Body: { name?: string, image?: string | null } */
export async function PATCH(request: Request) {
  return respond(async () => {
    const sessionUser = await requireUser(request);
    const body = await readJson(request);
    const patch: { name?: string; image?: string | null } = {};

    if (body.name !== undefined) {
      const checked = validateDisplayName(body.name);
      if (!checked.ok) throw new GameError("bad_request", checked.message);
      patch.name = checked.name;
    }
    if (body.image !== undefined) {
      if (!isValidAvatarValue(body.image)) {
        throw new GameError("bad_request", "Invalid avatar.");
      }
      patch.image = body.image;
    }
    if (Object.keys(patch).length === 0) {
      throw new GameError("bad_request", "Nothing to update.");
    }

    const [row] = await db
      .update(user)
      .set(patch)
      .where(eq(user.id, sessionUser.id))
      .returning({ id: user.id, name: user.name, image: user.image });
    return { user: row };
  });
}
