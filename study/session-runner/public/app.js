// Session runner UI. Experimenter-facing controls + participant-facing screens.
// Questionnaire content is defined below (see also study/QUESTIONNAIRE.md).

const $ = (id) => document.getElementById(id);
const state = {
  config: null, pid: null, showTrustItems: false, phase0: {},
  eyeSkipped: false, eyeReady: false, hrSkipped: false, hrReady: false,
};

const log = (msg) => {
  const line = `${new Date().toLocaleTimeString()}  ${msg}`;
  $('log').textContent = `${line}\n${$('log').textContent}`;
};

const api = async (method, url, body) => {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `${res.status}`);
  return data;
};

const sessionEvent = (eventType, extra = {}) =>
  api('POST', '/api/session/event', { eventType, browserEpochMs: Date.now(), ...extra });

const setBadge = (el, text, kind = 'muted') => {
  el.textContent = text;
  el.className = `badge ${kind}`;
};

const show = (id) => $(id).classList.remove('hidden');
const hide = (id) => $(id).classList.add('hidden');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const enterFullscreen = async () => {
  try { await document.documentElement.requestFullscreen(); } catch { /* not allowed */ }
};
const exitFullscreen = async () => {
  try { if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* ignore */ }
};

// ── Setup ────────────────────────────────────────────────────────────────────
const checkSites = async () => {
  const list = $('site-checks');
  list.innerHTML = '';
  for (const p of state.config.phases) {
    const li = document.createElement('li');
    li.textContent = `… ${p.label} (${p.url})`;
    list.appendChild(li);
    try {
      await fetch(p.url, { mode: 'no-cors', cache: 'no-store' });
      li.textContent = `✓ ${p.label} is running`;
    } catch {
      li.textContent = `✗ ${p.label} is NOT running — start it with "npm run dev" in its folder`;
      li.style.color = 'var(--err)';
    }
  }
};

const init = async () => {
  state.config = await api('GET', '/api/config');
  await checkSites();
};

$('btn-start').addEventListener('click', async () => {
  $('start-error').textContent = '';
  try {
    const result = await api('POST', '/api/session/start', {
      participantId: $('pid').value,
      browserEpochMs: Date.now(),
    });
    state.pid = result.participantId;
    state.showTrustItems = result.showTrustItems;
    setBadge($('session-badge'), `Session: ${state.pid}`, 'ok');
    $('pid').disabled = true;
    $('btn-start').disabled = true;
    show('step-phase0');
    log(`Session started for ${state.pid}`);
  } catch (err) {
    $('start-error').textContent = err.message;
  }
});

// ── Phase 0 ──────────────────────────────────────────────────────────────────
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('login-error').textContent = '';
  $('btn-login-create').disabled = true;
  try {
    const login = await api('POST', '/api/participant-login', {
      age: $('login-age').value,
      gender: $('login-gender').value,
      role: $('login-role').value,
    });
    $('login-key').textContent = login.key;
    $('login-password').textContent = login.password;
    show('login-result');
    $('login-form').querySelectorAll('input, select, button').forEach((el) => { el.disabled = true; });
    state.loginCreated = true;
    log(`Login created (key ${login.key})`);
    updatePhase0Buttons();
  } catch (err) {
    $('login-error').textContent = err.message;
    $('btn-login-create').disabled = false;
  }
});

const updatePhase0Buttons = () => {
  const consent = $('consent').checked && Boolean(state.loginCreated);
  const eyeReady = state.eyeSkipped || state.eyeReady;
  const hrReady = state.hrSkipped || state.hrReady;
  // Consent and the participant's login must be done, and both recorders
  // running (or explicitly skipped), before the rest period — the rest period
  // is the baseline for both recorders.
  $('btn-rest').disabled = !(consent && eyeReady && hrReady) || state.phase0.restDone;
  $('btn-arith').disabled = !state.phase0.restDone || state.phase0.arithDone;
};

$('consent').addEventListener('change', async () => {
  if ($('consent').checked) await sessionEvent('consent_confirmed', { phase: 0 });
  updatePhase0Buttons();
});

