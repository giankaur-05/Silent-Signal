const app = document.querySelector("#app");

const state = {
  view: "home",
  user: null,
  sessions: [],
  assessments: [],
  enrollmentCount: 0,
  baseline: null,
  lastAssessment: null,
  selectedAssessmentId: null,
  liveTimer: null,
  capture: createEmptyCapture(),
  formKey: 0
};

const FIELD_VALUES = {
  cardName: "Aarav Mehta",
  cardNumber: "4242 4242 4242 4242",
  expiry: "09/29",
  cvv: "208",
  amount: "2499"
};

function createEmptyCapture() {
  return {
    sessionId: crypto.randomUUID(),
    startedAt: 0,
    fieldStart: {},
    lastKeyAt: {},
    keystrokeIntervals: {},
    fieldCompletionTimes: {},
    backspaceCount: 0,
    mousePoints: [],
    hoverStartedAt: 0,
    hoverTimeBeforeClick: 0
  };
}

function money(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

function titleCase(value) {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function decisionText(decision) {
  return {
    approved: "Approved",
    step_up_verification: "Step-up verification",
    blocked: "Blocked"
  }[decision] || "Pending";
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "content-type": "application/json" },
    ...options
  });
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json();
}

async function loadState() {
  const data = await api("/api/state");
  state.user = data.users[0];
  state.sessions = data.sessions;
  state.assessments = data.assessments;
  state.enrollmentCount = state.user?.baseline_samples?.length || 0;
  state.selectedAssessmentId = state.assessments.at(-1)?.session_id || null;
}

function setView(view) {
  state.view = view;
  state.lastAssessment = view === "result" ? state.lastAssessment : state.lastAssessment;
  resetCapture();
  render();
}

function resetCapture() {
  state.capture = createEmptyCapture();
  state.formKey += 1;
}

function shell(content) {
  const navItems = [
    ["home", "Demo selector"],
    ["enroll", "Enroll user"],
    ["verify", "Normal verification"],
    ["attack", "Simulate attacker"],
    ["analyst", "Analyst dashboard"]
  ];

  return `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-mark">SS</div>
          <div>
            <h1>Silent Signal</h1>
            <p>Behavioral biometric fraud detection</p>
          </div>
        </div>
        <nav class="nav">
          ${navItems.map(([id, label]) => `<button class="${state.view === id ? "active" : ""}" data-view="${id}">${label}</button>`).join("")}
        </nav>
        <button class="ghost-button" data-action="reset">Reset demo data</button>
      </aside>
      <main class="main">
        <div class="topbar">
          <span class="status-pill">${state.user?.name || "Demo User"} · ${state.enrollmentCount}/3 baseline samples</span>
          <span class="status-pill">${state.user?.baseline_established ? "Baseline established" : "Enrollment needed"}</span>
        </div>
        ${content}
      </main>
    </div>
  `;
}

function homeView() {
  return shell(`
    <section class="page-head">
      <p class="eyebrow">Fintech security demo</p>
      <h2>Catch account takeover before checkout approval.</h2>
      <p class="lede">
        Silent Signal compares live typing rhythm, corrections, session timing, and pointer movement against an enrolled behavioral baseline. The pitch flow is simple: enroll once, run a normal checkout, then flip attacker mode and watch the same credentials get blocked.
      </p>
    </section>
    <section class="selector-grid">
      ${choice("enroll", "Enroll a new user", "Capture three natural checkout samples and establish the personal baseline.", "Start enrollment")}
      ${choice("verify", "Run normal verification", "Fill the checkout naturally and get a low-risk approval with explainable signals.", "Verify normally")}
      ${choice("attack", "Simulate attacker", "Inject uniform typing and direct pointer movement to produce a high-risk block.", "Launch attack demo")}
      ${choice("analyst", "Analyst dashboard", "Review every verification attempt with scores, decisions, and audit reasoning.", "Open audit trail")}
    </section>
    <section class="note">
      Production note: this prototype uses deterministic statistical heuristics so it behaves reliably on stage. At scale, the same event stream would feed a trained sequence model, such as an LSTM or graph model over keystroke and pointer sequences, with privacy controls and continuous drift monitoring.
    </section>
  `);
}

function choice(view, title, body, cta) {
  return `
    <article class="choice-card">
      <div>
        <h3>${title}</h3>
        <p>${body}</p>
      </div>
      <button class="secondary-button" data-view="${view}">${cta}</button>
    </article>
  `;
}

