// Dev-only save server for the /record page (blog readings in Hye-Young's voice).
// Lives in `npm run dev` only (configureServer); the built site has none of it.
//
//   GET  /__record/takes?slug=&lang=          -> { takes: { "<key>": "<file>" } }
//   GET  /__record/take/<slug>/<lang>/<file>  -> the recorded take
//   POST /__record/take?slug=&lang=&key=&ext= body = audio blob -> saves the unit with that key
//        (key = hash of the unit's text, so a take stays with its words when units are re-split)
//   POST /__record/build?slug=&lang=&keys=&starts= -> joins the takes for `keys` in order (a longer
//        pause before each position listed in `starts`, which open sections) into
//        public/blog/<slug>/<lang>.m4a and sets `audio:` in src/content/blog/<slug>/<lang>.md.
//        Body: the units' text as JSON; written with each unit's start/end to public/blog/<slug>/<lang>.json
//        so the post marks the paragraph being read.
//   POST /__record/name?ext=                   body = audio blob -> replaces public/hi-im-hyeyoung.mp3
//        (the name pronunciation on the home page), silence trimmed and loudness-normalised
//
// Takes are kept in .recordings/ (git-ignored) so a session can resume later.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = process.cwd();
const TAKES = path.join(ROOT, '.recordings');
const SLUG = /^[a-z0-9-]+$/;
const LANG = /^(en|ko)$/;
const EXT = /^(webm|mp4|ogg)$/;
const KEY = /^[a-f0-9]{12}$/;
const GAP = 0.6; // pause between paragraphs in the joined file
const SECTION_GAP = 1.8; // pause before a new section (heading)

const readBody = async (req) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
};

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
};

async function listTakes(dir) {
  const files = await fs.readdir(dir).catch(() => []);
  const takes = {};
  for (const f of files) {
    const m = f.match(/^([a-f0-9]{12})\.(\w+)$/);
    if (m) takes[m[1]] = f;
  }
  return takes;
}

/** Set (or add) `audio:` and `audioSeconds:` inside the markdown frontmatter. */
async function setAudioField(mdPath, url, seconds) {
  const src = await fs.readFile(mdPath, 'utf8');
  const m = src.match(/^---\n([\s\S]*?)\n---/);
  if (!m) throw new Error(`no frontmatter in ${mdPath}`);
  let fm = m[1];
  for (const [key, value] of [['audio', url], ['audioSeconds', seconds]]) {
    const line = new RegExp(`^${key}:.*$`, 'm');
    fm = line.test(fm) ? fm.replace(line, `${key}: ${value}`) : `${fm}\n${key}: ${value}`;
  }
  await fs.writeFile(mdPath, src.replace(m[0], `---\n${fm}\n---`));
}