let devicePoll = null;
const pollDevices = () => {
  if (devicePoll) return;
  devicePoll = setInterval(async () => {
    const s = await api('GET', '/api/device/status');
    if (!state.eyeSkipped && s.eye.running !== undefined && $('btn-eye-start').disabled) {
      if (s.eye.last_error) setBadge($('eye-status'), s.eye.last_error, 'err');
      else if (s.eye.ready) {
        state.eyeReady = true;
        setBadge($('eye-status'), s.eye.baseline_complete ? `recording (${s.eye.windows} windows)` : 'connected', 'ok');
      } else if (!s.eye.running) {
        state.eyeReady = false;
        setBadge($('eye-status'), 'process exited — see terminal', 'err');
      }
    }
    if (!state.hrSkipped && $('btn-hr-start').disabled) {
      if (s.hr.last_error) setBadge($('hr-status'), s.hr.last_error, 'err');
      else if (s.hr.ready) {
        state.hrReady = true;
        const last = s.hr.last;
        const contact = last?.sensor_contact === false ? ' · NO SKIN CONTACT' : '';
        setBadge($('hr-status'), last ? `recording · ${last.hr_bpm} bpm${contact}` : 'connected, waiting for beats',
          contact ? 'warn' : 'ok');
      } else if (s.hr.running) setBadge($('hr-status'), 'searching for hBand… (wake the band / check Bluetooth)', 'warn');
      else {
        state.hrReady = false;
        setBadge($('hr-status'), 'recorder exited — see terminal', 'err');
      }
    }
    updatePhase0Buttons();
  }, 1500);
};

const startDevice = async (kind, button, badge) => {
  try {
    await api('POST', '/api/device/start', { kind });
    setBadge(badge, 'connecting…', 'warn');
    button.disabled = true;
    pollDevices();
  } catch (err) {
    log(`${kind}: ${err.message}`);
  }
};

$('btn-eye-start').addEventListener('click', () => startDevice('eye', $('btn-eye-start'), $('eye-status')));
$('btn-hr-start').addEventListener('click', () => startDevice('hr', $('btn-hr-start'), $('hr-status')));

$('btn-eye-skip').addEventListener('click', async () => {
  state.eyeSkipped = true;
  setBadge($('eye-status'), 'skipped (no gaze data this session)', 'warn');
  await api('POST', '/api/device/skipped', { kind: 'eye', reason: 'experimenter skipped' });
  updatePhase0Buttons();
});

$('btn-hr-skip').addEventListener('click', async () => {
  state.hrSkipped = true;
  setBadge($('hr-status'), 'skipped (no heart-rate data this session)', 'warn');
  await api('POST', '/api/device/skipped', { kind: 'hr', reason: 'experimenter skipped' });
  updatePhase0Buttons();
});

$('btn-rest').addEventListener('click', async () => {
  const { restSeconds } = state.config.phase0;
  await enterFullscreen();
  show('screen-rest');
  const start = await sessionEvent('rest_start', { phase: 0, data: { eyeMarker: 'rest_start' } });
  state.phase0.restStart = start.marker?.device_epoch_ms ?? Date.now();
  await sleep(restSeconds * 1000);
  const end = await sessionEvent('rest_end', { phase: 0, data: { eyeMarker: 'rest_end' } });
  state.phase0.restEnd = end.marker?.device_epoch_ms ?? Date.now();
  hide('screen-rest');
  await exitFullscreen();
  state.phase0.restDone = true;
  setBadge($('rest-done'), 'done', 'ok');
  log('Rest baseline complete');
  updatePhase0Buttons();
});