function enrollmentView() {
  const count = state.enrollmentCount;
  const progress = Math.min(100, (count / 3) * 100);
  const guidance = count >= 3
    ? "Baseline ready. You can still add another natural sample, or move to verification."
    : `Sample ${count + 1} of 3. Fill the checkout naturally to teach the system your rhythm.`;

  return shell(`
    <section class="page-head">
      <p class="eyebrow">Enrollment</p>
      <h2>Build ${state.user?.name || "the user"}'s behavioral baseline.</h2>
      <p class="lede">${guidance}</p>
    </section>
    <section class="form-grid">
      ${checkoutForm("enrollment", false)}
      <aside class="baseline-panel">
        <h3>Baseline progress</h3>
        <p class="muted">${count} of 3 samples captured</p>
        <div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>
        ${baselineChart()}
        <p class="fine-print">
          Captured signals include per-field keystroke intervals, completion time, corrections, pointer speed, hover delay, and direction changes.
        </p>
      </aside>
    </section>
  `);
}

function verificationView(attack = false) {
  return shell(`
    <section class="page-head">
      <p class="eyebrow">${attack ? "Attack simulation" : "Verification"}</p>
      <h2>${attack ? "Same account, unfamiliar behavior." : "Run a live checkout verification."}</h2>
      <p class="lede">
        ${attack
          ? "Attacker mode deliberately reshapes the signal into fast, uniform typing and overly direct pointer movement so judges can see the contrast live."
          : "Fill the form naturally. Silent Signal will compare this session against the enrolled baseline and explain the decision."}
      </p>
    </section>
    <section class="form-grid">
      ${checkoutForm("verification", attack)}
      <aside class="baseline-panel">
        <h3>Demo posture</h3>
        <p class="muted">${attack ? "Attacker mode is enabled. The scoring service will treat captured behavior as suspiciously consistent and unfamiliar." : "Normal mode uses your raw interaction stream and should approve behavior similar to enrollment."}</p>
        ${liveRiskPanel(attack)}
        <div class="note">
          Highest-impact pitch moment: run a normal verification, then immediately run this attacker simulation to show approved vs blocked before payment completion.
        </div>
      </aside>
    </section>
  `);
}

function liveRiskPanel(attack) {
  return `
    <div class="live-panel" data-live-panel>
      <div class="live-top">
        <span class="live-label">Live risk</span>
        <strong data-live-score>0%</strong>
      </div>
      <div class="live-meter">
        <div class="live-fill ${attack ? "bad" : "good"}" data-live-fill style="width:0%"></div>
      </div>
      <p data-live-reason>${state.user?.baseline_established ? "Start typing to compare this attempt with the baseline." : "Enroll three samples first for a confident real-time comparison."}</p>
      <div class="live-signals">
        <span data-live-typing>Typing: waiting</span>
        <span data-live-mouse>Mouse: waiting</span>
        <span data-live-duration>Duration: waiting</span>
      </div>
    </div>
  `;
}

function checkoutForm(mode, attack) {
  return `
    <section class="payment-panel" data-form-key="${state.formKey}">
      <div class="form-header">
        <div>
          <h3>${mode === "enrollment" ? "Sample checkout" : "Razorpay checkout simulation"}</h3>
          <p class="muted">${attack ? "Simulated stolen credentials transaction" : `Premium plan payment · ${money(2499)}`}</p>
        </div>
        <span class="capture-pill"><span class="pulse"></span>Capturing behavioral signal...</span>
      </div>
      <form id="checkout-form" autocomplete="off" data-mode="${mode}" data-attack="${attack}">
        <div class="fields">
          <label class="field full">Name on card
            <input name="cardName" placeholder="Aarav Mehta" value="">
          </label>
          <label class="field full">Card number
            <input name="cardNumber" inputmode="numeric" placeholder="4242 4242 4242 4242" value="">
          </label>
          <label class="field">Expiry
            <input name="expiry" placeholder="09/29" value="">
          </label>
          <label class="field">CVV
            <input name="cvv" inputmode="numeric" placeholder="208" value="">
          </label>
          <label class="field full">Amount
            <input name="amount" inputmode="numeric" placeholder="2499" value="">
          </label>
        </div>
        <div class="actions">
          <button class="${attack ? "danger-button" : "primary-button"}" type="submit">${mode === "enrollment" ? "Capture sample" : attack ? "Analyze attacker attempt" : "Analyze transaction"}</button>
          <button class="secondary-button" type="button" data-action="autofill">Stage-fill form</button>
        </div>
      </form>
    </section>
  `;
}

