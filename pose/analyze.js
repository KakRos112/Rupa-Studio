const { execFile } = require("node:child_process");
const exec = require("node:util").promisify(execFile);
const path = require("node:path");
const sharp = require("sharp");

async function media(binary, args, signal) {
  const { stdout } = await exec(binary, ["-v", "error", ...args], {
    encoding: "buffer",
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
    timeout: 180000,
    signal,
  });
  return stdout;
}

// Positive changes in bass and broadband energy, measured every 10 ms.
function rhythm(bytes, cuts, offset = 0) {
  const onset = [];
  let bass = 0,
    lastLow = 0,
    lastHigh = 0;
  for (let i = 0; i + 160 <= bytes.length; i += 160) {
    let low = 0,
      high = 0;
    for (let j = i; j < i + 160; j += 2) {
      const x = bytes.readInt16LE(j) / 32768;
      bass += 0.12 * (x - bass);
      low += bass * bass;
      high += (x - bass) ** 2;
    }
    const a = Math.log1p(low * 100),
      b = Math.log1p(high * 100);
    onset.push(Math.max(0, a - lastLow) + Math.max(0, b - lastHigh));
    lastLow = a;
    lastHigh = b;
  }
  const unknown = { audio: true, bpm: null };
  if (onset.length < 300) return unknown;
  const mean = onset.reduce((a, b) => a + b, 0) / onset.length;
  const pulse = onset.map((v) => Math.max(0, v - mean));
  let best = 0,
    period = 0;
  for (let lag = 33; lag <= 100; lag++) {
    let sum = 0,
      norm = 0;
    for (let i = lag + 1; i < pulse.length - 1; i++) {
      sum +=
        pulse[i] *
        Math.max(pulse[i - lag], pulse[i - lag - 1], pulse[i - lag + 1]);
      norm += pulse[i] ** 2;
    }
    const score = sum / (norm || 1);
    if (score > best) {
      best = score;
      period = lag;
    }
  }
  if (best < 0.26 || mean < 0.002) return unknown;
  // Refine the beat interval and phase against the full onset envelope.
  let strength = 0,
    phase = 0,
    step = period;
  for (let k = -15; k <= 15; k++) {
    const interval = period + k / 10;
    for (let p = 0; p < interval; p++) {
      let sum = 0;
      for (let t = p; t < pulse.length; t += interval) {
        const i = Math.round(t);
        sum += Math.max(...pulse.slice(Math.max(0, i - 2), i + 3));
      }
      if (sum * interval > strength) {
        strength = sum * interval;
        phase = p;
        step = interval;
      }
    }
  }
  if (strength / onset.length < mean * 3) return unknown;
  const beats = [];
  for (let t = phase; t < onset.length; t += step) beats.push(t / 100 + offset);
  const deltas = cuts.map((c) =>
    Math.round(1000 * Math.min(...beats.map((t) => Math.abs(t - c)))),
  );
  return {
    audio: true,
    bpm: Math.round(6000 / step),
    aligned: deltas.filter((d) => d <= 80).length,
    deltas,
    beats: beats.map((v) => +v.toFixed(3)),
  };
}