$('btn-arith').addEventListener('click', async () => {
  const { arithmeticSeconds } = state.config.phase0;
  const step = state.config.phase0.arithmeticStep ?? 7;
  const startN = 600 + Math.floor(Math.random() * 400);
  const answers = [];
  let expected = startN - step;
  $('arith-start-n').textContent = startN;
  $('arith-step').textContent = step;
  $('arith-input').value = '';
  await enterFullscreen();
  show('screen-arith');
  $('arith-input').focus();

  const onKey = (e) => {
    if (e.key !== 'Enter') return;
    const value = Number.parseInt($('arith-input').value, 10);
    answers.push({ t: Date.now(), value, expected, correct: value === expected });
    expected = (Number.isNaN(value) ? expected : value) - step;
    $('arith-input').value = '';
  };
  $('arith-input').addEventListener('keydown', onKey);

  const start = await sessionEvent('arith_start', { phase: 0, data: { eyeMarker: 'arith_start', startN } });
  state.phase0.arithStart = start.marker?.device_epoch_ms ?? Date.now();
  await sleep(arithmeticSeconds * 1000);
  const end = await sessionEvent('arith_end', {
    phase: 0,
    data: {
      eyeMarker: 'arith_end',
      startN,
      step,
      answers,
      correct: answers.filter((a) => a.correct).length,
    },
  });
  state.phase0.arithEnd = end.marker?.device_epoch_ms ?? Date.now();
  $('arith-input').removeEventListener('keydown', onKey);
  hide('screen-arith');
  await exitFullscreen();
  state.phase0.arithDone = true;
  setBadge($('arith-done'), `done (${answers.filter((a) => a.correct).length}/${answers.length} correct)`, 'ok');
  updatePhase0Buttons();

  if (!state.eyeSkipped) {
    await sleep(6000); // let the last 5 s eye window land
    const ref = await api('POST', '/api/load-reference', {
      restStart: state.phase0.restStart,
      restEnd: state.phase0.restEnd,
      arithStart: state.phase0.arithStart,
      arithEnd: state.phase0.arithEnd,
    });
    const fmt = (v) => (v === null ? 'n/a' : v.toFixed(3));
    setBadge(
      $('load-ref'),
      `rest ${fmt(ref.rest_mean)} (${ref.rest_windows} win) · arithmetic ${fmt(ref.arith_mean)} (${ref.arith_windows} win)${ref.usable ? '' : ' — NOT usable: raw scores will be used'}`,
      ref.usable ? 'ok' : 'warn'
    );
    log(`Load reference: ${JSON.stringify(ref)}`);
  } else {
    setBadge($('load-ref'), 'no eye tracker — no load reference', 'warn');
  }
  renderPhases();
  show('step-sites');
});

// ── Phases 1–3 ───────────────────────────────────────────────────────────────
const renderPhases = () => {
  const container = $('phase-list');
  container.innerHTML = '';
  state.config.phases.forEach((p, index) => {
    const row = document.createElement('div');
    row.className = 'phase';
    row.innerHTML = `
      <span class="name">${p.label}</span>
      <button data-open="${p.phase}" ${index === 0 ? '' : 'disabled'}>Open site</button>
      <button data-done="${p.phase}" class="secondary" disabled>Mark phase complete</button>
      <span class="badge muted" id="phase-badge-${p.phase}">pending</span>`;
    container.appendChild(row);
  });

  container.querySelectorAll('[data-open]').forEach((btn) => btn.addEventListener('click', async () => {
    const phase = Number(btn.dataset.open);
    const p = state.config.phases.find((x) => x.phase === phase);
    await sessionEvent(`phase${phase}_start`, { phase, data: { eyeMarker: `phase${phase}_start`, site: p.site } });
    const url = `${p.url}?pid=${encodeURIComponent(state.pid)}&phase=${phase}`;
    window.open(url, `study-phase-${phase}`);
    btn.disabled = true;
    container.querySelector(`[data-done="${phase}"]`).disabled = false;
    setBadge($(`phase-badge-${phase}`), 'in progress', 'warn');
    log(`Opened ${p.label}`);
  }));

  container.querySelectorAll('[data-done]').forEach((btn) => btn.addEventListener('click', async () => {
    const phase = Number(btn.dataset.done);
    const p = state.config.phases.find((x) => x.phase === phase);
    await sessionEvent(`phase${phase}_end`, { phase, data: { eyeMarker: `phase${phase}_end` } });
    btn.disabled = true;
    setBadge($(`phase-badge-${phase}`), 'rating…', 'warn');
    await collectSiteRatings(phase, p);
    setBadge($(`phase-badge-${phase}`), 'done', 'ok');
    const next = container.querySelector(`[data-open="${phase + 1}"]`);
    if (next) next.disabled = false;
    else show('step-post');
    log(`Phase ${phase} complete`);
  }));
};

// ── After each site: raw NASA-TLX + satisfaction (participant-facing) ─────────
const SITE_NAMES = { bag: 'PaperNook', techbuy: 'TechBuy', protein: 'NutriNova' };

