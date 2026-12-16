// 보내기 전 — 화면 동작
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const RELATIONS = [
  ["friend", "친구"], ["junior", "선배·후배"], ["prof", "교수님"],
  ["landlord", "집주인·이웃"], ["family", "가족"], ["work", "직장"],
];
const PURPOSES = [
  ["money", "돈 받기"], ["refuse", "거절"], ["ask", "부탁"],
  ["complain", "항의"], ["remind", "독촉"], ["sorry", "사과"],
];
const SAMPLES = [
  { label: "빌려준 돈", relation: "friend", purpose: "money", message: "야 돈 언제 갚을 거냐 진짜" },
  { label: "조별과제", relation: "junior", purpose: "remind", message: "자료 아직도 안 올렸어? 내일 발표인데 대체 뭐 하는 거야" },
  { label: "윗집 소음", relation: "landlord", purpose: "complain", message: "밤마다 쿵쿵거리는 소리 때문에 잠을 못 자겠네요. 좀 조용히 해 주세요." },
  { label: "교수님께", relation: "prof", purpose: "ask", message: "교수님 과제 제출을 못했는데 지금 내도 되나요" },
];
const STAMP = {
  green: { text: "발송 가능", sub: "그대로 보내셔도 좋습니다" },
  yellow: { text: "재검토", sub: "오해받을 수 있는 부분이 있어요" },
  red: { text: "반송 권장", sub: "이대로 보내면 관계가 상할 수 있어요" },
  plain: { text: "간단 점검", sub: "AI 판단 없이 표현만 확인했어요" },
};
const LEVELS = ["부드럽게", "중간", "분명하게"];

const state = { relation: "friend", purpose: "money", last: null, level: 1 };

// ---------- 접수증 ----------
function chips(boxId, list, key) {
  const box = $(boxId);
  box.innerHTML = list.map(([v, label]) =>
    `<button type="button" role="radio" class="chip" data-v="${v}" aria-checked="${state[key] === v}">${label}</button>`
  ).join("");
  box.onclick = (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    state[key] = b.dataset.v;
    box.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-checked", c === b));
  };
}

function renderSamples() {
  $("samples").innerHTML = `<span class="samples-label">예시</span>` +
    SAMPLES.map((s, i) => `<button type="button" class="sample" data-i="${i}">${s.label}</button>`).join("");
  $("samples").onclick = (e) => {
    const b = e.target.closest(".sample");
    if (!b) return;
    const s = SAMPLES[b.dataset.i];
    state.relation = s.relation;
    state.purpose = s.purpose;
    chips("relation", RELATIONS, "relation");
    chips("purpose", PURPOSES, "purpose");
    $("message").value = s.message;
    updateCount();
    $("message").focus();
  };
}

function updateCount() { $("count").textContent = $("message").value.length; }

function newTicket() {
  $("ticket").textContent = String(Math.floor(1000 + Math.random() * 9000));
}

