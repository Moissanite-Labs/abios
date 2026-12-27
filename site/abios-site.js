/* Interactive figures. All numbers and lines come from abios-data.js. */
(() => {
'use strict';
const D = window.ABIOS_DATA;
const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString('en-US');
const css = name => `var(--${name})`;
const CLASSES = [['i', 'IDs and hashes'], ['k', 'Field names and punctuation'], ['t', 'Written text'], ['v', 'Commands and short values']];

/* Small DOM builder: el('div', {class: 'x'}, child, 'text'). Text is never parsed as HTML. */
function el(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...kids);
  return node;
}

/* A line as a row of tokens. */
function tokenRow(line) {
  let pos = 0;
  return line.n.map((size, i) => {
    const text = line.t.slice(pos, pos += size);
    return el('span', {class: `tk ${line.c[i]}`, 'data-f': line.k[line.f[i]] || ''}, text);
  });
}
const fieldTokens = (line, name) => line.f.filter(i => line.k[i] === name).length;

function bar(name, parts, max, total, cls) {
  const track = el('div', {class: 'track', 'aria-hidden': 'true'},
    ...parts.filter(p => p[0]).map(([n, c, title]) => el('span', {class: c || '', title: title || '', style: `width:${n / max * 100}%`})));
  return el('div', {class: `bar ${cls || ''}`}, el('span', {class: 'name'}, name), track, el('b', {}, fmt(total)));
}

/* ---------- Session player ---------- */
if ($('player')) {
  const S = D.session, C = D.curves.lifecycle_40;
  const range = $('p-range'), strip = $('p-strip'), play = $('p-play'), player = $('player');
  const tall = Math.max(...S.map(m => m.json.n.length));
  const max = C.json[S.length - 1];
  let pinned = '', timer = 0, fresh = true;

  strip.append(...S.map(m => el('span', {},
    el('i', {style: `height:${m.json.n.length / tall * 100}%`}),
    el('i', {style: `height:${m.wire.n.length / tall * 100}%`}))));

  function highlight(name) {
    const m = S[range.value - 1];
    player.querySelectorAll('.wire').forEach(w => w.classList.toggle('picking', !!name));
    player.querySelectorAll('.tk').forEach(t => t.classList.toggle('hit', !!name && t.dataset.f === name));
    $('p-fields').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.textContent === name));
    if (!name) {
      $('p-readout').textContent = 'Pick a field, or point at any token, to find the same data in both lines.';
      return;
    }
    const j = fieldTokens(m.json, name), w = fieldTokens(m.wire, name);
    const count = n => n ? `${n} token${n === 1 ? '' : 's'}` : 'not sent';
    $('p-readout').textContent = `${name}: ${count(j)} in JSON, ${count(w)} in ABIOS.`;
  }

  function show() {
    const n = +range.value, m = S[n - 1], json = C.json[n - 1], abios = C.abios[n - 1];
    [...strip.children].forEach((c, i) => { c.className = i === n - 1 ? 'past now' : i < n ? 'past' : ''; });
    $('p-action').textContent = `Message ${n} of ${S.length}: ${m.a}`;
    range.setAttribute('aria-valuetext', `Message ${n}, ${m.a}`);
    $('p-json').replaceChildren(...tokenRow(m.json));
    $('p-wire').replaceChildren(...tokenRow(m.wire));
    $('p-json').scrollTop = 0;
    $('p-json-n').textContent = `${m.json.n.length} tokens`;
    $('p-wire-n').textContent = `${m.wire.n.length} tokens`;
    $('p-bars').replaceChildren(
      bar(`JSON so far`, [[json]], max, json),
      bar(`ABIOS so far, including ${C.setup} for the setup`, [[C.setup, 'setup', 'Setup'], [abios - C.setup, '', 'Messages']], max, abios, 'a'));
    const gap = Math.abs(json - abios);
    $('p-verdict').textContent = abios < json
      ? `ABIOS is ${fmt(gap)} tokens cheaper after ${n} messages.`
      : `JSON is still ${fmt(gap)} tokens cheaper after ${n} message${n === 1 ? '' : 's'}.`;
    const names = [...new Set([...m.json.k, ...m.wire.k])];
    $('p-fields').replaceChildren(el('p', {}, 'Find a field:'), ...names.map(k =>
      el('button', {type: 'button', 'aria-pressed': 'false', onclick: () => highlight(pinned = pinned === k ? '' : k)}, k)));
    if (!names.includes(pinned)) pinned = '';
    highlight(pinned);
  }

  function stop() {
    fresh = false;
    clearInterval(timer);
    timer = 0;
    play.textContent = 'Play session';
    $('p-verdict').setAttribute('aria-live', 'polite');
  }
  function go(n) { range.value = n; show(); }
  play.addEventListener('click', () => {
    if (timer) return stop();
    if (fresh || +range.value === S.length) go(1);
    play.textContent = 'Pause';
    $('p-verdict').setAttribute('aria-live', 'off');
    timer = setInterval(() => {
      go(+range.value + 1);
      if (+range.value === S.length) stop();
    }, 550);
  });
  range.addEventListener('input', () => { stop(); show(); });
  const scrub = e => { stop(); const r = strip.getBoundingClientRect(); go(1 + Math.floor(Math.min(.9999, Math.max(0, (e.clientX - r.left) / r.width)) * S.length)); };
  strip.addEventListener('pointerdown', scrub);
  strip.addEventListener('pointermove', e => { if (e.buttons) scrub(e); });
  for (const id of ['p-json', 'p-wire']) {
    $(id).addEventListener('pointerover', e => { if (e.target.dataset.f && !timer) highlight(e.target.dataset.f); });
    $(id).addEventListener('pointerleave', () => highlight(pinned));
    $(id).addEventListener('click', e => { const f = e.target.dataset.f; if (f) highlight(pinned = pinned === f ? '' : f); });
  }
  show();

  /* ---------- Where the tokens go ---------- */
  const mix = (key, total) => {
    const sum = {i: 0, k: 0, t: 0, v: 0};
    S.forEach(m => { for (const c of m[key].c) sum[c]++; });
    sum.k = total - sum.i - sum.t - sum.v; /* line breaks count as punctuation */
    return sum;
  };
  const mj = mix('json', max), mw = mix('wire', C.abios[S.length - 1] - C.setup);
  const parts = m => CLASSES.map(([c, label]) => [m[c], `c-${c}`, `${label}: ${fmt(m[c])}`]);
  const row = (key, label, a, b) => el('tr', {}, el('th', {scope: 'row'}, el('span', {class: `key ${key}`}), label), el('td', {}, a), el('td', {}, b));
  $('mix').append(
    bar('JSON', parts(mj), max, max),
    bar('ABIOS', [[C.setup, 'setup', `Setup: ${C.setup}`], ...parts(mw)], max, C.abios[S.length - 1], 'a'),
    el('table', {class: 'nums'},
      el('thead', {}, el('tr', {}, el('th', {scope: 'col'}, 'Tokens over 40 messages'), el('th', {scope: 'col'}, 'JSON'), el('th', {scope: 'col'}, 'ABIOS'))),
      el('tbody', {}, ...CLASSES.map(([c, label]) => row(`c-${c}`, label, fmt(mj[c]), fmt(mw[c]))),
        row('c-setup', 'Setup, sent once', '0', fmt(C.setup)))));

  /* ---------- Ladder ---------- */
  const TEXT = {
    json: ['Plain JSON', 'Every message carries every field name, every ID in full and all of its text.'],
    positions: ['Drop the field names', 'The setup lists the order of the fields for each command, so only the values travel. The command itself becomes a short word.'],
    ids: ['Give each ID one letter', 'The setup says that t is this task and f is this file. A 32-character ID becomes one letter.'],
    hashes: ['Give each hash one letter', 'The code revision becomes v and the file digest becomes g, defined once in the setup.'],
    refs: ['Point back to repeated text', 'Text of 48 bytes or more is sent in full the first time. Later lines use a label. Here #1 stands for the long summary from message 12.'],
  };
  const steps = D.ladder;
  function pick(i) {
    const s = steps[i];
    [...$('l-steps').children].forEach((b, j) => b.setAttribute('aria-pressed', i === j));
    $('l-title').textContent = TEXT[s.id][0];
    $('l-size').textContent = s.line.n.length;
    $('l-of').textContent = i ? `tokens, down from ${steps[0].line.n.length} in JSON` : 'tokens';
    $('l-text').textContent = TEXT[s.id][1];
    $('l-line').replaceChildren(...tokenRow(s.line));
  }
  $('l-steps').append(...steps.map((s, i) => el('button', {type: 'button', onclick: () => pick(i)},
    el('span', {}, TEXT[s.id][0]), el('b', {}, fmt(s.total)),
    el('span', {class: 'meter', style: `width:${s.total / steps[0].total * 100}%`}))));
  pick(steps.length - 1);

  /* ---------- POST ---------- */
  const box = $('s-text');
  const NEED = ['lexicon', 'schema', 'ids'];
  const ABOUT = [
    ['lexicon', 'The short word for each command and state.'],
    ['schema', 'The order of the fields in each command.'],
    ['ids', 'The project, task, agent, person and file behind p, t, a, h and f.'],
    ['hex', 'The hashes behind v and g.'],
    ['defaults', 'The values to assume when a field is left out.'],
    ['wire', 'Two switches for how lines and lists are written.'],
  ];
  const digestOf = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  let run = 0;

  /* The same checks, in the same order, as parse_post_handshake in post.py. */
  async function check() {
    const mine = ++run;
    let text = box.value.replace(/\r\n/g, '\n');
    if (!text.endsWith('\n')) text += '\n';
    const cut = text.indexOf('\n'), ack = text.slice(0, cut), body = text.slice(cut + 1);
    const profile = body.split('\n', 1)[0];
    const okProfile = (profile === 'abios/3' || profile === 'sym3/1') && ack.startsWith(`POST ok ${profile} `);
    const missing = NEED.filter(b => !body.includes(`${b}:`));
    const sent = ack.split(' ').pop();
    let got = '';
    try { got = await digestOf(body); } catch (e) { /* no Web Crypto on this page */ }
    if (mine !== run) return;
    let readable = true;
    try { body.split('\n').forEach((l, i, all) => { if (/^(lexicon|schema|ids|hex|defaults|wire):$/.test(l)) JSON.parse(all[i + 1]); }); } catch (e) { readable = false; }
    const same = !!got && got === sent;
    const line = (name, ok, detail) => el('div', {}, el('dt', {}, name), el('dd', {class: ok ? 'ok' : 'no'}), el('small', {}, detail));
    $('s-checks').replaceChildren(
      line('Format version', okProfile, okProfile ? profile : 'The version is missing or not the one announced'),
      line('Required blocks', !missing.length, missing.length ? `Missing: ${missing.join(', ')}` : NEED.join(', ')),
      line('Fingerprint', same, got ? `sent ${sent}, computed ${got}` : 'This browser cannot compute SHA-256 here'),
      line('Readable setup', readable, readable ? 'Every block parses' : 'A block is damaged'));
    const good = okProfile && !missing.length && same && readable;
    $('s-out').textContent = good ? 'Setup confirmed. ABIOS lines can start.' : 'Stop. Use plain JSON for this session, or end it.';
    $('s-out').classList.toggle('stop', !good);
  }
  function mark(text) {
    const at = box.value.indexOf(text);
    if (at < 0) return;
    box.focus({preventScroll: true});
    box.setSelectionRange(at, at + text.length);
    box.scrollTop = Math.max(0, box.scrollHeight * at / box.value.length - box.clientHeight / 2);
  }
  const reset = () => { box.value = D.post; box.scrollTop = 0; check(); };
  box.addEventListener('input', check);
  $('s-reset').addEventListener('click', reset);
  $('s-break').addEventListener('click', () => { box.value = D.post.replace('"in_progress":"run"', '"in_progress":"ran"'); check(); mark('"in_progress":"ran"'); });
  $('s-cut').addEventListener('click', () => { box.value = D.post.slice(0, D.post.indexOf('ids:')); check(); box.scrollTop = box.scrollHeight; });
  $('s-blocks').append(...ABOUT.map(([b, text]) => el('div', {},
    el('button', {type: 'button', 'aria-label': `Show ${b} in the setup`, onclick: () => mark(`\n${b}:`)}, b), el('p', {}, text))));
  reset();

  /* ---------- Running totals chart ---------- */
  const chart = $('c-chart'), svg = chart.querySelector('svg'), tip = chart.querySelector('.tip');
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text != null) n.textContent = text; svg.append(n); return n; };
  const SERIES = [['json', 'Compact JSON'], ['english', 'English sentences'], ['abios', 'ABIOS']];
  let view = null;
  $('c-legend').append(...SERIES.map(([key, label]) => el('li', {}, el('span', {class: 'key line', style: `background:${css(key)}`}), label)));

  function draw() {
    const len = +$('c-len').value, curve = D.curves[`lifecycle_${len}${$('c-ids').value}`];
    const extra = $('c-rules').checked ? D.rules : 0;
    const data = {json: curve.json, english: curve.english, abios: curve.abios.map(v => v + extra)};
    const W = svg.clientWidth, H = svg.clientHeight, small = W < 600;
    $('c-legend').hidden = !small; /* wide charts name each line at its end */
    const L = 52, R = small ? 16 : 190, T = 14, B = 44;
    const step = len === 40 ? 1000 : 5000, top = Math.ceil(data.json[len - 1] / step) * step;
    const x = n => L + (n - 1) / (len - 1) * (W - L - R), y = v => H - B - v / top * (H - T - B);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren();
    for (let v = 0; v <= top; v += step) {
      sv('line', {x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: css('grid')});
      sv('text', {x: L - 10, y: y(v) + 5, 'text-anchor': 'end'}, top >= 10000 ? (v ? `${v / 1000}K` : '0') : fmt(v));
    }
    for (const n of len === 40 ? [1, 10, 20, 30, 40] : [1, 50, 100, 150, 200])
      sv('text', {x: x(n), y: H - B + 22, 'text-anchor': 'middle'}, n);
    sv('text', {x: L + (W - L - R) / 2, y: H - 2, 'text-anchor': 'middle'}, 'Messages sent');

    const cross = data.abios.findIndex((v, i) => v < data.json[i]) + 1;
    for (const [key] of SERIES)
      sv('path', {d: data[key].map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`).join(''),
        fill: 'none', stroke: css(key), 'stroke-width': key === 'abios' ? 3 : 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round'});
    if (cross) {
      const cx = x(cross), cy = y(data.abios[cross - 1]);
      sv('line', {x1: cx, x2: cx, y1: cy, y2: y(top * .62), stroke: css('ink-2')});
      sv('text', {x: cx, y: y(top * .62) - 24, class: 'end', 'text-anchor': cx < 130 ? 'start' : 'middle'}, `Message ${cross}`);
      sv('text', {x: cx, y: y(top * .62) - 7, 'text-anchor': cx < 130 ? 'start' : 'middle'}, 'ABIOS becomes cheaper');
      sv('circle', {cx, cy, r: 5, fill: css('abios'), stroke: css('bg'), 'stroke-width': 2});
    }
    /* Names at the line ends. JSON and English finish close together, so they are nudged apart. */
    const ends = {json: y(data.json[len - 1]), english: y(data.english[len - 1]), abios: y(data.abios[len - 1])};
    if (ends.english - ends.json < 40) { ends.json -= 2; ends.english = ends.json + 42; }
    for (const [key, label] of SERIES) {
      const v = data[key][len - 1];
      sv('circle', {cx: x(len), cy: y(v), r: 4, fill: css(key), stroke: css('bg'), 'stroke-width': 2});
      if (small) continue;
      if (Math.abs(ends[key] - y(v)) > 4) sv('line', {x1: x(len) + 7, x2: x(len) + 15, y1: y(v), y2: ends[key], stroke: css(key)});
      sv('rect', {x: x(len) + 16, y: ends[key] - 6, width: 12, height: 3, fill: css(key)});
      sv('text', {x: x(len) + 34, y: ends[key], class: 'end'}, label);
      sv('text', {x: x(len) + 34, y: ends[key] + 17}, `${fmt(v)} tokens`);
    }
    const hair = sv('line', {y1: T, y2: H - B, stroke: css('ink-2'), visibility: 'hidden'});
    view = {data, len, x, hair, W, L, R};

    const last = len - 1, saved = Math.round((1 - data.abios[last] / data.json[last]) * 100);
    $('c-find').textContent = `ABIOS becomes cheaper than JSON at message ${cross}. After ${len} messages it has used ${fmt(data.abios[last])} tokens against ${fmt(data.json[last])}, which is ${saved}% less.`;
  }
  function point(e) {
    if (!view) return;
    const {data, len, x, hair, W, L, R} = view, box = svg.getBoundingClientRect();
    const n = Math.max(1, Math.min(len, Math.round((e.clientX - box.left - L) / (W - L - R) * (len - 1)) + 1));
    hair.setAttribute('x1', x(n)); hair.setAttribute('x2', x(n)); hair.setAttribute('visibility', 'visible');
    tip.replaceChildren(el('p', {}, `After ${n} message${n === 1 ? '' : 's'}`), ...SERIES.map(([key, label]) =>
      el('div', {}, el('i', {style: `background:${css(key)}`}), el('b', {}, fmt(data[key][n - 1])), label)));
    tip.hidden = false;
    const left = x(n) + 14 + tip.offsetWidth > W ? x(n) - 14 - tip.offsetWidth : x(n) + 14;
    tip.style.left = `${Math.max(0, left)}px`;
    tip.style.top = '24px';
  }
  const clear = () => { tip.hidden = true; if (view) view.hair.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', point);
  svg.addEventListener('pointerdown', point);
  svg.addEventListener('pointerleave', clear);
  for (const id of ['c-len', 'c-ids', 'c-rules']) $(id).addEventListener('change', () => { clear(); draw(); });
  const watch = new ResizeObserver(() => { clear(); draw(); });
  watch.observe(svg);

  /* ---------- Line styles ---------- */
  const STYLE = [
    ['refs', 'E', 'Values in order. Repeated text becomes a label.'],
    ['positional', 'I', 'Values in order, with all text in full.'],
    ['omit', 'M', 'Names the fields it sends and leaves out defaults.'],
    ['delta', 'A', 'Like omit, but a status change sends only the new status.'],
    ['combined', 'Q', 'Delta, plus labels for repeated text.'],
    ['adaptive', '', 'Tries the other five and keeps the shortest.'],
  ];
  const chooser = $('f-pick');
  chooser.append(...D.families.map((f, i) => el('option', {value: i}, `${i + 1}. ${f.a}`)));
  chooser.value = 6;
  function families() {
    const f = D.families[chooser.value], low = Math.min(...STYLE.map(([s]) => f.lines[s][1]));
    $('f-list').replaceChildren(
      ...STYLE.map(([s, tag, text]) => el('div', {class: f.lines[s][1] === low ? 'best' : ''},
        el('strong', {}, s + (tag ? ` (${tag})` : '')), el('code', {}, f.lines[s][0]), el('span', {class: 'meter', style: `width:${f.lines[s][1] / f.json * 100}%`}), el('b', {}, String(f.lines[s][1])), el('p', {}, text))),
      el('div', {class: 'json'}, el('strong', {}, 'JSON'), el('span', {class: 'note'}, 'The same command as compact JSON, for comparison.'), el('span', {class: 'meter', style: 'width:100%'}), el('b', {}, String(f.json))));
  }
  chooser.addEventListener('change', families);
  families();
}

/* ---------- Results page: every format ---------- */
if ($('r-list')) {
  const pickR = $('r-pick');
  const NAMES = {
    'English (lossy summary)': 'English summary (loses data)',
    'English (lossless)': 'English sentences',
    'English (lossless, key=value one-line)': 'Key=value lines',
    'TOON (approx in-repo fallback)': 'TOON (approximation)',
    'Agora envelope (arXiv:2410.11905)': 'Agora envelope',
    'compact JSON': 'Compact JSON', 'pretty JSON': 'Indented JSON', 'SYM-2P v1': 'SYM-2P packets',
  };
  const ranks = () => {
    const rows = D.bench[pickR.value].filter(r => !r.label.includes('PR #6')).sort((a, b) => a.total - b.total);
    const most = rows[rows.length - 1].total;
    $('r-list').replaceChildren(...rows.map(r => {
      const ours = r.label.startsWith('ABIOS');
      return bar(NAMES[r.label] || r.label, [[r.setup, ours ? 'setup' : '', `Setup: ${fmt(r.setup)}`], [r.messages, '', `Messages: ${fmt(r.messages)}`]], most, r.total, ours ? 'a' : '');
    }));
  };
  pickR.addEventListener('change', ranks);
  ranks();
}

/* ---------- SYM-2P packet ---------- */
if ($('k-line')) {
  const FIELDS = [
    ['2', 'Version', 'Always 2 for this format.'],
    ['b441', 'Packet ID', 'Names this packet.'],
    ['mr1', 'Thread', 'The conversation this packet belongs to.'],
    ['1', 'From', 'Role 1 is the coordinator.'],
    ['2', 'To', 'Role 2 is the builder.'],
    ['1', 'Act', 'Act 1 is assign.'],
    ['1', 'State', 'State 1 is proposed.'],
    ['88', 'Confidence', 'From 0 to 100.'],
    ['70', 'Coverage', 'From 0 to 100.'],
    ['(10 sym-2p/1.0 (20 sec (3 5)))(11 (21 *))(12 (22 validator 0 1))', 'Body', 'Implement sections 3-5 of sym-2p/1.0. Modify no existing paths. Accept when the validator exits 0 on valid input and 1 on invalid.'],
    ['1', 'Request', 'Request 1 asks for an acknowledgement.'],
    ['mr1:v1', 'Base', 'The version of the work this packet builds on.'],
    ['40', 'Expiry', 'Expires in 40 seconds. 0 means never.'],
  ];
  const kids = FIELDS.flatMap(([raw, name, text], i) => {
    const b = el('button', {type: 'button', 'aria-label': `Field ${i + 1}, ${name}: ${raw}`, onclick: () => {
      $('k-line').querySelectorAll('button').forEach(o => o.setAttribute('aria-pressed', o === b));
      $('k-name').textContent = `Field ${i + 1}: ${name}`;
      $('k-text').textContent = text;
    }}, raw);
    return i ? [el('span', {'aria-hidden': 'true'}, '|'), b] : [b];
  });
  $('k-line').append(...kids);
  kids[18].click();
}
})();