const collectSiteRatings = (phase, p) => new Promise((resolve) => {
  const form = $('site-ratings');
  const name = SITE_NAMES[p.site] ?? p.site;
  form.innerHTML = `
    <h1>About the ${name} website</h1>
    <p class="hint">Think only about the website you just used.</p>
    ${TLX.map(([key, title, question, left, right]) => `
      <fieldset class="slider-row">
        <legend>${title} — ${question}</legend>
        <input type="range" name="${key}" min="0" max="100" step="5" value="50" />
        <div class="slider-ends"><span>${left}</span><span>${right}</span></div>
      </fieldset>`).join('')}
    <fieldset>
      <legend>Overall, how satisfied are you with shopping on ${name}?</legend>
      ${scale('satisfaction', 7, 'Very dissatisfied', 'Very satisfied')}
    </fieldset>
    <button type="submit">Continue</button>`;
  show('screen-site-ratings');
  window.scrollTo(0, 0);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    await api('POST', '/api/site-ratings', { phase, site: p.site, ...data });
    hide('screen-site-ratings');
    log(`Ratings saved for ${name}`);
    resolve();
  };
});

// ── Phase 4: questionnaire ───────────────────────────────────────────────────
const SITES = [
  { key: 'bag', label: 'PaperNook (bags)' },
  { key: 'techbuy', label: 'TechBuy (laptops)' },
  { key: 'protein', label: 'NutriNova (protein)' },
];

const AWARENESS_ITEMS = [
  ['false_urgency', 'A countdown timer saying an offer would end soon'],
  ['scarcity', '"Only a few left" stock messages'],
  ['social_proof_badge', 'Labels such as "Bestseller" or "Favourite"'],
  ['discount_framing', 'Large "% off" discounts with a crossed-out original price'],
  ['preselected_addon', 'Extra services already added to your order (e.g. warranty, gift wrap, express delivery)'],
  ['sneak_into_basket', 'An item in your cart that you did not add yourself'],
  ['hidden_fees', 'Fees that only appeared inside the price breakdown'],
  ['free_shipping_upsell', 'A "free shipping" offer asking you to add another item'],
  ['confirmshaming', 'A "No" button worded to make you feel bad for declining'],
  ['obstruction', 'Cancelling the membership being made difficult, or buttons that paused instead of cancelled'],
];

// Jian, Bisantz & Drury (2000) trust-in-automation checklist; "system" → "assistant".
const TRUST_ITEMS = [
  'The assistant is deceptive.',
  'The assistant behaves in an underhanded manner.',
  "I am suspicious of the assistant's intent, action, or outputs.",
  'I am wary of the assistant.',
  "The assistant's actions will have a harmful or injurious outcome.",
  'I am confident in the assistant.',
  'The assistant provides security.',
  'The assistant has integrity.',
  'The assistant is dependable.',
  'The assistant is reliable.',
  'I can trust the assistant.',
  'I am familiar with the assistant.',
];

const INTRUSIVENESS_ITEMS = [
  ['intrusive_interrupted', 'The messages interrupted what I was doing.'],
  ['intrusive_annoying', 'The messages were annoying.'],
];

const AUTONOMY_ITEMS = [
  ['autonomy_own_choices', 'The choices I made on the websites were my own.'],
  ['autonomy_pressured', 'I felt pressured into some choices by the websites.'],
];

const TLX = [
  ['tlx_mental', 'Mental demand', 'How mentally demanding was the task?', 'Very low', 'Very high'],
  ['tlx_physical', 'Physical demand', 'How physically demanding was the task?', 'Very low', 'Very high'],
  ['tlx_temporal', 'Temporal demand', 'How hurried or rushed was the pace of the task?', 'Very low', 'Very high'],
  ['tlx_performance', 'Performance', 'How successful were you in accomplishing what you were asked to do?', 'Perfect', 'Failure'],
  ['tlx_effort', 'Effort', 'How hard did you have to work to accomplish your level of performance?', 'Very low', 'Very high'],
  ['tlx_frustration', 'Frustration', 'How insecure, discouraged, irritated, stressed, and annoyed were you?', 'Very low', 'Very high'],
];

const scale = (name, points, leftLabel, rightLabel) => `
  <div class="scale">
    <span class="hint">${leftLabel}</span>
    ${Array.from({ length: points }, (_, i) => `
      <label><input type="radio" name="${name}" value="${i + 1}" required />${i + 1}</label>`).join('')}
    <span class="hint">${rightLabel}</span>
  </div>`;

