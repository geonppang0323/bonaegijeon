// Gemini 호출 (모델이 붐비거나 사라져도 다음 모델로 넘어간다)
// 파일 이름이 _로 시작하면 Vercel에서 주소(API)로 열리지 않는다.

// 순서: 주 모델 → 가볍고 빠른 모델 → 나머지
// (붐빌 때 503이 잦으므로 가벼운 모델을 두 번째에 둔다)
const MODELS = [
  process.env.GEMINI_MODEL, "gemini-3.8-flash", "gemini-flash-lite-latest",
  "gemini-flash-latest", "gemini-2.5-flash",
].filter(Boolean).filter((m, i, a) => a.indexOf(m) === i);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function geminiKey() {
  return (process.env.GEMINI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
}

// '생각하는 단계'를 줄여서 빠르게 답하게 한다 (모델 세대마다 설정 이름이 다름)
function thinkingFor(model) {
  if (/2\.5/.test(model)) return { thinkingBudget: 0 };
  return { thinkingLevel: "low" };
}

async function callOnce(model, key, prompt, thinking, timeout) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  // 주의: 출력 길이 제한(maxOutputTokens)을 두지 않는다. 생각하는 양까지 포함돼서 답이 중간에 잘릴 수 있음
  const generationConfig = { responseMimeType: "application/json", temperature: 0.4 };
  if (thinking) generationConfig.thinkingConfig = thinking;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig }),
    signal: AbortSignal.timeout(timeout),
  });
  const data = await r.json().catch(() => ({}));
  return { r, data };
}

export function parseJson(raw) {
  const s = String(raw).replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try { return JSON.parse(s); } catch { /* 앞뒤에 다른 글이 붙은 경우 */ }
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
  throw new Error("JSON 아님");
}

// 성공하면 { json, model }, 전부 실패하면 사유를 담은 에러
// budgetMs: Vercel 제한 시간(30초) 안에 끝내기 위한 전체 시간
export async function askGeminiJson(prompt, { budgetMs = 24000 } = {}) {
  const key = geminiKey();
  if (!key) throw new Error("키 없음");
  const started = Date.now();
  const reasons = [];
  for (const model of MODELS) {
    const left = budgetMs - (Date.now() - started);
    if (left < 3000) { reasons.push("시간 초과"); break; }
    const timeout = Math.min(11000, left);
    let r, data;
    try {
      ({ r, data } = await callOnce(model, key, prompt, thinkingFor(model), timeout));
      // 이 모델이 생각 설정을 모르면 설정 없이 한 번 더
      if (r.status === 400 && /thinking/i.test(data?.error?.message || "")) {
        console.log(`[gemini] ${model} 생각 설정 미지원 → 기본값으로 재시도`);
        ({ r, data } = await callOnce(model, key, prompt, null, Math.min(15000, budgetMs - (Date.now() - started))));
      }
    } catch (e) {
      const why = e.name === "TimeoutError" || e.name === "AbortError" ? "응답 지연" : "연결 실패";
      console.error(`[gemini] ${model} ${why}: ${e.message}`);
      reasons.push(`${model}: ${why}`);
      continue;
    }
    if (r.ok) {
      const cand = data?.candidates?.[0];
      const text = cand?.content?.parts?.filter((p) => !p.thought).map((p) => p.text || "").join("") || "";
      try {
        const json = parseJson(text);
        console.log(`[gemini] ${model} 사용 (${Date.now() - started}ms)`);
        return { json, model };
      } catch {
        const why = `답이 잘림/형식 오류 (${cand?.finishReason || "이유 없음"})`;
        console.error(`[gemini] ${model} ${why}: ${text.slice(0, 120)}`);
        reasons.push(`${model}: ${why}`);
        continue;
      }
    }
    const msg = data?.error?.message || `HTTP ${r.status}`;
    console.error(`[gemini] ${model} 실패 (${r.status}): ${msg.slice(0, 160)}`);
    reasons.push(`${model}: ${r.status}`);
    if (r.status === 401 || r.status === 403) break; // 키 문제는 다른 모델도 같음
    if (r.status >= 500 || r.status === 429) await sleep(300);
  }
  throw new Error(reasons.join(" / ") || "AI 응답 없음");
}
