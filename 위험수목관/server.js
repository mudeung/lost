
import express from "express";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";

const app = express();

app.use(cors({
  origin: [
    "https://mudeung.github.io"
  ]
}));

app.use(express.json({ limit: "15mb" }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "tree-risk-ai" });
});

function imagePart(data) {
  if (!data) return null;

  const match = data.match(
    /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/
  );

  if (!match) return null;

  return {
    inlineData: {
      mimeType: match[1],
      data: match[2]
    }
  };
}

app.post("/api/tree-analysis", async (req, res) => {
  try {
    const {
      code, tree, date, location, size,
      grade, change, action, risks,
      opinion, plan, beforeImage, afterImage
    } = req.body;

    if (!tree) {
      return res.status(400).json({
        error: "수목명이 필요합니다."
      });
    }

    const parts = [];

    const before = imagePart(beforeImage);
    const after = imagePart(afterImage);

    if (before) {
      parts.push({ text: "점검 전 사진:" });
      parts.push(before);
    }

    if (after) {
      parts.push({ text: "점검 후 사진:" });
      parts.push(after);
    }

    const prompt = `
당신은 수목 안전관리 보조 분석 AI입니다.

다음 수목 점검자료를 분석하세요.

[수목 기본정보]
관리번호: ${code || ""}
수종: ${tree}
점검일: ${date || ""}
위치: ${location || ""}
크기 및 수령: ${size || ""}

[위험요소]
${(risks || []).join(", ") || "선택된 위험요소 없음"}

[현재 평가]
담당자 위험등급: ${grade}
변화 상태: ${change}
조치 상태: ${action}

[기존 점검 의견]
${opinion || "없음"}

[기존 관리계획]
${plan || "없음"}

[분석 지침]
1. 사진이 있으면 관찰 가능한 외관상 징후를 분석하세요.
2. 사진이 없으면 제공된 점검정보만 분석하세요.
3. 전후 사진이 모두 있으면 동일 부위의 변화 여부를 비교하세요.
4. 사진만으로 내부 부후나 구조적 안전성을 확정하지 마세요.
5. 근거가 불충분하면 추가 확인 필요라고 표시하세요.
6. 담당자 판단과 AI 추천등급을 구분하세요.
7. 긴급한 위험 징후가 의심되면 현장 안전조치와 전문가 확인을 권고하세요.

다음 JSON 형식으로만 답변하세요.

{
  "grade": "정상 또는 관심 또는 주의 또는 위험 또는 긴급",
  "analysis": "종합 분석 내용",
  "opinion": "행정 관리대장용 점검 의견",
  "plan": "향후 조치 및 관리계획",
  "observations": ["관찰 사항"],
  "limitations": ["분석 한계 및 추가 확인 사항"],
  "confidence": "높음 또는 보통 또는 낮음"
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
        responseMimeType: "application/json"
      }
    });

    const result = JSON.parse(response.text);

    const allowed = [
      "정상", "관심", "주의", "위험", "긴급"
    ];

    if (!allowed.includes(result.grade)) {
      result.grade = "추가 확인 필요";
    }

    res.json(result);

  } catch (error) {
    console.error("Gemini 분석 오류:", error);

    res.status(500).json({
      error: "AI 분석에 실패했습니다. 잠시 후 다시 시도하세요."
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Tree AI server running on ${PORT}`);
});