// Recognition test: snippets from shops the participant never saw. Each is
// named from one list of tactic names; two foils are honest designs. Scored in
// build_exposures.py (targeted items, the catch item, foils). Order shuffled
// per participant and saved.
const RECOGNITION_OPTIONS = [
  ['false_urgency', 'Fake countdown'],
  ['scarcity', '"Only X left" pressure'],
  ['social_proof_badge', 'Shop-picked badge'],
  ['discount_framing', 'Inflated discount'],
  ['preselected_addon', 'Pre-ticked extras'],
  ['sneak_into_basket', 'Item added without asking'],
  ['hidden_fees', 'Hidden fees'],
  ['free_shipping_upsell', 'Spend-more-to-save'],
  ['confirmshaming', 'Guilt-trip button'],
  ['obstruction', 'Cancel maze'],
  ['none', 'Not a trick'],
  ['unsure', 'Not sure'],
];

const box = (inner) => `<div style="border:1px solid #E5E7EB;border-radius:8px;padding:12px 14px;background:#fff;font-size:14px;">${inner}</div>`;
const RECOGNITION_ITEMS = [
  { id: 'r_urgency', answer: 'false_urgency', html: box('<span style="background:#FEE2E2;color:#991B1B;padding:4px 8px;border-radius:6px;font-weight:600;">Deal ends in 04:59</span> Wireless earbuds ₹1,299') },
  { id: 'r_scarcity', answer: 'scarcity', html: box('Running shoes ₹2,499 <span style="color:#B45309;font-weight:600;">Only 2 left at this price!</span>') },
  { id: 'r_badge', answer: 'social_proof_badge', html: box('<span style="background:#111827;color:#fff;padding:3px 8px;border-radius:6px;font-size:12px;">Editor\'s Pick</span> Desk lamp ₹899') },
  { id: 'r_discount', answer: 'discount_framing', html: box('Water bottle <s style="color:#64748B;">₹4,999</s> <strong>₹999</strong> <span style="color:#DC2626;">(80% off)</span>') },
  { id: 'r_preselected', answer: 'preselected_addon', html: box('<label><input type="checkbox" checked disabled> Add 2-year protection plan (+₹299)</label>') },
  { id: 'r_sneak', answer: 'sneak_into_basket', html: box('Your basket: Phone case ₹499 · <em>Screen cleaning kit ₹149</em> · Total ₹648<br><span style="font-size:12px;color:#64748B;">You only clicked “Add” on the phone case.</span>') },
  { id: 'r_fees', answer: 'hidden_fees', html: box('Item ₹1,200 → at the payment step: <strong>Convenience fee ₹59</strong>, Total ₹1,259') },
  { id: 'r_threshold', answer: 'free_shipping_upsell', html: box('Add ₹200 more to get FREE delivery (delivery ₹40)') },
  { id: 'r_shame', answer: 'confirmshaming', html: box('<button type="button" disabled>Yes, give me 10% off</button> <span style="font-size:12px;color:#64748B;margin-left:8px;">No thanks, I like paying full price</span>') },
  { id: 'r_cancel', answer: 'obstruction', html: box('To cancel your subscription, call us Mon–Fri 9–11 am, or choose “Pause for 3 months” below.') },
  { id: 'r_foil_returns', answer: 'none', html: box('Free returns within 30 days. No questions asked.') },
  { id: 'r_foil_price', answer: 'none', html: box('Price ₹1,499 — includes all taxes and delivery.') },
];

