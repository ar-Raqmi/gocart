import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import type { AppEnv } from "./app-env";
import { boot, csrf } from "./middleware";
import { admin } from "./routes/admin";
import { auth } from "./routes/auth";
import { dokumen } from "./routes/dokumen";
import { media } from "./routes/media";
import { pelulus } from "./routes/pelulus";
import { pemohon } from "./routes/pemohon";
import { serahan } from "./routes/serahan";
import { stor } from "./routes/stor";
import { problemPage } from "./ui/pages";

export const app = new Hono<AppEnv>();

app.use("*", secureHeaders());
app.route("/", media);
app.use("*", boot, csrf);
for (const module of [auth, pemohon, serahan, stor, pelulus, dokumen, admin]) app.route("/", module);

app.notFound((c) => problemPage(c, 404));
app.onError((error, c) => {
  console.error(error);
  // boot itself may have failed (e.g. database not migrated), in which case there is no copy to render with.
  return c.get("t") === undefined ? c.text("500", 500) : problemPage(c, 500);
});