function baselineChart() {
  const samples = state.user?.baseline_samples || [];
  const intervals = samples.flatMap((sample) => Object.values(sample.keystroke_intervals || {}).flat());
  const values = intervals.length ? intervals.slice(-24) : [80, 120, 95, 180, 140, 110, 160, 130, 100, 150];
  const max = Math.max(...values, 1);
  return `
    <div class="baseline-chart" aria-label="Typical typing rhythm chart">
      ${values.map((value) => `<div class="baseline-bar" style="height:${Math.max(14, (value / max) * 130)}px"></div>`).join("")}
    </div>
  `;
}

function resultView() {
  const assessment = state.lastAssessment || state.assessments.at(-1);
  if (!assessment) return homeView();
  const color = assessment.risk_level === "low" ? "var(--green)" : assessment.risk_level === "medium" ? "var(--amber)" : "var(--red)";
  const summary = assessment.risk_level === "low"
    ? "The session looks like the enrolled customer. Timing and pointer behavior are close enough to approve before payment completion."
    : assessment.risk_level === "medium"
      ? "The session contains enough behavioral drift to warrant an OTP or other step-up challenge before completing payment."
      : "The session strongly diverges from the enrolled behavioral fingerprint. Silent Signal would block this payment attempt before authorization.";

  return shell(`
    <section class="page-head">
      <p class="eyebrow">Live risk scoring</p>
      <h2>${summary}</h2>
    </section>
    <section class="metric-grid">
      <article class="score-card">
        <span class="decision-pill ${assessment.risk_level}">${decisionText(assessment.decision)}</span>
        <div class="gauge" style="--risk:${assessment.risk_score}; --risk-color:${color}">
          <div class="gauge-inner">
            <div>
              <div class="score-number">${assessment.risk_score}<span>%</span></div>
              <strong>${titleCase(assessment.risk_level)} risk</strong>
            </div>
          </div>
        </div>
        <p class="summary">${assessment.reasoning.join(" ")}</p>
        <div class="actions">
          <button class="secondary-button" data-view="verify">Run normal again</button>
          <button class="danger-button" data-view="attack">Simulate attacker</button>
        </div>
      </article>
      <article class="panel">
        <h3>Behavioral signal breakdown</h3>
        <p class="muted">Match scores compare this session to the established baseline.</p>
        <div class="signal-list">
          ${(assessment.signals || []).map((signal, index) => signalRow(signal, index)).join("")}
        </div>
      </article>
    </section>
  `);
}

function signalRow(signal, index) {
  const className = signal.match >= 72 ? "good" : signal.match >= 45 ? "warn" : "bad";
  return `
    <div class="signal" style="animation-delay:${index * 110}ms">
      <div class="signal-top">
        <span class="signal-name">${signal.label}</span>
        <span class="signal-match">${signal.match}% match</span>
      </div>
      <div class="bar-track"><div class="bar-fill ${className}" style="width:${signal.match}%"></div></div>
      <p>${signal.detail}</p>
    </div>
  `;
}

