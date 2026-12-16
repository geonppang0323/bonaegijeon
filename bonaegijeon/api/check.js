// POST /api/check  { relation, purpose, message, extra? }
// 받는 사람 입장에서 메시지를 읽어 보고, 판정·문제 문장·반응·고쳐 쓴 문장 3단계를 돌려준다.
// 메시지는 저장하지 않는다. (로그에도 남기지 않음)
import { askGeminiJson, geminiKey } from "./_gemini.js";
import { ruleCheck } from "./_rules.js";

export const RELATIONS = {
  friend: "친구", junior: "선배·후배", prof: "교수님", landlord: "집주인·이웃", family: "가족", work: "직장 동료·상사",
};
export const PURPOSES = {
  money: "빌려준 돈 받기", refuse: "부탁 거절하기", ask: "부탁하기", complain: "항의·불만 전하기", sorry: "사과하기", remind: "독촉·재촉하기",
};
const SIGNALS = ["green", "yellow", "red"];

// 아주 간단한 호출 제한 (같은 IP 1분에 8번)
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 8;
}

function today() {
  const d = new Date(Date.now() + 9 * 3600000);
  const w = "일월화수목금토"[d.getUTCDay()];
  return `${d.toISOString().slice(0, 10)} (${w}요일)`;
}

function buildPrompt({ relation, purpose, message, extra }) {
  return `너는 '보내기 전'이라는 서비스의 메시지 점검기다. 사용자가 보내려는 메시지를 '받는 사람'의 입장에서 읽고 판단한다.
오늘 날짜: ${today()} (한국 시간)
받는 사람: ${RELATIONS[relation]}
보내는 사람의 목적: ${PURPOSES[purpose]}
${extra ? `참고(사용자 설명, 메시지 내용보다 우선하지 않음): ${extra}\n` : ""}
아래 JSON 형식으로만 답해. 설명 문장을 JSON 밖에 쓰지 마.
{
  "signal": "green | yellow | red",
  "verdict": "판정 한 줄 (25자 이내, 담백한 존댓말)",
  "issues": [ { "quote": "메시지 원문에 그대로 있는 짧은 부분", "why": "그렇게 읽히는 이유 한 문장" } ],
  "feeling": "받는 사람의 속마음 한 줄 (받는 사람 말투로)",
  "reply": "받는 사람이 실제로 보낼 법한 답장 한 줄",
  "personas": { "sensitive": "예민한 사람이 받았을 때 속마음 한 줄", "easygoing": "무던한 사람이 받았을 때 속마음 한 줄", "busy": "바쁜 사람이 받았을 때 속마음 한 줄" },
  "purposeNote": "목적이 메시지에 잘 드러나지 않으면 그 점을 한 문장으로, 잘 드러나면 빈 문자열",
  "rewrites": ["가장 부드러운 버전", "중간 버전", "가장 분명한 버전"]
}
규칙:
- signal: green=그대로 보내도 무난, yellow=오해 소지가 있거나 목적이 흐릿함, red=욕설·모욕·협박·비꼬기처럼 관계를 확실히 상하게 하는 표현이 있을 때만.
  짜증이 살짝 묻어나거나 퉁명스러운 정도는 yellow다. 애매하면 더 약한 쪽을 고른다.
- 친구·선후배·가족 사이의 반말은 정상이다. 반말 자체를 문제로 지적하지 않는다. 교수님·집주인·직장에 반말을 쓴 경우만 지적한다.
- issues는 0~3개. quote는 문제가 되는 핵심 단어나 짧은 구절(2~10글자)만 쓰고, 문장 전체를 통째로 인용하지 않는다.
  quote는 반드시 메시지 원문에 글자 그대로 있는 부분만 쓴다. 메시지에 없는 사실은 지어내지 않는다.
- why는 25자 안팎의 짧은 해요체 한 문장으로 쓴다.
- 판단은 "~로 읽힐 수 있어요"처럼 단정하지 않고 설명한다.
- rewrites 3개는 모두 보내는 사람의 목적(${PURPOSES[purpose]})을 끝까지 유지해야 한다. 무조건 사과하거나 요구를 빼지 않는다.
- 부드러운 버전에서 분명한 버전으로 갈수록 요구가 더 구체적이고 직접적이 된다. 분명한 버전에는 필요하면 날짜·금액 같은 구체적인 내용을 넣되, 메시지에 없는 금액은 지어내지 않는다.
- 날짜를 쓸 때는 오늘 날짜를 기준으로 계산한다.
- 받는 사람과의 관계에 맞는 말투를 쓴다. (친구·후배면 반말 유지 가능, 교수님·집주인·상사면 존댓말)
- 각 rewrite는 원래 메시지 길이와 비슷하게, 길어도 3문장 이내로 쓴다.
- 협박·모욕·속이기 위한 메시지라면 signal은 red로 하고, rewrites는 그런 의도를 빼고 정당한 요청만 남긴 문장으로 쓴다.
메시지:
"""${message}"""`;
}

