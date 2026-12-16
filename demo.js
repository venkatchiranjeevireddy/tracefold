// Bundle the production client into a single offline file for walkthroughs.
// Opening it via file:// selects the in-memory sample workspace.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const read = (path) => readFileSync(join("dist", path));
const html = read("index.html")
  .toString()
  .replace(
    /<script type="module" crossorigin src="([^"]+)"><\/script>/,
    (_, src) =>
      '<script type="module">' +
      read(src).toString().replaceAll("</script", "<\\/script") +
      "</script>",
  )
  .replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/, (_, src) => {
    const css = read(src)
      .toString()
      .replace(
        /url\((\/assets\/[^)]+\.(woff2?))\)/g,
        (_, path, type) =>
          "url(data:font/" +
          type +
          ";base64," +
          read(path).toString("base64") +
          ")",
      );
    return "<style>" + css + "</style>";
  });
if (!html.includes("<style>") || !html.includes('<script type="module">'))
  throw Error("Missing assets. Run npm run build first.");
writeFileSync("dist/Tracefold-Demo.html", html);