function analystView() {
  const assessments = [...state.assessments].sort((a, b) => b.risk_score - a.risk_score);
  const selected = assessments.find((assessment) => assessment.session_id === state.selectedAssessmentId) || assessments[0];
  return shell(`
    <section class="page-head">
      <p class="eyebrow">Analyst view</p>
      <h2>Explainable audit trail for verification sessions.</h2>
      <p class="lede">Every decision stores the score, threshold outcome, and human-readable signal reasoning.</p>
    </section>
    <section class="analyst-grid">
      <article class="panel">
        <h3>Verification attempts</h3>
        <table>
          <thead>
            <tr><th>Time</th><th>Risk</th><th>Level</th><th>Decision</th></tr>
          </thead>
          <tbody>
            ${assessments.length ? assessments.map((assessment) => `
              <tr data-select="${assessment.session_id}">
                <td>${new Date(assessment.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</td>
                <td><strong>${assessment.risk_score}%</strong></td>
                <td><span class="risk-pill ${assessment.risk_level}">${titleCase(assessment.risk_level)}</span></td>
                <td>${decisionText(assessment.decision)}</td>
              </tr>
            `).join("") : `<tr><td colspan="4">No verification attempts yet.</td></tr>`}
          </tbody>
        </table>
      </article>
      <aside class="audit-detail">
        ${selected ? `
          <h3>Why this decision happened</h3>
          <p class="muted">Session ${selected.session_id.slice(0, 8)} · ${new Date(selected.timestamp).toLocaleString()}</p>
          <span class="decision-pill ${selected.risk_level}">${decisionText(selected.decision)} · ${selected.risk_score}% risk</span>
          <div class="stack" style="margin-top:16px">
            ${(selected.signals || []).map((signal, index) => signalRow(signal, index)).join("")}
          </div>
        ` : `
          <h3>No audit selected</h3>
          <p class="muted">Run a normal verification or attacker simulation to populate this view.</p>
        `}
      </aside>
    </section>
  `);
}

function render() {
  const views = {
    home: homeView,
    enroll: enrollmentView,
    verify: () => verificationView(false),
    attack: () => verificationView(true),
    result: resultView,
    analyst: analystView
  };
  app.innerHTML = (views[state.view] || homeView)();
  bindEvents();
}

function bindEvents() {
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view));
  });

  document.querySelectorAll("[data-select]").forEach((row) => {
    row.addEventListener("click", () => {
      state.selectedAssessmentId = row.dataset.select;
      render();
    });
  });

  document.querySelector("[data-action='reset']")?.addEventListener("click", async () => {
    await api("/api/reset", { method: "POST", body: "{}" });
    await loadState();
    state.lastAssessment = null;
    setView("home");
  });

  const form = document.querySelector("#checkout-form");
  if (!form) return;
  const panel = form.closest(".payment-panel");
  panel.addEventListener("mousemove", recordMouse);
  panel.addEventListener("mousemove", scheduleLivePreview);
  panel.addEventListener("mouseenter", () => {
    state.capture.hoverStartedAt = performance.now();
  });
  form.querySelectorAll("input").forEach((input) => {
    input.addEventListener("keydown", (event) => {
      recordKeydown(event);
      scheduleLivePreview();
    });
    input.addEventListener("focus", () => recordFieldStart(input.name));
    input.addEventListener("input", scheduleLivePreview);
    input.addEventListener("blur", () => {
      recordFieldEnd(input.name);
      scheduleLivePreview();
    });
  });
  form.querySelector("[data-action='autofill']")?.addEventListener("click", () => stageFill(form));
  form.addEventListener("submit", submitCapture);
  updateLivePreview();
}

function recordFieldStart(name) {
  if (!state.capture.startedAt) state.capture.startedAt = performance.now();
  if (!state.capture.fieldStart[name]) state.capture.fieldStart[name] = performance.now();
}

function recordFieldEnd(name) {
  const started = state.capture.fieldStart[name];
  if (started) {
    state.capture.fieldCompletionTimes[name] = performance.now() - started;
  }
}

function recordKeydown(event) {
  const now = performance.now();
  const name = event.target.name;
  recordFieldStart(name);
  if (event.key === "Backspace") state.capture.backspaceCount += 1;
  if (!state.capture.keystrokeIntervals[name]) state.capture.keystrokeIntervals[name] = [];
  if (state.capture.lastKeyAt[name]) {
    const interval = now - state.capture.lastKeyAt[name];
    if (interval > 8 && interval < 2500) state.capture.keystrokeIntervals[name].push(Math.round(interval));
  }
  state.capture.lastKeyAt[name] = now;
}

function recordMouse(event) {
  const now = performance.now();
  if (!state.capture.startedAt) state.capture.startedAt = now;
  state.capture.mousePoints.push({ x: event.clientX, y: event.clientY, t: now });
  if (state.capture.mousePoints.length > 180) state.capture.mousePoints.shift();
}