// ---------- 접수하기 ----------
async function submit(e) {
  e?.preventDefault();
  const message = $("message").value.trim();
  if (!message) {
    $("message").focus();
    showNotice("보낼 내용을 먼저 적어 주세요.");
    return;
  }
  const btn = $("submit");
  btn.disabled = true;
  btn.textContent = "접수 중…";
  newTicket();
  $("reply-body").innerHTML = `
    <div class="loading">
      <div class="stamp ghost" aria-hidden="true"><span>접수</span></div>
      <p>받는 분 입장에서 읽어 보는 중이에요… <span class="elapsed" id="elapsed">0초</span></p>
    </div>`;
  const t0 = performance.now();
  const timer = setInterval(() => {
    const el = $("elapsed");
    if (el) el.textContent = `${Math.floor((performance.now() - t0) / 1000)}초`;
  }, 250);
  if (matchMedia("(max-width: 959px)").matches) $("reply").scrollIntoView({ behavior: "smooth", block: "start" });

  try {
    const r = await fetch("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ relation: state.relation, purpose: state.purpose, message, extra: $("extra").value.trim() }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `접수에 실패했어요 (${r.status})`);
    // 걸리는 부분은 문장에 나오는 순서대로 번호를 붙인다
    data.issues = (data.issues || []).slice().sort((a, b) => message.indexOf(a.quote) - message.indexOf(b.quote));
    state.last = { ...data, message, sec: ((performance.now() - t0) / 1000).toFixed(1) };
    state.level = 1;
    renderResult();
  } catch (err) {
    const why = err instanceof TypeError ? "서버에 연결하지 못했어요." : err.message;
    $("reply-body").innerHTML = `
      <div class="failed">
        <h2>접수하지 못했어요</h2>
        <p>${esc(why)}</p>
        <button type="button" class="btn" id="retry">다시 접수하기</button>
      </div>`;
    $("retry").onclick = submit;
  } finally {
    clearInterval(timer);
    btn.disabled = false;
    btn.textContent = "접수하기";
  }
}

function showNotice(text) {
  const p = document.createElement("p");
  p.className = "toast";
  p.textContent = text;
  document.body.appendChild(p);
  setTimeout(() => p.remove(), 2200);
}

// ---------- 회신 ----------
function highlight(message, issues) {
  // 문제 부분을 원문에서 찾아 밑줄 + 번호
  const marks = [];
  issues.forEach((it, i) => {
    const at = message.indexOf(it.quote);
    if (at >= 0 && !marks.some((m) => at < m.end && at + it.quote.length > m.start)) {
      marks.push({ start: at, end: at + it.quote.length, n: i + 1 });
    }
  });
  marks.sort((a, b) => a.start - b.start);
  let html = "", pos = 0;
  for (const m of marks) {
    html += esc(message.slice(pos, m.start));
    html += `<span class="wavy">${esc(message.slice(m.start, m.end))}<sup>${m.n}</sup></span>`;
    pos = m.end;
  }
  return (html + esc(message.slice(pos))).replace(/\n/g, "<br>");
}

function renderResult() {
  const d = state.last;
  const s = STAMP[d.signal] || STAMP.yellow;
  const relLabel = RELATIONS.find(([v]) => v === state.relation)?.[1] || "";
  const purLabel = PURPOSES.find(([v]) => v === state.purpose)?.[1] || "";
  const p = d.personas || {};
  const hasPersonas = p.sensitive || p.easygoing || p.busy;

  $("reply-body").innerHTML = `
    <div class="verdict">
      <div class="stamp ${d.signal}" aria-hidden="true"><span>${s.text}</span></div>
      <div>
        <p class="meta">받는 분 <b>${esc(relLabel)}</b> · 용건 <b>${esc(purLabel)}</b></p>
        <h2>${esc(d.verdict || s.sub)}</h2>
        <p class="sr">판정: ${s.text}</p>
      </div>
    </div>

    ${d.mode === "rule" ? `<p class="notice">AI 연결이 원활하지 않아 <b>간단 점검</b>만 했어요. 잠시 후 다시 접수하면 받는 분 반응과 고쳐 쓴 문장까지 받을 수 있어요.${d.reason ? `<span class="reason">사유: ${esc(d.reason)}</span>` : ""}<button type="button" class="btn retry" id="retry-ai">다시 접수하기</button></p>` : ""}
    ${d.mode === "mock" ? `<p class="notice">예시 모드로 보여주는 결과예요.</p>` : ""}

    <section class="block">
      <h3>보낼 내용</h3>
      <div class="original">${highlight(d.message, d.issues || [])}</div>
      ${(d.issues || []).length ? `<ol class="memos">${d.issues.map((it, i) => `
        <li><span class="memo-n">${i + 1}</span><span><b>"${esc(it.quote)}"</b> ${esc(it.why)}</span></li>`).join("")}</ol>` : (d.mode === "rule" ? `<p class="fine plain">간단 점검으로는 걸리는 표현을 찾지 못했어요. AI 점검으로 다시 확인해 보세요.</p>` : `<p class="fine">눈에 띄게 걸리는 표현은 없어요.</p>`)}
      ${d.purposeNote ? `<p class="purpose-note"><b>용건 확인</b> ${esc(d.purposeNote)}</p>` : ""}
    </section>

    ${d.feeling || d.reply ? `
    <section class="block">
      <h3>받는 분은 이렇게 느낄 수 있어요</h3>
      <div class="bubbles">
        ${d.feeling ? `<div class="thought"><span class="tag">속마음</span>${esc(d.feeling)}</div>` : ""}
        ${d.reply ? `<div class="said"><span class="tag">예상 답장</span>${esc(d.reply)}</div>` : ""}
      </div>
    </section>` : ""}

    ${hasPersonas ? `
    <section class="block">
      <h3>받는 분 성향에 따라 달라요</h3>
      <div class="persons">
        ${[["sensitive", "예민한 분"], ["easygoing", "무던한 분"], ["busy", "바쁜 분"]].map(([k, label]) => p[k] ? `
          <div class="person"><span class="person-label">${label}</span><p>${esc(p[k])}</p></div>` : "").join("")}
      </div>
    </section>` : ""}

    ${(d.rewrites || []).length === 3 ? `
    <section class="block rewrite">
      <h3>${d.signal === "green" ? "이대로 보내도 좋아요. 다른 느낌이 필요하면" : "할 말은 지키고, 이렇게 고쳐 볼까요?"}</h3>
      <div class="slider">
        <input type="range" id="level" min="0" max="2" step="1" value="${state.level}" aria-label="부드러움과 분명함 정도" aria-valuetext="${LEVELS[state.level]}">
        <div class="ticks">${LEVELS.map((l, i) => `<button type="button" data-l="${i}" aria-pressed="${i === state.level}">${l}</button>`).join("")}</div>
      </div>
      <div class="diff" id="diff"></div>
      <div class="actions">
        <button type="button" class="btn primary" id="copy">복사하기</button>
        ${navigator.share ? `<button type="button" class="btn" id="share">카톡 등으로 보내기</button>` : ""}
        <button type="button" class="btn" id="recheck">이 문장으로 다시 점검</button>
      </div>
    </section>` : ""}

    <p class="disclaimer">AI가 예측한 의견이에요. 실제 반응과 다를 수 있어요. <span class="took">· 응답 ${esc(d.sec)}초</span></p>
  `;

  if ($("retry-ai")) $("retry-ai").onclick = submit;

  if ((d.rewrites || []).length === 3) {
    renderDiff();
    $("level").oninput = (e) => setLevel(Number(e.target.value));
    document.querySelectorAll(".ticks button").forEach((b) => (b.onclick = () => setLevel(Number(b.dataset.l))));
    $("copy").onclick = copyCurrent;
    if ($("share")) $("share").onclick = () => navigator.share({ text: d.rewrites[state.level] }).catch(() => {});
    $("recheck").onclick = () => {
      $("message").value = d.rewrites[state.level];
      updateCount();
      submit();
    };
  }
}

function setLevel(l) {
  state.level = l;
  $("level").value = l;
  $("level").setAttribute("aria-valuetext", LEVELS[l]);
  document.querySelectorAll(".ticks button").forEach((b) => b.setAttribute("aria-pressed", Number(b.dataset.l) === l));
  renderDiff();
}

// ---------- 바뀐 부분 표시 (단어 단위 비교) ----------
function tokens(s) { return s.split(/(\s+)/).filter((t) => t !== ""); }

function diffWords(a, b) {
  // a: 원문 단어, b: 고친 단어 → 공통 부분(LCS)을 찾아 지운 것/추가한 것 표시
  const A = a.filter((t) => !/^\s+$/.test(t)), B = b.filter((t) => !/^\s+$/.test(t));
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const keepA = new Set(), keepB = new Set();
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { keepA.add(i); keepB.add(j); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const draw = (words, keep, tag) => words.map((w, k) => keep.has(k) ? esc(w) : `<${tag}>${esc(w)}</${tag}>`).join(" ");
  return { before: draw(A, keepA, "del"), after: draw(B, keepB, "mark"), changed: keepA.size < n };
}

function renderDiff() {
  const d = state.last;
  const text = d.rewrites[state.level];
  const r = diffWords(tokens(d.message), tokens(text));
  $("diff").innerHTML = `
    <p class="before"><span class="tag">원래</span>${r.before}</p>
    <p class="after" id="after">${r.after}</p>`;
}

async function copyCurrent() {
  const text = state.last.rewrites[state.level];
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = document.createElement("textarea");
    t.value = text;
    document.body.appendChild(t);
    t.select();
    document.execCommand("copy");
    t.remove();
  }
  const b = $("copy");
  b.textContent = "복사했어요";
  setTimeout(() => (b.textContent = "복사하기"), 1600);
}

// ---------- 시작 ----------
chips("relation", RELATIONS, "relation");
chips("purpose", PURPOSES, "purpose");
renderSamples();
newTicket();
$("message").addEventListener("input", updateCount);
$("form").addEventListener("submit", submit);

// 안드로이드: 카톡에서 '공유 → 보내기 전'으로 들어온 문장 받기
const params = new URLSearchParams(location.search);
const shared = [params.get("text"), params.get("title")].filter(Boolean).join("\n").trim();
if (shared) {
  $("message").value = shared.slice(0, 500);
  history.replaceState(null, "", location.pathname);
}
updateCount();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
