const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const DB_FILE = path.join(__dirname, "data", "silent-signal.json");

const DEFAULT_DB = {
  users: [
    {
      user_id: "demo-user",
      name: "Aarav Mehta",
      baseline_samples: [],
      baseline_established: false
    }
  ],
  sessions: [],
  assessments: []
};

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

function ensureDb() {
  const dir = path.dirname(DB_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(DEFAULT_DB, null, 2));
  }
}

function readDb() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

function writeDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function average(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function standardDeviation(values) {
  if (values.length < 2) return 0;
  const mean = average(values);
  const variance = average(values.map((value) => (value - mean) ** 2));
  return Math.sqrt(variance);
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const midpoint = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[midpoint] : (sorted[midpoint - 1] + sorted[midpoint]) / 2;
}

function safeRatio(current, baseline) {
  if (!baseline) return current ? 2 : 1;
  return current / baseline;
}

function percentDelta(current, baseline) {
  if (!baseline) return current ? 100 : 0;
  return Math.abs(current - baseline) / baseline;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function extractMetrics(session) {
  const intervals = Object.values(session.keystroke_intervals || {}).flat().filter(Number.isFinite);
  const completion = Object.values(session.field_completion_times || {}).filter(Number.isFinite);
  const mouse = session.mouse_movement_data || {};
  return {
    median_key_interval: median(intervals),
    mean_key_interval: average(intervals),
    key_interval_variance: standardDeviation(intervals),
    avg_field_completion: average(completion),
    total_session_duration: Number(session.total_session_duration || 0),
    backspace_count: Number(session.backspace_count || 0),
    mouse_avg_speed: Number(mouse.average_speed || 0),
    mouse_direction_changes: Number(mouse.direction_changes || 0),
    mouse_hover_time: Number(mouse.hover_time_before_click || 0),
    mouse_linearity: Number(mouse.linearity || 0)
  };
}

function buildBaseline(samples) {
  const metrics = samples.map(extractMetrics);
  const keys = Object.keys(metrics[0] || {});
  return keys.reduce((baseline, key) => {
    baseline[key] = average(metrics.map((sample) => sample[key]));
    return baseline;
  }, {});
}

function scoreSession(session, baselineSamples) {
  if (baselineSamples.length < 2) {
    return {
      risk_score: 65,
      risk_level: "medium",
      decision: "step_up_verification",
      reasoning: ["Baseline is not established yet; requesting step-up verification for safety."],
      signals: []
    };
  }

  const baseline = buildBaseline(baselineSamples);
  const current = extractMetrics(session);
  const signals = [];
  let risk = 8;

  const rhythmDelta = percentDelta(current.median_key_interval, baseline.median_key_interval);
  const rhythmMatch = clamp(100 - rhythmDelta * 125, 0, 100);
  risk += rhythmDelta * 34;
  signals.push({
    label: "Keystroke rhythm",
    match: Math.round(rhythmMatch),
    deviation: Math.round(rhythmDelta * 100),
    detail: rhythmDelta > 0.28
      ? `Median key interval differs by ${Math.round(rhythmDelta * 100)}% from this user's baseline.`
      : "Typing cadence is close to the enrolled baseline."
  });

  const speedRatio = safeRatio(current.avg_field_completion, baseline.avg_field_completion);
  const speedDelta = Math.abs(1 - speedRatio);
  risk += speedDelta * 24;
  signals.push({
    label: "Field completion speed",
    match: Math.round(clamp(100 - speedDelta * 120, 0, 100)),
    deviation: Math.round(speedDelta * 100),
    detail: speedRatio < 0.68
      ? `Form fields were completed ${Math.round((1 - speedRatio) * 100)}% faster than usual.`
      : speedRatio > 1.42
        ? `Form fields were completed ${Math.round((speedRatio - 1) * 100)}% slower than usual.`
        : "Completion timing sits in the user's normal range."
  });

  const correctionDelta = percentDelta(current.backspace_count + 1, baseline.backspace_count + 1);
  risk += correctionDelta * 13;
  signals.push({
    label: "Corrections and hesitation",
    match: Math.round(clamp(100 - correctionDelta * 85, 0, 100)),
    deviation: Math.round(correctionDelta * 100),
    detail: current.backspace_count < baseline.backspace_count * 0.35
      ? "Correction count is unusually low; real users often make small edits on card data."
      : "Correction pattern is explainable for this account."
  });

  const durationDelta = percentDelta(current.total_session_duration, baseline.total_session_duration);
  risk += durationDelta * 18;
  signals.push({
    label: "Session duration",
    match: Math.round(clamp(100 - durationDelta * 100, 0, 100)),
    deviation: Math.round(durationDelta * 100),
    detail: durationDelta > 0.35 ? "Total checkout time is materially different from baseline." : "Total checkout time is within normal bounds."
  });

  const mouseSpeedDelta = percentDelta(current.mouse_avg_speed, baseline.mouse_avg_speed);
  const directionDelta = percentDelta(current.mouse_direction_changes + 1, baseline.mouse_direction_changes + 1);
  const linearityLift = Math.max(0, current.mouse_linearity - baseline.mouse_linearity);
  const mouseRisk = mouseSpeedDelta * 14 + directionDelta * 12 + linearityLift * 24;
  risk += mouseRisk;
  signals.push({
    label: "Mouse movement pattern",
    match: Math.round(clamp(100 - (mouseSpeedDelta + directionDelta + linearityLift) * 60, 0, 100)),
    deviation: Math.round((mouseSpeedDelta + directionDelta + linearityLift) * 50),
    detail: current.mouse_linearity > 0.82 && current.mouse_direction_changes < baseline.mouse_direction_changes * 0.55
      ? "Pointer path is unusually straight and low-friction, a common simulated-attacker signal."
      : "Pointer speed and direction changes look human for this user."
  });

  if (session.attack_simulation) {
    risk += 24;
    signals.push({
      label: "Demo attacker mode",
      match: 18,
      deviation: 82,
      detail: "Attack simulation injected fast, uniform typing and unnaturally direct mouse movement."
    });
  }

  const risk_score = Math.round(clamp(risk, 0, 100));
  const risk_level = risk_score < 30 ? "low" : risk_score <= 70 ? "medium" : "high";
  const decision = risk_level === "low" ? "approved" : risk_level === "medium" ? "step_up_verification" : "blocked";

  const flagged = signals
    .filter((signal) => signal.match < 65)
    .sort((a, b) => a.match - b.match)
    .slice(0, 2);
  const reasoning = flagged.length
    ? flagged.map((signal) => signal.detail)
    : ["Behavioral pattern matches the enrolled user closely across typing, correction, and pointer signals."];

  return { risk_score, risk_level, decision, reasoning, signals };
}

function normalizeSession(payload) {
  return {
    session_id: payload.session_id || crypto.randomUUID(),
    user_id: payload.user_id || "demo-user",
    session_type: payload.session_type || "verification",
    keystroke_intervals: payload.keystroke_intervals || {},
    field_completion_times: payload.field_completion_times || {},
    backspace_count: Number(payload.backspace_count || 0),
    mouse_movement_data: payload.mouse_movement_data || {},
    total_session_duration: Number(payload.total_session_duration || 0),
    attack_simulation: Boolean(payload.attack_simulation),
    timestamp: payload.timestamp || new Date().toISOString()
  };
}

function handleApi(req, res, pathname) {
  const db = readDb();

  if (req.method === "GET" && pathname === "/api/state") {
    return json(res, 200, db);
  }

  if (req.method === "POST" && pathname === "/api/reset") {
    writeDb(DEFAULT_DB);
    return json(res, 200, DEFAULT_DB);
  }

  if (req.method === "POST" && pathname === "/api/enroll") {
    return parseBody(req)
      .then((payload) => {
        const session = normalizeSession({ ...payload, session_type: "enrollment" });
        let user = db.users.find((item) => item.user_id === session.user_id);
        if (!user) {
          user = { user_id: session.user_id, name: payload.name || "Demo User", baseline_samples: [], baseline_established: false };
          db.users.push(user);
        }
        if (payload.name) user.name = payload.name;
        user.baseline_samples.push(session);
        user.baseline_established = user.baseline_samples.length >= 3;
        db.sessions.push(session);
        writeDb(db);
        return json(res, 200, { user, session, baseline: user.baseline_established ? buildBaseline(user.baseline_samples) : null });
      })
      .catch(() => json(res, 400, { error: "Invalid enrollment payload" }));
  }

  if (req.method === "POST" && pathname === "/api/verify") {
    return parseBody(req)
      .then((payload) => {
        const session = normalizeSession({ ...payload, session_type: "verification" });
        const user = db.users.find((item) => item.user_id === session.user_id) || db.users[0];
        const assessmentCore = scoreSession(session, user.baseline_samples || []);
        const assessment = {
          session_id: session.session_id,
          user_id: session.user_id,
          ...assessmentCore,
          timestamp: new Date().toISOString()
        };
        db.sessions.push(session);
        db.assessments.push(assessment);
        writeDb(db);
        return json(res, 200, { session, assessment, baseline: buildBaseline(user.baseline_samples || []) });
      })
      .catch(() => json(res, 400, { error: "Invalid verification payload" }));
  }

  return json(res, 404, { error: "Not found" });
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (fallbackError, fallback) => {
        if (fallbackError) {
          res.writeHead(404);
          return res.end("Not found");
        }
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return res.end(fallback);
      });
      return;
    }
    res.writeHead(200, { "content-type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream" });
    res.end(content);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith("/api/")) {
    return handleApi(req, res, url.pathname);
  }
  return serveStatic(req, res, url.pathname);
});

server.listen(PORT, () => {
  ensureDb();
  console.log(`Silent Signal running at http://localhost:${PORT}`);
});