async function stageFill(form) {
  const attack = form.dataset.attack === "true";
  const fields = Array.from(form.querySelectorAll("input"));
  for (const field of fields) {
    field.focus();
    field.value = "";
    const value = FIELD_VALUES[field.name] || "";
    for (const character of value) {
      await wait(attack ? 18 : 70 + Math.random() * 120);
      recordKeydown({ target: field, key: character });
      field.value += character;
      scheduleLivePreview();
    }
    recordFieldEnd(field.name);
    if (!attack && Math.random() > 0.65) {
      state.capture.backspaceCount += 1;
    }
  }
  synthesizeMouse(attack);
  updateLivePreview();
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function synthesizeMouse(attack) {
  const now = performance.now();
  const points = [];
  const count = attack ? 12 : 48;
  for (let index = 0; index < count; index += 1) {
    const t = now + index * (attack ? 12 : 24);
    points.push({
      x: 220 + index * (attack ? 18 : 8) + (attack ? 0 : Math.sin(index) * 28),
      y: 180 + index * (attack ? 5 : 4) + (attack ? 0 : Math.cos(index * 1.4) * 20),
      t
    });
  }
  state.capture.mousePoints.push(...points);
}

function mouseMetrics(attack) {
  const points = state.capture.mousePoints;
  if (points.length < 2) {
    synthesizeMouse(attack);
  }
  const usable = state.capture.mousePoints;
  let distance = 0;
  let directionChanges = 0;
  let previousAngle = null;
  for (let index = 1; index < usable.length; index += 1) {
    const current = usable[index];
    const previous = usable[index - 1];
    const dx = current.x - previous.x;
    const dy = current.y - previous.y;
    distance += Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    if (previousAngle !== null && Math.abs(angle - previousAngle) > 0.55) directionChanges += 1;
    previousAngle = angle;
  }
  const elapsed = Math.max(1, usable.at(-1).t - usable[0].t);
  const direct = Math.hypot(usable.at(-1).x - usable[0].x, usable.at(-1).y - usable[0].y);
  return {
    average_speed: attack ? 1.9 : Number((distance / elapsed).toFixed(3)),
    direction_changes: attack ? Math.min(directionChanges, 2) : directionChanges,
    hover_time_before_click: Math.round(state.capture.hoverTimeBeforeClick || 0),
    linearity: attack ? 0.96 : Number((direct / Math.max(distance, 1)).toFixed(3))
  };
}

function finalizeCapture(form) {
  const now = performance.now();
  form.querySelectorAll("input").forEach((input) => recordFieldEnd(input.name));
  if (!state.capture.startedAt) state.capture.startedAt = now - 9000;
  state.capture.hoverTimeBeforeClick = state.capture.hoverStartedAt ? now - state.capture.hoverStartedAt : 0;
  const attack = form.dataset.attack === "true";

  if (attack) {
    Object.keys(state.capture.keystrokeIntervals).forEach((name) => {
      state.capture.keystrokeIntervals[name] = state.capture.keystrokeIntervals[name].map(() => 18 + Math.round(Math.random() * 8));
    });
    Object.keys(state.capture.fieldCompletionTimes).forEach((name) => {
      state.capture.fieldCompletionTimes[name] = Math.max(120, state.capture.fieldCompletionTimes[name] * 0.28);
    });
    state.capture.backspaceCount = 0;
  }

  return {
    session_id: state.capture.sessionId,
    user_id: state.user?.user_id || "demo-user",
    name: state.user?.name || "Aarav Mehta",
    keystroke_intervals: state.capture.keystrokeIntervals,
    field_completion_times: state.capture.fieldCompletionTimes,
    backspace_count: state.capture.backspaceCount,
    mouse_movement_data: mouseMetrics(attack),
    total_session_duration: Math.round(now - state.capture.startedAt),
    attack_simulation: attack,
    timestamp: new Date().toISOString()
  };
}

function clientAverage(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function clientMedian(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function clientDelta(current, baseline) {
  if (!baseline) return current ? 1 : 0;
  return Math.abs(current - baseline) / baseline;
}

function clientExtractMetrics(session) {
  const intervals = Object.values(session.keystroke_intervals || {}).flat().filter(Number.isFinite);
  const completion = Object.values(session.field_completion_times || {}).filter(Number.isFinite);
  const mouse = session.mouse_movement_data || {};
  return {
    median_key_interval: clientMedian(intervals),
    avg_field_completion: clientAverage(completion),
    total_session_duration: Number(session.total_session_duration || 0),
    backspace_count: Number(session.backspace_count || 0),
    mouse_avg_speed: Number(mouse.average_speed || 0),
    mouse_direction_changes: Number(mouse.direction_changes || 0),
    mouse_linearity: Number(mouse.linearity || 0)
  };
}

function clientBaseline() {
  const samples = state.user?.baseline_samples || [];
  if (!samples.length) return null;
  const metrics = samples.map(clientExtractMetrics);
  return Object.keys(metrics[0]).reduce((baseline, key) => {
    baseline[key] = clientAverage(metrics.map((item) => item[key]));
    return baseline;
  }, {});
}

function livePayload(form) {
  const now = performance.now();
  form.querySelectorAll("input").forEach((input) => {
    if (state.capture.fieldStart[input.name] && input.value.trim()) {
      state.capture.fieldCompletionTimes[input.name] = now - state.capture.fieldStart[input.name];
    }
  });
  if (!state.capture.startedAt) state.capture.startedAt = now;
  const attack = form.dataset.attack === "true";
  return {
    keystroke_intervals: state.capture.keystrokeIntervals,
    field_completion_times: state.capture.fieldCompletionTimes,
    backspace_count: attack ? 0 : state.capture.backspaceCount,
    mouse_movement_data: mouseMetrics(attack),
    total_session_duration: Math.max(1, Math.round(now - state.capture.startedAt)),
    attack_simulation: attack
  };
}

function calculateLiveRisk(form) {
  const baseline = clientBaseline();
  const payload = livePayload(form);
  const current = clientExtractMetrics(payload);
  const attack = form.dataset.attack === "true";
  const typedIntervals = Object.values(payload.keystroke_intervals || {}).flat().length;
  const filledFields = Array.from(form.querySelectorAll("input")).filter((input) => input.value.trim()).length;
  const confidence = Math.min(1, (typedIntervals / 12) * 0.65 + (filledFields / 5) * 0.35);

  if (!baseline || !state.user?.baseline_established) {
    return {
      score: Math.round(20 + confidence * 35),
      level: "medium",
      typing: "Typing: baseline needed",
      mouse: "Mouse: capturing",
      duration: "Duration: warming up",
      reason: "Live capture is active, but three enrollment samples are needed for a confident baseline comparison."
    };
  }

  const rhythmDelta = clientDelta(current.median_key_interval, baseline.median_key_interval);
  const completionDelta = clientDelta(current.avg_field_completion, baseline.avg_field_completion);
  const mouseDelta = clientDelta(current.mouse_avg_speed, baseline.mouse_avg_speed);
  const directionDelta = clientDelta(current.mouse_direction_changes + 1, baseline.mouse_direction_changes + 1);
  const durationDelta = clientDelta(current.total_session_duration, baseline.total_session_duration);
  const linearityLift = Math.max(0, current.mouse_linearity - baseline.mouse_linearity);
  let score = 8 + rhythmDelta * 28 + completionDelta * 20 + mouseDelta * 15 + directionDelta * 12 + durationDelta * 10 + linearityLift * 24;

  if (attack) score += 28;
  score = Math.round(Math.min(100, score * Math.max(0.38, confidence)));
  const level = score < 30 ? "low" : score <= 70 ? "medium" : "high";
  const typing = rhythmDelta > 0.28 ? `Typing: ${Math.round(rhythmDelta * 100)}% drift` : "Typing: close match";
  const mouse = mouseDelta + directionDelta + linearityLift > 0.7 ? "Mouse: unusual path" : "Mouse: human pattern";
  const duration = durationDelta > 0.35 ? "Duration: outside norm" : "Duration: normal";
  const reason = level === "high"
    ? "Live signals are diverging sharply from the enrolled user's rhythm and pointer pattern."
    : level === "medium"
      ? "Some live behavior is drifting; the system would keep watching or ask for step-up verification."
      : "Live behavior is matching the enrolled user's normal checkout pattern.";

  return { score, level, typing, mouse, duration, reason };
}

function scheduleLivePreview() {
  clearTimeout(state.liveTimer);
  state.liveTimer = setTimeout(updateLivePreview, 90);
}

function updateLivePreview() {
  const panel = document.querySelector("[data-live-panel]");
  const form = document.querySelector("#checkout-form");
  if (!panel || !form || form.dataset.mode !== "verification") return;

  const preview = calculateLiveRisk(form);
  const fill = panel.querySelector("[data-live-fill]");
  panel.querySelector("[data-live-score]").textContent = `${preview.score}%`;
  panel.querySelector("[data-live-reason]").textContent = preview.reason;
  panel.querySelector("[data-live-typing]").textContent = preview.typing;
  panel.querySelector("[data-live-mouse]").textContent = preview.mouse;
  panel.querySelector("[data-live-duration]").textContent = preview.duration;
  fill.style.width = `${preview.score}%`;
  fill.className = `live-fill ${preview.level === "low" ? "good" : preview.level === "medium" ? "warn" : "bad"}`;
}

async function submitCapture(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const mode = form.dataset.mode;
  const payload = finalizeCapture(form);
  const endpoint = mode === "enrollment" ? "/api/enroll" : "/api/verify";
  const data = await api(endpoint, { method: "POST", body: JSON.stringify(payload) });
  await loadState();
  if (mode === "enrollment") {
    state.baseline = data.baseline;
    resetCapture();
    render();
    return;
  }
  state.lastAssessment = data.assessment;
  state.selectedAssessmentId = data.assessment.session_id;
  state.view = "result";
  resetCapture();
  render();
}

loadState()
  .catch(() => {})
  .finally(render);