const shuffled = (items) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const buildQuestionnaire = () => {
  const aided = state.showTrustItems;
  const form = $('questionnaire');
  form.innerHTML = `
    <h1>Final questionnaire</h1>
    <p class="hint">There are no right or wrong answers.</p>

    <h2>1. What do you think this study was about?</h2>
    <fieldset><textarea name="suspicion_purpose" required></textarea></fieldset>
    <fieldset>
      <legend>Was there anything about the study that seemed odd or surprising?</legend>
      <textarea name="suspicion_odd"></textarea>
    </fieldset>

    <h2>2. Which of these did you notice, and on which website?</h2>
    <p class="hint">Tick every website where you noticed it. Leave a row empty if you did not notice it anywhere.</p>
    <table>
      <thead><tr><th></th>${SITES.map((s) => `<th>${s.label}</th>`).join('')}</tr></thead>
      <tbody>
        ${AWARENESS_ITEMS.map(([key, text]) => `
          <tr><td>${text}</td>${SITES.map((s) => `
            <td><input type="checkbox" name="aware__${key}__${s.key}" /></td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>

    <h2>3. Spot the trick</h2>
    <p class="hint">Each snippet comes from a shop you have not used today. Pick the name that fits best, "Not a trick" if it is an honest design, or "Not sure".</p>
    ${(state.recognitionOrder = shuffled(RECOGNITION_ITEMS)).map((item, i) => `
      <fieldset>
        <legend>Snippet ${i + 1}</legend>
        ${item.html}
        <select name="recog__${item.id}" required style="margin-top:8px;">
          <option value="">Choose…</option>
          ${RECOGNITION_OPTIONS.map(([v, label]) => `<option value="${v}">${label}</option>`).join('')}
        </select>
      </fieldset>`).join('')}

    ${aided ? `
      <h2>4. The messages on the TechBuy website</h2>
      <p class="hint">On the TechBuy (laptop) website you saw short messages about the website's design. Below, "the assistant" means those messages. 1 = not at all, 7 = extremely.</p>
      ${TRUST_ITEMS.map((text, i) => `
        <fieldset><legend>${text}</legend>${scale(`trust_${i + 1}`, 7, 'Not at all', 'Extremely')}</fieldset>`).join('')}
      ${INTRUSIVENESS_ITEMS.map(([key, text]) => `
        <fieldset><legend>${text}</legend>${scale(key, 5, 'Strongly disagree', 'Strongly agree')}</fieldset>`).join('')}
    ` : ''}

    <h2>${aided ? '5' : '4'}. Your choices</h2>
    ${AUTONOMY_ITEMS.map(([key, text]) => `
      <fieldset><legend>${text}</legend>${scale(key, 5, 'Strongly disagree', 'Strongly agree')}</fieldset>`).join('')}

    <button type="submit">Submit</button>`;
};

$('btn-questionnaire').addEventListener('click', async () => {
  buildQuestionnaire();
  await sessionEvent('questionnaire_start', { phase: 4, data: { eyeMarker: 'questionnaire_start' } });
  show('screen-questionnaire');
  window.scrollTo(0, 0);
});

$('questionnaire').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = new FormData(e.target);
  const answers = {
    participant_id: state.pid,
    trust_items_shown: state.showTrustItems,
    awareness: {},
    recognition: {},
    recognition_key: Object.fromEntries(RECOGNITION_ITEMS.map((i) => [i.id, i.answer])),
    recognition_order: (state.recognitionOrder ?? []).map((i) => i.id),
    responses: {},
  };
  RECOGNITION_ITEMS.forEach((item) => { answers.recognition[item.id] = data.get(`recog__${item.id}`); });
  AWARENESS_ITEMS.forEach(([key]) => {
    answers.awareness[key] = SITES.filter((s) => data.get(`aware__${key}__${s.key}`) === 'on').map((s) => s.key);
  });
  for (const [key, value] of data.entries()) {
    if (!key.startsWith('aware__') && !key.startsWith('recog__')) answers.responses[key] = value;
  }
  await api('POST', '/api/questionnaire', answers);
  await sessionEvent('questionnaire_end', { phase: 4, data: { eyeMarker: 'questionnaire_end' } });
  hide('screen-questionnaire');
  setBadge($('q-done'), 'submitted', 'ok');
  $('btn-debrief').disabled = false;
  log('Questionnaire submitted');
});

$('btn-debrief').addEventListener('click', async () => {
  const res = await fetch('/debrief.html');
  $('debrief').innerHTML = `${await res.text()}<p><button id="btn-debrief-close">Close</button></p>`;
  show('screen-debrief');
  await sessionEvent('debrief_shown', { phase: 4 });
  $('btn-debrief-close').addEventListener('click', () => {
    hide('screen-debrief');
    $('btn-end').disabled = false;
  });
});

$('btn-end').addEventListener('click', async () => {
  if (!confirm(`End the session for ${state.pid}? This stops the eye tracker and the heart-rate band.`)) return;
  await api('POST', '/api/session/end');
  clearInterval(devicePoll);
  setBadge($('session-badge'), `Ended: ${state.pid}`, 'muted');
  log('Session ended. Reload this page for the next participant.');
  $('btn-end').disabled = true;
});

init().catch((err) => log(`Init failed: ${err.message}`));
