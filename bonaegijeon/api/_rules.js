// AI가 응답하지 못할 때 쓰는 '간단 점검' (규칙 기반)
// 메시지 안에 실제로 있는 표현만 짚는다.

const RULES = [
  { re: /(가만\s*안\s*(둔다|둬|둘|놔)|두고\s*(봐|보자)|후회하게|각오\s*해|죽고\s*싶|찾아\s*간다|밤길\s*조심)/, level: 3, why: "위협하는 말로 읽혀요. 관계가 크게 상하고 문제가 될 수 있어요." },
  { re: /(신고할|고소할|법적\s*(조치|대응))/, level: 2, why: "경고로 읽혀서 상대가 방어적으로 나올 수 있어요." },
  { re: /(씨발|시발|ㅅㅂ|좆|병신|ㅂㅅ|개새|꺼져|닥쳐|죽을래|죽여)/, level: 3, why: "욕설이나 위협으로 읽혀요. 관계가 크게 상할 수 있어요." },
  { re: /(진짜|정말|대체|도대체)(?=\s*[?!.]*\s*$|\s)/, level: 2, why: "강조하는 말이 짜증 섞인 느낌을 줄 수 있어요." },
  { re: /(ㅡㅡ|-_-|;;+|\.\.\.\.+|!{2,}|\?{2,})/, level: 2, why: "기호가 불편한 감정으로 읽힐 수 있어요." },
  { re: /(왜\s*(이제|아직|안|또))/, level: 2, why: "따지는 말투로 읽힐 수 있어요." },
  { re: /(언제\s*(갚|줄|보내|할)[^\s?]*\s*(거냐|건데|거야)?)/, level: 1, why: "기한이 없어서 상대가 미루기 쉬워요. 날짜를 정해 주면 분명해져요." },
  { re: /(맨날|항상|매번|또\s)/, level: 2, why: "'늘 그렇다'는 말은 상대를 탓하는 것처럼 들릴 수 있어요." },
  { re: /(알아서\s*해|됐어|됐고|그러던가|마음대로\s*해)/, level: 2, why: "대화를 끊어 버리는 말로 읽힐 수 있어요." },
  { re: /(감동입니다|대단하시네요|빨리도|잘하셨네요)/, level: 2, why: "상황에 따라 비꼬는 말로 읽힐 수 있어요." },
];

export function ruleCheck(message) {
  const issues = [];
  let max = 0;
  for (const r of RULES) {
    const m = message.match(r.re);
    if (m && !issues.some((i) => i.quote.includes(m[0]) || m[0].includes(i.quote))) {
      issues.push({ quote: m[0].trim(), why: r.why });
      max = Math.max(max, r.level);
    }
  }
  const signal = max >= 3 ? "red" : max >= 2 ? "yellow" : max === 1 ? "yellow" : "green";
  return { signal, issues: issues.slice(0, 3) };
}
