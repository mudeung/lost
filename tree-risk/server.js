
import express from "express";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";

const app = express();

app.use(cors({
  origin: ["https://mudeung.github.io"]
}));

app.use(express.json({ limit: "20mb" }));

const API_KEY = process.env.GEMINI_API_KEY;

const MODEL =
  process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

if (!API_KEY) {
  console.error("GEMINI_API_KEY 환경변수가 없습니다.");
}

const ai = API_KEY
  ? new GoogleGenAI({ apiKey: API_KEY })
  : null;

const GRADES = ["정상", "관심", "주의", "위험", "긴급"];

app.get("/", (req, res) => {
  res.json({
    status: "ok",
    service: "tree-risk-ai"
  });
});

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    service: "tree-risk-ai",
    model: MODEL,
    geminiConfigured: !!ai
  });
});

// 이미지 데이터 검사
function imagePart(data) {
  if (!data || typeof data !== "string") return null;

  const match = data.match(
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/
  );

  if (!match) return null;

  return {
    inlineData: {
      mimeType: match[1],
      data: match[2]
    }
  };
}

// AI 분석
app.post("/api/tree-analysis", async (req, res) => {
  try {
    if (!ai) {
      return res.status(503).json({
        error: "Gemini API 키가 설정되지 않았습니다."
      });
    }

    const {
      code, tree, date, location, size,
      grade, change, action, risks,
      opinion, plan, beforeImage, afterImage
    } = req.body || {};

    if (!tree || typeof tree !== "string") {
      return res.status(400).json({
        error: "수목명을 입력하세요."
      });
    }

    const parts = [];

    const before = imagePart(beforeImage);
    const after = imagePart(afterImage);

    if (before) {
      parts.push({ text: "점검 전 사진입니다." });
      parts.push(before);
    }

    if (after) {
      parts.push({ text: "점검 후 사진입니다." });
      parts.push(after);
    }

    const riskList = Array.isArray(risks)
      ? risks.join(", ")
      : "선택된 위험요소 없음";

    const prompt = `
당신은 조경 및 수목 안전관리 보조 분석 AI입니다.

다음 자료를 바탕으로 위험수목 예비 분석을 실시하세요.

[기본정보]
관리번호: ${code || ""}
수종: ${tree}
점검일: ${date || ""}
위치: ${location || ""}
수목 크기 및 수령: ${size || ""}

[위험요소]
${riskList}

[담당자 평가]
위험등급: ${grade || ""}
변화 상태: ${change || ""}
조치 상태: ${action || ""}

[점검 의견]
${opinion || "없음"}

[기존 관리계획]
${plan || "없음"}

[분석 지침]

1. 전후 사진의 외관상 차이를 비교합니다.
2. 줄기 균열, 가지 파손, 기울기, 뿌리 노출 등을 관찰합니다.
3. 사진에 실제로 보이는 내용만 근거로 사용합니다.
4. 사진만으로 내부 부후나 구조적 안전성을 확정하지 않습니다.
5. 근거가 부족하면 추가 현장조사를 권고합니다.
6. 담당자 평가와 AI 추천등급을 구분합니다.
7. 긴급 위험이 의심되면 접근 통제 등 안전조치를 권고합니다.
8. 위험등급은 반드시 정상, 관심, 주의, 위험, 긴급 중 하나로 작성합니다.
9. 신뢰도는 높음, 보통, 낮음 중 하나로 작성합니다.
10. 관찰되지 않은 결함을 임의로 만들어내지 않습니다.

다음 JSON 형식으로만 답변하세요.

{
  "grade": "정상",
  "analysis": "종합 분석",
  "opinion": "점검 의견",
  "plan": "향후 조치 및 관리계획",
  "observations": ["관찰 사항"],
  "limitations": ["추가 확인 사항"],
  "confidence": "보통"
}
`;

    parts.push({ text: prompt });

    const response = await ai.models.generateContent({
      model: MODEL,
      contents: [{
        role: "user",
        parts
      }],
      config: {
        responseMimeType: "application/json",
        temperature: 0.2
      }
    });

    const result = JSON.parse(response.text);

    // 위험등급 검증
    if (!GRADES.includes(result.grade)) {
      result.grade = "관심";
    }

    // 결과 형식 검증
    const observations = Array.isArray(result.observations)
      ? result.observations
      : [];

    const limitations = Array.isArray(result.limitations)
      ? result.limitations
      : [];

    const confidence = ["높음", "보통", "낮음"].includes(result.confidence)
      ? result.confidence
      : "낮음";

    res.json({
      grade: result.grade,
      analysis: String(result.analysis || ""),
      opinion: String(result.opinion || ""),
      plan: String(result.plan || ""),
      observations,
      limitations,
      confidence
    });

  } catch (error) {
    console.error("Gemini 분석 오류:", error);

    res.status(500).json({
      error: "AI 분석에 실패했습니다. 서버 로그를 확인하세요."
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Tree AI server running on ${PORT}`);
});
