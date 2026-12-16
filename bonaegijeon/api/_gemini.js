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

export async function askGemini(prompt, { timeoutMs = 20000 } = {}) {
  const key = geminiKey();
  if (!key) throw new Error("GEMINI_API_KEY 없음");
  const started = Date.now();
  let lastErr;
  for (const model of MODELS) {
    if (Date.now() - started > timeoutMs) break;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
    let r, data;
    try {
      r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
        }),
        signal: AbortSignal.timeout(15000),
      });
      data = await r.json().catch(() => ({}));
    } catch (e) {
      console.error(`[gemini] ${model} 연결 실패: ${e.message}`);
      lastErr = e;
      continue;
    }
    if (r.ok) {
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
      if (text) {
        console.log(`[gemini] ${model} 사용`);
        return text;
      }
      lastErr = new Error("빈 응답");
      continue;
    }
    const msg = data?.error?.message || `HTTP ${r.status}`;
    console.error(`[gemini] ${model} 실패 (${r.status}): ${msg.slice(0, 140)}`);
    lastErr = new Error(msg);
    if (r.status === 400 || r.status === 401 || r.status === 403) break; // 키 문제는 다른 모델도 같음
    if (r.status >= 500 || r.status === 429) await sleep(500);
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
