/* ===== PREDICTX AI — script.js ===== */
(() => {
  'use strict';

  // ---------- Config ----------
  const API_BASE = 'https://exam-score-prediction-i3xv.onrender.com';
  const PREDICT_URL = `${API_BASE}/predict`;
  const REQUEST_TIMEOUT_MS = 20000;
  const RING_C = 2 * Math.PI * 88; // matches r=88 in the meter SVG

  const PARAMS = [
    { key: 'Study_Hours_Per_Day',    label: 'Study Hours / Day', short: 'Study',      min: 0, max: 14,  step: 0.5, unit: 'h', icon: 'book-open',      def: 4 },
    { key: 'Attendance_Percentage',  label: 'Attendance',        short: 'Attendance', min: 0, max: 100, step: 1,   unit: '%', icon: 'calendar-check', def: 85 },
    { key: 'AI_Tools_Usage_Hours',   label: 'AI Tools Usage',    short: 'AI Usage',   min: 0, max: 8,   step: 0.5, unit: 'h', icon: 'bot',            def: 1.5 },
    { key: 'Sleep_Hours_Per_Night',  label: 'Sleep / Night',     short: 'Sleep',      min: 0, max: 12,  step: 0.5, unit: 'h', icon: 'moon',           def: 7 },
    { key: 'Previous_GPA',           label: 'Previous GPA',      short: 'GPA',        min: 0, max: 10,  step: 0.1, unit: '',  icon: 'graduation-cap', def: 7.5 },
  ];

  const PURPOSES = [
    { value: 'Summarization',            icon: 'file-text',       desc: 'Condense notes and papers' },
    { value: 'Concept Understanding',    icon: 'lightbulb',       desc: 'Learn and clarify topics' },
    { value: 'Direct Assignment Solving',icon: 'terminal-square', desc: 'Generate answers directly' },
    { value: 'Not Used',                 icon: 'ban',             desc: 'No AI assistance' },
  ];
  const DEFAULT_PURPOSE = 'Concept Understanding';

  const SCAN_STEPS = ['Encoding parameters', 'Transmitting to model', 'Running inference', 'Awaiting response'];

  // ---------- State ----------
  const state = { values: {}, purpose: DEFAULT_PURPOSE, loading: false };
  PARAMS.forEach(p => (state.values[p.key] = p.def));

  // ---------- Helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
  const fmt = (v, p) => (p.step < 1 ? Number(v).toFixed(p.step < 0.5 ? 1 : 1) : String(round(v, 0)));
  const icons = () => { if (window.lucide) window.lucide.createIcons(); };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Build controls ----------
  const controlsEl = $('#controls');
  const refs = {};

  PARAMS.forEach(p => {
    const wrap = document.createElement('div');
    wrap.className = 'control-item';
    wrap.innerHTML = `
      <div class="control-label"><i data-lucide="${p.icon}"></i> ${p.label}</div>
      <div class="control-row">
        <div class="live-value"><span class="lv">${fmt(p.def, p)}</span><small>${p.unit}</small></div>
        <input class="num-input" type="number" inputmode="decimal" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.def}" aria-label="${p.label} value" />
      </div>
      <input class="slider" type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.def}" aria-label="${p.label}" />
      <div class="range-meta"><span>${p.min}${p.unit}</span><span>${p.max}${p.unit}</span></div>`;
    controlsEl.appendChild(wrap);
    refs[p.key] = {
      wrap,
      lv: $('.lv', wrap),
      num: $('.num-input', wrap),
      slider: $('.slider', wrap),
    };
    setSliderFill(refs[p.key].slider);

    refs[p.key].slider.addEventListener('input', e => {
      setValue(p, parseFloat(e.target.value), 'slider');
    });
    refs[p.key].num.addEventListener('input', e => {
      const raw = e.target.value;
      setValue(p, raw === '' ? NaN : parseFloat(raw), 'number');
    });
    refs[p.key].num.addEventListener('blur', () => {
      // Snap the number field back into range once the user is done typing.
      const v = state.values[p.key];
      if (!Number.isNaN(v)) setValue(p, clamp(v, p.min, p.max), 'blur');
    });
  });

  function setSliderFill(slider) {
    const pct = ((slider.value - slider.min) / (slider.max - slider.min)) * 100;
    slider.style.setProperty('--pct', `${pct}%`);
  }

  function setValue(p, v, source) {
    const r = refs[p.key];
    if (!Number.isNaN(v)) v = round(v, 2);
    state.values[p.key] = v;
    const valid = !Number.isNaN(v) && v >= p.min && v <= p.max;
    r.wrap.classList.toggle('invalid', !valid);
    const shown = Number.isNaN(v) ? p.min : clamp(v, p.min, p.max);
    r.lv.textContent = valid ? fmt(v, p) : '--';
    if (source !== 'slider') { r.slider.value = shown; }
    if (source !== 'number') { r.num.value = Number.isNaN(v) ? '' : v; }
    setSliderFill(r.slider);
    scheduleRender();
  }

  // ---------- Purpose picker ----------
  const purposeGroup = $('#purposeGroup');
  PURPOSES.forEach(opt => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'purpose-opt';
    b.setAttribute('role', 'radio');
    b.dataset.value = opt.value;
    b.innerHTML = `<i data-lucide="${opt.icon}"></i><div><b>${opt.value}</b><span>${opt.desc}</span></div>`;
    b.addEventListener('click', () => setPurpose(opt.value));
    b.addEventListener('keydown', e => {
      const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      const i = PURPOSES.findIndex(o => o.value === state.purpose);
      const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
      const next = PURPOSES[(i + dir + PURPOSES.length) % PURPOSES.length].value;
      setPurpose(next);
      $(`[data-value="${next}"]`, purposeGroup).focus();
    });
    purposeGroup.appendChild(b);
  });

  function setPurpose(v) {
    state.purpose = v;
    purposeGroup.querySelectorAll('.purpose-opt').forEach(el => {
      const on = el.dataset.value === v;
      el.setAttribute('aria-checked', on);
      el.tabIndex = on ? 0 : -1;
    });
    $('.purpose').classList.remove('invalid');
    scheduleRender();
  }

  // ---------- Profile ----------
  const indicatorsEl = $('#indicators');
  const indRefs = {};
  PARAMS.filter(p => p.key !== 'Previous_GPA').forEach(p => {
    const d = document.createElement('div');
    d.innerHTML = `
      <div class="ind-top"><span><i data-lucide="${p.icon}"></i> ${p.label}</span><b></b></div>
      <div class="ind-bar"><i></i></div>`;
    indicatorsEl.appendChild(d);
    indRefs[p.key] = { val: $('b', d), bar: $('.ind-bar i', d) };
  });

  function renderProfile() {
    PARAMS.forEach(p => {
      const v = state.values[p.key];
      const ok = !Number.isNaN(v);
      const shown = ok ? clamp(v, p.min, p.max) : 0;
      if (p.key === 'Previous_GPA') {
        $('#gpaValue').innerHTML = `${ok ? fmt(shown, p) : '--'}<small>/10</small>`;
        return;
      }
      const r = indRefs[p.key];
      r.val.textContent = ok ? `${fmt(shown, p)}${p.unit}` : '--';
      r.bar.style.width = `${(shown / p.max) * 100}%`;
    });
    $('#profilePurpose span').textContent = state.purpose;
  }

  // ---------- Charts ----------
  const charts = {};
  function chartData() {
    const v = k => {
      const p = PARAMS.find(x => x.key === k);
      const n = state.values[k];
      return Number.isNaN(n) ? 0 : clamp(n, p.min, p.max);
    };
    const study = v('Study_Hours_Per_Day');
    const ai = v('AI_Tools_Usage_Hours');
    const sleep = v('Sleep_Hours_Per_Night');
    return {
      radarLabels: PARAMS.map(p => p.short),
      radar: PARAMS.map(p => round((v(p.key) / p.max) * 100, 1)),
      hours: [study, ai, sleep],
      day: [study, ai, sleep, Math.max(0, round(24 - study - ai - sleep, 1))],
    };
  }

  function initCharts() {
    if (!window.Chart) {
      document.querySelectorAll('.chart-wrap').forEach(w => {
        w.innerHTML = '<p class="fine">Chart.js failed to load. Check your internet connection and reload.</p>';
      });
      return;
    }
    const C = window.Chart;
    C.defaults.color = '#9aa0c8';
    C.defaults.font.family = '"Space Grotesk", system-ui, sans-serif';
    C.defaults.borderColor = 'rgba(255,255,255,.08)';
    C.defaults.plugins.legend.labels.usePointStyle = true;
    C.defaults.animation.duration = 400;

    const d = chartData();
    const tip = { backgroundColor: 'rgba(5,5,20,.95)', borderColor: 'rgba(0,240,255,.4)', borderWidth: 1, padding: 10 };

    charts.radar = new C(document.getElementById('radarChart'), {
      type: 'radar',
      data: {
        labels: d.radarLabels,
        datasets: [{
          label: '% of max', data: d.radar,
          backgroundColor: 'rgba(0,240,255,.18)', borderColor: '#00f0ff', borderWidth: 2,
          pointBackgroundColor: '#a24bff', pointBorderColor: '#fff', pointRadius: 4,
        }],
      },
      options: {
        maintainAspectRatio: false,
        scales: { r: { min: 0, max: 100, ticks: { display: false, stepSize: 25 }, grid: { color: 'rgba(255,255,255,.08)' }, angleLines: { color: 'rgba(255,255,255,.08)' }, pointLabels: { color: '#cfd4ff', font: { size: 12 } } } },
        plugins: { legend: { display: false }, tooltip: { ...tip, callbacks: { label: c => ` ${c.parsed.r}% of max` } } },
      },
    });

    charts.bar = new C(document.getElementById('barChart'), {
      type: 'bar',
      data: {
        labels: ['Study', 'AI usage', 'Sleep'],
        datasets: [{
          label: 'Hours', data: d.hours, borderRadius: 10, borderSkipped: false,
          backgroundColor: ['rgba(0,240,255,.75)', 'rgba(255,61,242,.7)', 'rgba(162,75,255,.75)'],
          borderColor: ['#00f0ff', '#ff3df2', '#a24bff'], borderWidth: 1,
        }],
      },
      options: {
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, suggestedMax: 14, ticks: { callback: v => `${v}h` } }, x: { grid: { display: false } } },
        plugins: { legend: { display: false }, tooltip: { ...tip, callbacks: { label: c => ` ${c.parsed.y} hours` } } },
      },
    });

    charts.doughnut = new C(document.getElementById('doughnutChart'), {
      type: 'doughnut',
      data: {
        labels: ['Study', 'AI usage', 'Sleep', 'Everything else'],
        datasets: [{
          data: d.day, borderWidth: 2, borderColor: '#05050f', hoverOffset: 8,
          backgroundColor: ['#00f0ff', '#ff3df2', '#a24bff', 'rgba(255,255,255,.12)'],
        }],
      },
      options: {
        maintainAspectRatio: false, cutout: '66%',
        plugins: { legend: { position: 'bottom' }, tooltip: { ...tip, callbacks: { label: c => ` ${c.parsed} h` } } },
      },
    });
  }

  function updateCharts() {
    if (!charts.radar) return;
    const d = chartData();
    charts.radar.data.datasets[0].data = d.radar;
    charts.bar.data.datasets[0].data = d.hours;
    charts.doughnut.data.datasets[0].data = d.day;
    Object.values(charts).forEach(c => c.update('none'));
  }

  // ---------- Render scheduler ----------
  let raf = 0;
  function scheduleRender() {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; renderProfile(); updateCharts(); });
  }

  // ---------- Validation ----------
  function validate() {
    const errors = [];
    PARAMS.forEach(p => {
      const v = state.values[p.key];
      const bad = Number.isNaN(v) || v < p.min || v > p.max;
      refs[p.key].wrap.classList.toggle('invalid', bad);
      if (bad) errors.push(`${p.label} must be a number between ${p.min} and ${p.max}.`);
    });
    if (!PURPOSES.some(o => o.value === state.purpose)) {
      $('.purpose').classList.add('invalid');
      errors.push('Select an AI usage purpose.');
    }
    return errors;
  }

  function buildPayload() {
    // Exact field names and types from main.py (StudentData)
    return {
      Study_Hours_Per_Day: state.values.Study_Hours_Per_Day,
      Attendance_Percentage: state.values.Attendance_Percentage,
      AI_Tools_Usage_Hours: state.values.AI_Tools_Usage_Hours,
      AI_Usage_Purpose: state.purpose,
      Sleep_Hours_Per_Night: state.values.Sleep_Hours_Per_Night,
      Previous_GPA: state.values.Previous_GPA,
    };
  }

  // ---------- Errors ----------
  const errorEl = $('#formError');
  function showError(title, detail) {
    errorEl.innerHTML = `<strong></strong><span></span>`;
    errorEl.firstChild.textContent = title;
    errorEl.lastChild.textContent = detail || '';
    errorEl.hidden = false;
  }
  function showNetworkError() {
    errorEl.innerHTML = `<strong>Cannot reach the prediction backend.</strong>
      Make sure FastAPI is running at <code>${API_BASE}</code>, for example with
      <code>uvicorn main:app --reload</code>, then try again.`;
    errorEl.hidden = false;
  }
  function clearError() { errorEl.hidden = true; errorEl.innerHTML = ''; }

  async function readApiError(res) {
    let detail = '';
    try {
      const body = await res.json();
      if (Array.isArray(body.detail)) {
        detail = body.detail.map(d => `${(d.loc || []).slice(1).join('.') || 'input'}: ${d.msg}`).join(' · ');
      } else if (typeof body.detail === 'string') {
        detail = body.detail;
      }
    } catch (_) { /* body was not JSON */ }
    if (res.status === 422) return { title: 'The backend rejected the input.', detail: detail || 'Check that every value is in range.' };
    if (res.status >= 500) return { title: `Backend error (${res.status}).`, detail: detail || 'The server failed while running the model. Check the FastAPI terminal for the traceback.' };
    return { title: `Request failed (${res.status}).`, detail };
  }

  // ---------- Loading UI ----------
  const submitBtn = $('#submitBtn');
  const scanOverlay = $('#scanOverlay');
  const scanText = $('#scanText');
  let scanTimer = 0;

  function setLoading(on) {
    state.loading = on;
    submitBtn.classList.toggle('is-loading', on);
    submitBtn.disabled = on;
    scanOverlay.hidden = !on;
    clearInterval(scanTimer);
    if (on) {
      let i = 0;
      scanText.textContent = SCAN_STEPS[0];
      scanTimer = setInterval(() => { i = Math.min(i + 1, SCAN_STEPS.length - 1); scanText.textContent = SCAN_STEPS[i]; }, 700);
    }
  }

  // ---------- Submit ----------
  $('#predictForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (state.loading) return;
    clearError();

    const errors = validate();
    if (errors.length) { showError('Please fix the highlighted inputs.', errors.join(' ')); return; }

    const payload = buildPayload();
    setLoading(true);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(PREDICT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const { title, detail } = await readApiError(res);
        showError(title, detail);
        return;
      }
      const data = await res.json();
      const score = data.predicted_Final_exam_score;
      if (typeof score !== 'number' || !Number.isFinite(score)) {
        showError('Unexpected response from the backend.', 'The field "predicted_Final_exam_score" was missing or not a number.');
        return;
      }
      setApiStatus(true);
      revealResult(score, payload);
    } catch (err) {
      if (err.name === 'AbortError') {
        showError('The request timed out.', `The backend did not respond within ${REQUEST_TIMEOUT_MS / 1000} seconds.`);
      } else {
        setApiStatus(false);
        showNetworkError();
      }
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  });

  // ---------- Result reveal ----------
  const resultsSec = $('#results');
  const meterFill = $('#meterFill');
  const scoreEl = $('#scoreValue');

  function revealResult(score, payload) {
    // Summary
    const grid = $('#summaryGrid');
    grid.innerHTML = '';
    PARAMS.forEach(p => {
      const d = document.createElement('div');
      d.className = 'sum-item';
      d.innerHTML = `<span class="label">${p.label}</span><b>${fmt(payload[p.key], p)}${p.unit}</b>`;
      grid.appendChild(d);
    });
    const dp = document.createElement('div');
    dp.className = 'sum-item wide';
    dp.innerHTML = `<span class="label">AI Usage Purpose</span><b></b>`;
    dp.lastChild.textContent = payload.AI_Usage_Purpose;
    grid.appendChild(dp);

    // Insights
    const list = $('#insightsList');
    list.innerHTML = '';
    buildInsights(payload).forEach(i => {
      const li = document.createElement('li');
      li.className = i.tone;
      li.innerHTML = `<i data-lucide="${i.icon}"></i><span></span>`;
      li.lastChild.textContent = i.text;
      list.appendChild(li);
    });

    resultsSec.hidden = false;
    // Restart pop-in animations on repeat predictions
    resultsSec.querySelectorAll('.result-pop').forEach(el => { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; });
    resultsSec.querySelectorAll('.reveal').forEach(el => el.classList.add('in'));
    icons();

    // Meter + counter (animating the real returned value)
    const pct = clamp(score / 100, 0, 1);
    meterFill.style.transition = 'none';
    meterFill.style.strokeDashoffset = RING_C;
    void meterFill.getBoundingClientRect();
    meterFill.style.transition = '';
    requestAnimationFrame(() => { meterFill.style.strokeDashoffset = RING_C * (1 - pct); });
    animateCount(scoreEl, score, reduceMotion ? 0 : 1200);

    resultsSec.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  function animateCount(el, target, duration) {
    if (!duration) { el.textContent = target.toFixed(2); return; }
    const start = performance.now();
    const tick = now => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = (target * eased).toFixed(2);
      if (t < 1) requestAnimationFrame(tick); else el.textContent = target.toFixed(2);
    };
    requestAnimationFrame(tick);
  }

  function buildInsights(p) {
    const out = [];
    const study = p.Study_Hours_Per_Day, att = p.Attendance_Percentage, ai = p.AI_Tools_Usage_Hours;
    const sleep = p.Sleep_Hours_Per_Night, gpa = p.Previous_GPA, purpose = p.AI_Usage_Purpose;

    if (study < 2) out.push({ tone: 'warn', icon: 'book-open', text: `You study ${study}h a day, which is on the low side. Even small, consistent increases tend to help retention.` });
    else if (study <= 6) out.push({ tone: 'good', icon: 'book-open', text: `${study}h of daily study is a steady, sustainable routine.` });
    else out.push({ tone: 'info', icon: 'book-open', text: `${study}h of daily study is a heavy load. Make sure breaks and sleep are protected so the effort pays off.` });

    if (att < 75) out.push({ tone: 'warn', icon: 'calendar-check', text: `Attendance of ${att}% is below 75%, a threshold many institutions treat as a minimum.` });
    else if (att >= 90) out.push({ tone: 'good', icon: 'calendar-check', text: `Attendance of ${att}% is excellent and keeps you close to the material.` });
    else out.push({ tone: 'info', icon: 'calendar-check', text: `Attendance of ${att}% is decent. Closing the gap to 90% or more would strengthen your routine.` });

    if (sleep < 6) out.push({ tone: 'warn', icon: 'moon', text: `${sleep}h of sleep is short. Most adults function best with roughly 7 to 9 hours.` });
    else if (sleep <= 9) out.push({ tone: 'good', icon: 'moon', text: `${sleep}h of sleep sits in the commonly recommended 7 to 9 hour range.` });
    else out.push({ tone: 'info', icon: 'moon', text: `${sleep}h of sleep is above the typical 7 to 9 hour range.` });

    if (purpose === 'Not Used' && ai > 0) out.push({ tone: 'info', icon: 'sparkles', text: `You set the AI purpose to "Not Used" but logged ${ai}h of AI tool usage. You may want to pick the purpose that fits best.` });
    else if (purpose !== 'Not Used' && ai === 0) out.push({ tone: 'info', icon: 'sparkles', text: `You chose "${purpose}" but set AI usage to 0 hours. Check whether these two inputs agree.` });
    else if (purpose === 'Direct Assignment Solving') out.push({ tone: 'warn', icon: 'sparkles', text: `Using AI to solve assignments directly can skip the practice that builds exam skills. Pairing it with self-testing helps.` });
    else if (purpose === 'Concept Understanding') out.push({ tone: 'good', icon: 'sparkles', text: `Using AI to understand concepts is a learning-friendly pattern.` });
    else if (purpose === 'Summarization') out.push({ tone: 'info', icon: 'sparkles', text: `Summaries save time, but actively recalling the material yourself usually sticks better.` });
    else out.push({ tone: 'info', icon: 'sparkles', text: `You are not using AI tools, so your result depends entirely on your own study habits.` });

    if (gpa >= 8) out.push({ tone: 'good', icon: 'graduation-cap', text: `A previous GPA of ${gpa} shows a strong academic base.` });
    else if (gpa < 5) out.push({ tone: 'warn', icon: 'graduation-cap', text: `A previous GPA of ${gpa} suggests room to rebuild fundamentals. Focused revision of weak topics can help.` });
    else out.push({ tone: 'info', icon: 'graduation-cap', text: `A previous GPA of ${gpa} is a solid middle ground to build on.` });

    const total = study + ai + sleep;
    if (total > 24) out.push({ tone: 'warn', icon: 'clock', text: `Study, AI usage and sleep add up to ${round(total, 1)}h, which is more than a 24-hour day. Some inputs may be overestimated.` });

    return out;
  }

  // ---------- Reset ----------
  $('#resetBtn').addEventListener('click', () => {
    resultsSec.hidden = true;
    meterFill.style.strokeDashoffset = RING_C;
    scoreEl.textContent = '0.00';
    clearError();
    document.getElementById('control').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  });

  $('#defaultsBtn').addEventListener('click', () => {
    PARAMS.forEach(p => setValue(p, p.def, 'default'));
    setPurpose(DEFAULT_PURPOSE);
    clearError();
  });

  // ---------- API status ----------
  const statusEl = $('#apiStatus');
  const statusText = $('#apiStatusText');
  function setApiStatus(online) {
    statusEl.classList.remove('checking', 'online', 'offline');
    statusEl.classList.add(online ? 'online' : 'offline');
    statusText.textContent = online ? 'API Online' : 'API Offline';
  }
  async function pingApi() {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    try {
      const res = await fetch(`${API_BASE}/`, { signal: ctrl.signal });
      setApiStatus(res.ok);
    } catch (_) {
      setApiStatus(false);
    } finally { clearTimeout(t); }
  }

  // ---------- Reveal on scroll ----------
  function initReveal() {
    const els = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return; }
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { threshold: 0.12 });
    els.forEach(e => io.observe(e));
  }

  // ---------- Particles (lightweight) ----------
  function initParticles() {
    const canvas = document.getElementById('particles');
    if (!canvas || reduceMotion) return;
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, dpr = Math.min(window.devicePixelRatio || 1, 2), parts = [], running = true;
    const LINK = 130;

    function resize() {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(60, Math.floor((w * h) / 28000));
      parts = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25,
        r: Math.random() * 1.4 + 0.6, c: Math.random() < 0.6 ? '0,240,255' : '162,75,255',
      }));
    }

    function frame() {
      if (!running) return;
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < parts.length; i++) {
        const a = parts[i];
        a.x += a.vx; a.y += a.vy;
        if (a.x < 0 || a.x > w) a.vx *= -1;
        if (a.y < 0 || a.y > h) a.vy *= -1;
        ctx.beginPath();
        ctx.fillStyle = `rgba(${a.c},.8)`;
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
        for (let j = i + 1; j < parts.length; j++) {
          const b = parts[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
          if (d2 < LINK * LINK) {
            ctx.strokeStyle = `rgba(${a.c},${(1 - Math.sqrt(d2) / LINK) * 0.18})`;
            ctx.lineWidth = 0.6;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      }
      requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener('resize', () => { clearTimeout(resize.t); resize.t = setTimeout(resize, 200); });
    document.addEventListener('visibilitychange', () => {
      running = !document.hidden;
      if (running) requestAnimationFrame(frame);
    });
    requestAnimationFrame(frame);
  }

  // ---------- Init ----------
  setPurpose(DEFAULT_PURPOSE);
  renderProfile();
  initCharts();
  icons();
  initReveal();
  initParticles();
  pingApi();
  setInterval(() => { if (!document.hidden) pingApi(); }, 20000);
})();