async function build(slug, lang, keys, starts, units) {
  const dir = path.join(TAKES, slug, lang);
  const found = await listTakes(dir);
  const takes = keys.map((k) => found[k]);
  const n = keys.length;
  const missing = [...Array(n).keys()].filter((i) => !takes[i]);
  if (missing.length) throw new Error(`${missing.length} paragraph(s) not recorded yet (unit ${missing.map((i) => i + 1).join(', ')})`);

  // Each take: mono 48k, then the dead air before and after her voice trimmed (keeping a breath of it),
  // so the pauses between paragraphs are the fixed GAP / SECTION_GAP, not however long she waited.
  // Trimmed to WAV first so each unit's length is known and the post can follow along as it plays.
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'blog-build-'));
  try {
    const trim = (keep) => `silenceremove=start_periods=1:start_threshold=-45dB:start_silence=${keep}`;
    const af = `aresample=48000,aformat=channel_layouts=mono,${trim(0.1)},areverse,${trim(0.15)},areverse`;
    const wavs = takes.map((_, i) => path.join(tmp, `${i}.wav`));
    await Promise.all(takes.map((t, i) => run('ffmpeg', ['-y', '-i', path.join(dir, t), '-af', af, '-c:a', 'pcm_s16le', wavs[i]])));
    const lengths = await Promise.all(wavs.map(duration));

    // Inputs: every trimmed take, then one short and one long silence, each split as often as needed.
    const args = ['-y'];
    for (const w of wavs) args.push('-i', w);
    args.push('-f', 'lavfi', '-t', String(GAP), '-i', 'anullsrc=r=48000:cl=mono');
    args.push('-f', 'lavfi', '-t', String(SECTION_GAP), '-i', 'anullsrc=r=48000:cl=mono');
    const filters = [];
    const long = [...Array(n).keys()].filter((i) => i > 0 && starts.has(i));
    const short = [...Array(n).keys()].filter((i) => i > 0 && !starts.has(i));
    if (short.length) filters.push(`[${n}:a]asplit=${short.length}${short.map((i) => `[g${i}]`).join('')}`);
    if (long.length) filters.push(`[${n + 1}:a]asplit=${long.length}${long.map((i) => `[g${i}]`).join('')}`);
    const seq = [];
    for (let i = 0; i < n; i++) seq.push(...(i > 0 ? [`[g${i}]`] : []), `[${i}:a]`);
    filters.push(`${seq.join('')}concat=n=${seq.length}:v=0:a=1,loudnorm=I=-18:TP=-1.5:LRA=11[out]`);

    const outDir = path.join(ROOT, 'public', 'blog', slug);
    await fs.mkdir(outDir, { recursive: true });
    const out = path.join(outDir, `${lang}.m4a`);
    // loudnorm works at 192 kHz internally; bring it back to 48 kHz for the file.
    args.push('-filter_complex', filters.join(';'), '-map', '[out]', '-ac', '1', '-ar', '48000', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out);
    await run('ffmpeg', args, { maxBuffer: 1 << 24 });

    // Where each unit sits in the joined file, with its text, so the post can mark the paragraph being read.
    let t = 0;
    const marks = lengths.map((len, i) => {
      if (i > 0) t += starts.has(i) ? SECTION_GAP : GAP;
      const start = t;
      t += len;
      const r = (x) => Math.round(x * 100) / 100;
      return { start: r(start), end: r(t), heading: units?.[i]?.heading ?? '', paras: units?.[i]?.paras ?? [] };
    });
    await fs.writeFile(path.join(outDir, `${lang}.json`), JSON.stringify(marks) + '\n');

    const url = `/blog/${slug}/${lang}.m4a`;
    const seconds = Math.round(await duration(out));
    await setAudioField(path.join(ROOT, 'src', 'content', 'blog', slug, `${lang}.md`), url, seconds);
    return { url, seconds, drift: Math.round((seconds - t) * 100) / 100 };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

async function duration(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  return Number(stdout);
}

export default function recorder() {
  return {
    name: 'blog-recorder',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__record', async (req, res) => {
        try {
          const url = new URL(req.url, 'http://x');
          const q = Object.fromEntries(url.searchParams);
          if (req.method === 'GET' && url.pathname.startsWith('/take/')) {
            const [, , slug, lang, file] = url.pathname.split('/');
            if (!SLUG.test(slug) || !LANG.test(lang) || !/^[a-f0-9]{12}\.\w+$/.test(file)) return send(res, 400, { error: 'bad path' });
            const buf = await fs.readFile(path.join(TAKES, slug, lang, file));
            res.setHeader('content-type', file.endsWith('.mp4') ? 'audio/mp4' : `audio/${file.split('.')[1]}`);
            res.setHeader('cache-control', 'no-store');
            return res.end(buf);
          }
          if (req.method === 'POST' && url.pathname === '/name') {
            if (!EXT.test(q.ext ?? '')) return send(res, 400, { error: 'bad ext' });
            const raw = path.join(TAKES, `name.${q.ext}`);
            await fs.mkdir(TAKES, { recursive: true });
            await fs.writeFile(raw, await readBody(req));
            // Trim silence at both ends (reverse trick for the tail), leave 0.15 s of air, normalise.
            const trim = 'silenceremove=start_periods=1:start_threshold=-45dB';
            const af = `${trim},areverse,${trim},areverse,adelay=150,apad=pad_dur=0.15,loudnorm=I=-16:TP=-1.5`;
            await run('ffmpeg', ['-y', '-i', raw, '-af', af, '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', path.join(ROOT, 'public', 'hi-im-hyeyoung.mp3')]);
            return send(res, 200, { url: '/hi-im-hyeyoung.mp3' });
          }
          if (!SLUG.test(q.slug ?? '') || !LANG.test(q.lang ?? '')) return send(res, 400, { error: 'bad slug or lang' });
          const dir = path.join(TAKES, q.slug, q.lang);

          if (req.method === 'GET' && url.pathname === '/takes') return send(res, 200, { takes: await listTakes(dir) });

          if (req.method === 'POST' && url.pathname === '/take') {
            if (!KEY.test(q.key ?? '') || !EXT.test(q.ext ?? '')) return send(res, 400, { error: 'bad key or ext' });
            await fs.mkdir(dir, { recursive: true });
            // One take per unit: a retake replaces the old one, whatever its format.
            for (const f of await fs.readdir(dir)) if (f.startsWith(`${q.key}.`)) await fs.rm(path.join(dir, f));
            const file = `${q.key}.${q.ext}`;
            await fs.writeFile(path.join(dir, file), await readBody(req));
            return send(res, 200, { file });
          }

          if (req.method === 'POST' && url.pathname === '/build') {
            const keys = (q.keys ?? '').split(',');
            if (!keys.length || !keys.every((k) => KEY.test(k))) return send(res, 400, { error: 'bad keys' });
            const starts = new Set((q.starts ?? '').split(',').filter(Boolean).map(Number));
            // Body (optional): the units' text, [{ heading, paras: [text] }], in the same order as `keys`.
            const raw = (await readBody(req)).toString();
            const units = raw ? JSON.parse(raw) : undefined;
            if (units && units.length !== keys.length) return send(res, 400, { error: 'units and keys differ in length' });
            return send(res, 200, await build(q.slug, q.lang, keys, starts, units));
          }
          send(res, 404, { error: 'not found' });
        } catch (e) {
          send(res, 500, { error: String(e.message ?? e) });
        }
      });
    },
  };
}