async function analyze(folder, signal, progress) {
  const source = path.join(folder, require("node:fs").readdirSync(folder).find(name => name.startsWith("source.")));
  const input = [
    "-protocol_whitelist",
    "file,pipe",
    "-format_whitelist",
    "mov,matroska,webm,avi",
    "-i",
    source,
  ];
  const probe = JSON.parse(
    await media(
      "ffprobe",
      [
        ...input,
        "-show_entries",
        "format=duration:stream=codec_type,width,height,start_time,duration,avg_frame_rate",
        "-of",
        "json",
      ],
      signal,
    ),
  );
  const video = probe.streams.find((s) => s.codec_type === "video");
  const audio = probe.streams.find((s) => s.codec_type === "audio");
  const duration = Number(video?.duration || probe.format.duration);
  if (
    !video ||
    !(duration > 0 && duration <= 120) ||
    video.width * video.height > 9000000
  )
    throw Error("Gunakan video maksimal 120 detik dan resolusi hingga 4K.");
  const ff = (args) =>
    media("ffmpeg", ["-nostdin", "-y", ...input, ...args], signal);
  progress("Memeriksa perubahan setiap frame");
  const output = await ff([
    "-vf",
    "select='gte(scene,0)',metadata=print:file=-",
    "-an",
    "-f",
    "null",
    "-",
  ]);
  const frames = Array.from(
    output.toString().matchAll(/pts_time:(\S+)\s+lavfi.scene_score=(\S+)/g),
    (m) => ({ t: +m[1], score: +m[2] }),
  );
  if (!frames.length) throw Error("Frame video tidak terbaca.");
  const start = frames[0].t;
  const cuts = [];
  for (const [i, f] of frames.entries()) {
    f.t -= start;
    if (
      f.score >= 0.06 &&
      f.t > 0.08 &&
      duration - f.t > 0.08 &&
      i - (cuts.at(-1) ?? -2) > 1
    )
      cuts.push(i);
  }
  const times = cuts.map((i) => +frames[i].t.toFixed(3));
  progress("Mengukur ketukan audio dan jarak ke cut");
  const sound = audio
    ? rhythm(
        await ff([
          "-vn",
          "-ac",
          "1",
          "-ar",
          "8000",
          "-t",
          String(duration),
          "-f",
          "s16le",
          "-",
        ]),
        times,
        Number(audio.start_time || 0) - Number(video.start_time || 0),
      )
    : { audio: false };
  progress("Menyiapkan video dan urutan pose");
  await ff([
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    "-t",
    String(duration),
    "-vf",
    "scale=720:720:force_original_aspect_ratio=decrease:force_divisible_by=2",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "21",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-movflags",
    "+faststart",
    path.join(folder, "preview.mp4"),
  ]);
  const bounds = [0, ...cuts, frames.length];
  const segments = [];
  for (let i = 1; i < bounds.length; i++) {
    const a = bounds[i - 1],
      b = bounds[i],
      span = (frames[b]?.t ?? duration) - frames[a].t;
    const parts = Math.max(1, Math.min(b - a, Math.ceil(span / 1.5)));
    for (let j = 0; j < parts; j++)
      segments.push([
        a + Math.floor((j * (b - a)) / parts),
        a + Math.floor(((j + 1) * (b - a)) / parts) - 1,
      ]);
  }
  const sample =
    segments.length <= 96
      ? segments
      : Array.from(
          { length: 96 },
          (_, i) => segments[Math.round((i * (segments.length - 1)) / 95)],
        );
  const indices = sample.flatMap(([a, b]) => [a, Math.floor((a + b) / 2), b]);
  const unique = [...new Set(indices)];
  const w = 160,
    h = 224,
    size = w * h * 3;
  const raw = await ff([
    "-an",
    "-vf",
    "select='" +
      unique.map((i) => "eq(n," + i + ")").join("+") +
      "',scale=160:224:force_original_aspect_ratio=decrease,pad=160:224:(ow-iw)/2:(oh-ih)/2",
    "-fps_mode",
    "passthrough",
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    "-",
  ]);
  if (raw.length !== unique.length * size)
    throw Error("Urutan frame tidak lengkap.");
  const sheets = [];
  for (let n = 0; n < indices.length; n += 30) {
    const layers = indices.slice(n, n + 30).map((i, j) => {
      const pos = unique.indexOf(i) * size;
      return {
        input: raw.subarray(pos, pos + size),
        raw: { width: w, height: h, channels: 3 },
        left: (j % 6) * w,
        top: Math.floor(j / 6) * h,
      };
    });
    const target = path.join(folder, "poses-" + sheets.length + ".jpg");
    await sharp({
      create: {
        width: w * 6,
        height: h * Math.ceil(layers.length / 6),
        channels: 3,
        background: "black",
      },
    })
      .composite(layers)
      .jpeg({ quality: 89 })
      .toFile(target);
    sheets.push(target);
  }
  // Keep a dense chronological view as well as the larger pose triplets.
  const stride = Math.max(1, Math.ceil(frames.length / 1000));
  const overviewCount = Math.ceil(frames.length / stride);
  await ff([
    "-an", "-vf",
    "select='not(mod(n," + stride + "))',scale=96:120:force_original_aspect_ratio=decrease,pad=96:120:(ow-iw)/2:(oh-ih)/2,tile=10x10",
    "-fps_mode", "passthrough", "-q:v", "3", path.join(folder, "frames-%03d.jpg"),
  ]);
  const detailSheets = sheets.length;
  for (let i = 1; i <= Math.ceil(overviewCount / 100); i++) {
    sheets.push(path.join(folder, "frames-" + String(i).padStart(3, "0") + ".jpg"));
  }
  return {
    sheets,
    info: {
      detailSheets, stride, overviewCount,
      width: video.width, height: video.height,
      duration: +duration.toFixed(3),
      frames: frames.length,
      cuts: times,
      sound,
      sampled: sample.map(([a, b]) => [
        +frames[a].t.toFixed(3),
        +frames[b].t.toFixed(3),
      ]),
    },
  };
}
module.exports = { analyze, rhythm };
