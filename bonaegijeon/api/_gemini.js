// Gemini 호출 (모델이 붐비거나 사라져도 다음 모델로 넘어간다)
// 파일 이름이 _로 시작하면 Vercel에서 주소(API)로 열리지 않는다.

const MODELS = [
  process.env.GEMINI_MODEL, "gemini-3.8-flash", "gemini-flash-latest",
  "gemini-flash-lite-latest", "gemini-2.5-flash",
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

async function callOnce(model, key, prompt, thinking) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const generationConfig = { responseMimeType: "application/json", temperature: 0.4, maxOutputTokens: 1500 };
  if (thinking) generationConfig.thinkingConfig = thinking;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await r.json().catch(() => ({}));
  return { r, data };
}

export async function askGemini(prompt, { timeoutMs = 25000 } = {}) {
  const key = geminiKey();
  if (!key) throw new Error("GEMINI_API_KEY 없음");
  const started = Date.now();
  let lastErr;
  for (const model of MODELS) {
    if (Date.now() - started > timeoutMs) break;
    let r, data;
    try {
      ({ r, data } = await callOnce(model, key, prompt, thinkingFor(model)));
      // 이 모델이 생각 설정을 모르면 설정 없이 한 번 더
      if (r.status === 400 && /thinking/i.test(data?.error?.message || "")) {
        console.log(`[gemini] ${model} 생각 설정 미지원 → 기본값으로 재시도`);
        ({ r, data } = await callOnce(model, key, prompt, null));
      }
    } catch (e) {
      console.error(`[gemini] ${model} 연결 실패: ${e.message}`);
      lastErr = e;
      continue;
    }
    if (r.ok) {
      const text = data?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text || "").join("") || "";
      if (text) {
        console.log(`[gemini] ${model} 사용 (${Date.now() - started}ms)`);
        return { text, model };
      }
      lastErr = new Error("빈 응답");
      continue;
    }
    const msg = data?.error?.message || `HTTP ${r.status}`;
    console.error(`[gemini] ${model} 실패 (${r.status}): ${msg.slice(0, 140)}`);
    lastErr = new Error(msg);
    if (r.status === 401 || r.status === 403) break; // 키 문제는 다른 모델도 같음
    if (r.status >= 500 || r.status === 429) await sleep(400);
  }
  throw lastErr || new Error("AI 응답 없음");
}

export function parseJson(raw) {
  const s = String(raw).replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try { return JSON.parse(s); } catch { /* 앞뒤에 다른 글이 붙은 경우 */ }
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
  throw new Error("JSON 아님");
}