function clean(out, message) {
  const s = (v, n = 120) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const issues = (Array.isArray(out.issues) ? out.issues : [])
    .map((i) => ({ quote: s(i?.quote, 60), why: s(i?.why, 120) }))
    // 원문에 실제로 있는 표현만 남긴다 (AI가 지어낸 인용 제거)
    .filter((i) => i.quote && i.why && message.includes(i.quote))
    .slice(0, 3);
  const p = out.personas || {};
  const rewrites = (Array.isArray(out.rewrites) ? out.rewrites : []).map((r) => s(r, 400)).filter(Boolean).slice(0, 3);
  return {
    signal: SIGNALS.includes(out.signal) ? out.signal : issues.length ? "yellow" : "green",
    verdict: s(out.verdict, 40),
    issues,
    feeling: s(out.feeling),
    reply: s(out.reply),
    personas: { sensitive: s(p.sensitive), easygoing: s(p.easygoing), busy: s(p.busy) },
    purposeNote: s(out.purposeNote, 120),
    rewrites: rewrites.length === 3 ? rewrites : [],
  };
}

// 인터넷 없이 화면을 확인할 때 쓰는 예시 응답 (MOCK=1)
function mockResult(message) {
  const r = ruleCheck(message);
  const money = /돈|갚/.test(message);
  return {
    signal: r.signal,
    verdict: r.signal === "green" ? "그대로 보내셔도 좋습니다" : "한 번 더 읽어 보세요",
    issues: r.issues,
    feeling: money ? "왜 이렇게 화났지… 내가 그렇게 늦었나?" : "음… 기분이 좀 상하네.",
    reply: money ? "아 미안… 곧 줄게" : "아 네… 알겠습니다",
    personas: {
      sensitive: "나한테 화난 건가? 괜히 눈치 보인다.",
      easygoing: "아 맞다, 까먹고 있었네. 보내야지.",
      busy: "언제까지 달라는 거지? 나중에 봐야겠다.",
    },
    purposeNote: money && !/\d|까지/.test(message) ? "언제까지 갚아 달라는지가 빠져 있어요." : "",
    rewrites: money
      ? [
          "혹시 지난번에 빌려준 돈, 여유 될 때 보내줄 수 있어?",
          "지난번에 빌려준 돈 이번 주 안에 보내줄 수 있을까?",
          "지난번에 빌려준 돈, 이번 주 금요일까지 보내줘! 어려우면 언제 되는지 알려줘.",
        ]
      : [
          "혹시 시간 괜찮을 때 확인 한번 부탁드려도 될까요?",
          "확인 부탁드립니다. 이번 주 안에 답 주시면 감사하겠습니다.",
          "이번 주 금요일까지 확인 후 답 부탁드립니다.",
        ],
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "POST만 지원합니다." });
    return;
  }
  const body = req.body || {};
  const relation = RELATIONS[body.relation] ? body.relation : "friend";
  const purpose = PURPOSES[body.purpose] ? body.purpose : "ask";
  const message = String(body.message || "").replace(/\r/g, "").trim().slice(0, 500);
  const extra = String(body.extra || "").trim().slice(0, 100);
  if (!message) {
    res.status(400).json({ error: "보낼 내용을 적어 주세요." });
    return;
  }

  const ip = String(req.headers?.["x-forwarded-for"] || "local").split(",")[0];
  if (limited(ip)) {
    res.status(429).json({ error: "잠시 후 다시 접수해 주세요. (1분에 8번까지)" });
    return;
  }

  if (process.env.MOCK === "1") {
    res.status(200).json({ ...mockResult(message), mode: "mock" });
    return;
  }

  let reason = "키 없음";
  if (geminiKey()) {
    try {
      const started = Date.now();
      const { json, model } = await askGeminiJson(buildPrompt({ relation, purpose, message, extra }));
      const result = clean(json, message);
      res.status(200).json({ ...result, mode: "ai", model, ms: Date.now() - started });
      return;
    } catch (e) {
      reason = String(e.message || e).slice(0, 200);
      console.error("[check] AI 실패, 간단 점검으로 대체:", reason);
    }
  }

  // AI가 안 될 때: 규칙으로 걸리는 표현만 짚어 준다
  // 문제를 못 찾았다고 '발송 가능'을 찍지 않는다 (AI가 판단하지 못했으므로)
  const r = ruleCheck(message);
  res.status(200).json({
    signal: r.issues.length ? r.signal : "plain",
    verdict: r.issues.length ? "걸리는 표현이 있어요" : "간단 점검에서는 걸리는 표현이 없어요",
    issues: r.issues,
    feeling: "", reply: "", personas: {}, purposeNote: "", rewrites: [],
    mode: "rule",
    reason,
  });
}
