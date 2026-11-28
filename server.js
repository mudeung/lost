
app.get("/api/warnings", async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);

    if (!Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        Math.abs(lat) > 90 ||
        Math.abs(lon) > 180) {
      return res.status(400).json({
        status: "unverified",
        message: "GPS 좌표 오류"
      });
    }

    if (!process.env.KMA_KEY ||
        !process.env.KMA_STN_ID ||
        !process.env.KMA_AREA_CODE) {
      return res.json({
        status: "unverified",
        message: "기상청 인증키 또는 특보구역코드 미설정"
      });
    }

    const now = new Date(
      Date.now() + 9 * 60 * 60 * 1000
    );

    const today = now.toISOString()
      .slice(0, 10).replace(/-/g, "");

    const params = new URLSearchParams({
      serviceKey: process.env.KMA_KEY,
      pageNo: "1",
      numOfRows: "1000",
      dataType: "JSON",
      fromTmFc: today,
      toTmFc: today,
      areaCode: process.env.KMA_AREA_CODE,
      stnId: process.env.KMA_STN_ID
    });

    const url =
      "https://apis.data.go.kr/1360000/" +
      "WthrWrnInfoService/getWthrWrnCd?" +
      params.toString();

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error("기상청 API 응답 오류");
    }

    const json = await response.json();
    const result = json.response;

    if (result?.header?.resultCode !== "00") {
      throw new Error(
        result?.header?.resultMsg || "기상청 API 오류"
      );
    }

    const rows =
      result.body?.items?.item || [];

    const areaCode = process.env.KMA_AREA_CODE;

    // 같은 특보 종류에 대해 가장 최근 발표 상태만 유지
    const latest = new Map();

    for (const row of rows) {
      if (String(row.areaCode) !== String(areaCode)) {
        continue;
      }

      const key = String(row.warnVar);
      const old = latest.get(key);

      if (!old || String(row.tmFc) > String(old.tmFc)) {
        latest.set(key, row);
      }
    }

    const names = {
      1: "강풍",
      2: "호우",
      3: "한파",
      4: "건조",
      5: "폭풍해일",
      6: "풍랑",
      7: "태풍",
      8: "대설",
      9: "황사",
      12: "폭염"
    };

    const items = [];

    for (const row of latest.values()) {
      // 취소된 특보 또는 해제 상태 제외
      if (String(row.cancel) === "1") continue;

      const command = String(row.command);

      if (command === "2" || command === "8") {
        continue;
      }

      if (!["1", "3", "6", "7"].includes(command)) {
        continue;
      }

      items.push({
        title:
          (names[row.warnVar] || "기상특보") +
          (String(row.warnStress) === "1"
            ? " 경보" : " 주의보"),
        area: row.areaName || "",
        time: row.startTime || "",
        발표번호: row.tmSeq
      });
    }

    res.json({
      status: "verified",
      items,
      checkedAt: new Date().toLocaleString("ko-KR"),
      source: "기상청 기상특보 조회서비스"
    });

  } catch (error) {
    console.error("기상특보 오류:", error);

    res.json({
      status: "unverified",
      message: error.message,
      items: []
    });
  }
});
