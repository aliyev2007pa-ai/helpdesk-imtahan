// Kadr kesme testi ucun kicik static server.
//
// Niye lazimdir: test sehifesi videonu `fetch` ile alir, `file://` uzerinde
// ise bu bloklanir. Hec bir asililigi yoxdur.
//
// Islemek: node scripts/kadr-kesme-testi/server.js <video.mp4> [port]
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const video = process.argv[2];
const port = Number(process.argv[3] ?? 4321);

if (!video || !fs.existsSync(video)) {
  console.error("Istifade: node scripts/kadr-kesme-testi/server.js <video.mp4> [port]");
  process.exit(1);
}

const sehife = path.join(__dirname, "index.html");

http
  .createServer((req, res) => {
    const yol = (req.url ?? "/").split("?")[0];

    if (yol === "/video.mp4") {
      const stat = fs.statSync(video);
      // Brauzer videoda Range isteyir: olmasa bezi hallarda seek islemir.
      const range = req.headers.range;
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range);
        const start = m && m[1] ? Number(m[1]) : 0;
        const end = m && m[2] ? Number(m[2]) : stat.size - 1;
        res.writeHead(206, {
          "Content-Type": "video/mp4",
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Accept-Ranges": "bytes",
          "Content-Length": end - start + 1,
        });
        fs.createReadStream(video, { start, end }).pipe(res);
        return;
      }
      res.writeHead(200, {
        "Content-Type": "video/mp4",
        "Content-Length": stat.size,
        "Accept-Ranges": "bytes",
      });
      fs.createReadStream(video).pipe(res);
      return;
    }

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(fs.readFileSync(sehife));
  })
  .listen(port, () => {
    console.log(`hazir: http://localhost:${port}  (video: ${path.basename(video)})`);
  });
