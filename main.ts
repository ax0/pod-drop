// @deno-types="npm:@types/express@4.17.15"
import express from "npm:express@4.18.2";

const app = express();

const siteDir = "public";

app.use("/drop", express.static(siteDir));

app.listen(8000);
