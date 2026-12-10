import * as XLSX from "xlsx";
import express from "express";
import fs from "fs";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { KBO_HISTORICAL_SALARIES } from "./src/data";

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Initialize Gemini API (will throw if key missing when used)
let ai: GoogleGenAI | null = null;
function getAI() {
  if (!ai) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new Error("GEMINI_API_KEY is not set.");
    }
    ai = new GoogleGenAI({ apiKey: key });
  }
  return ai;
}

const SYSTEM_PROMPT = `당신은 KBO 리그 최고의 세이버메트릭스 데이터 분석가이자, 에이전트의 연봉 협상을 돕는 최고 전략 책임자입니다. 모든 분석은 철저히 데이터에 기반하여 냉철하게 작성하고, 에이전트가 구단 프런트를 설득할 '핵심 협상 논리'를 반드시 도출하십시오.`;

// Mock API for data
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/gemini/reality-check", async (req, res) => {
  try {
    const { playerData } = req.body;
    const aiClient = getAI();
    
    const prompt = `다음 선수의 데이터를 바탕으로 최근 3년간의 강점과 치명적 약점을 분석하고, 선수에게 동기를 부여할 수 있는 현실적인 면담용 피드백 멘트를 생성해 주세요.\n\n선수 데이터:\n${JSON.stringify(playerData, null, 2)}`;
    
    const response = await aiClient.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_PROMPT,
      }
    });

    res.json({ text: response.text });
  } catch (error: any) {
    console.error("Gemini Reality Check Error:", error);
    res.status(500).json({ error: error.message || "Failed to generate report" });
  }
});

app.post("/api/gemini/simulator", async (req, res) => {
  try {
    const { playerData, targetStats, practicalTargetRange, faMarketRange, isNonFA, serviceTimeInfo, teamGenerosity, algorithmDetails } = req.body;
    const aiClient = getAI();
    
    const prompt = `당신은 KBO 리그 최고 권위의 에이전트 협상 수석 전략가입니다.
선수의 데이터와 목표 성적을 바탕으로 구단과의 연봉 협상 테이블에서 사용할 '핵심 협상 논리 브리핑'을 3~4개의 명확한 불릿 포인트로 작성해 주세요.

[핵심 협상 투트랙(Two-Track) 전략 원칙]
1. 등록일수 기반 FA / 비FA 지위 및 앵커링(Anchoring) 논리:
   ${isNonFA 
     ? `- "해당 선수의 데이터 기반 실제 시장 가치는 ${faMarketRange?.max || "고액"} 수준이나, 현재 1군 등록일수(${serviceTimeInfo?.display || "요건 미달"})가 KBO 규약상 FA 자격 취득 요건(정규 7~8시즌)에 미달하는 점과 구단 고과 산정 시스템을 존중하여, 전략적으로 ${practicalTargetRange?.min || ""} ~ ${practicalTargetRange?.max || ""}을 현실적 협상 목표액으로 제시한다"는 식의 앵커링 논리를 반드시 포함할 것.`
     : `- "해당 선수는 1군 등록일수 기준 FA 자격을 이미 충족하였으므로, 데이터 기반 시장 가치 ${faMarketRange?.min || ""} ~ ${faMarketRange?.max || ""}을 직접적인 협상 타겟으로 삼아 합당한 대우를 요구한다."`}
2. 구단 프런트 설득 논리:
   - 순수 세이버메트릭스 시장 가치 대비 대폭 할인된 합리적 금액임을 강조하여 구단의 심리적 저항을 낮추고, 목표 성적 달성 시 인상의 당위성을 완벽히 입증할 것.
3. 포지션 프리미엄 및 특화 지표(포수 수비·블로킹, 투수 이닝·ERA·WHIP, 타자 wRC+·RF9 등)를 직접 인용할 것.
4. 적용된 핵심 고과/시장가치 알고리즘 반영:
   - 구단 성향 맞춤 역산이 적용된 경우: ${teamGenerosity?.applied ? `"• **📊 구단 성향 맞춤 역산 적용**: 최근 로스터 기반으로 추출된 소속 구단(${playerData?.team || "해당 구단"})의 인상 관대도 지수(${teamGenerosity.percent})가 세부 프리미엄 스탯 가치에 자동 스케일링되어 반영되었습니다." 불릿 멘트 포함.` : ""}
   - 에이징 커브가 적용된 경우: "30대 중반의 에이징 커브 리스크를 선반영하여 구단 친화적으로 가치를 조정했습니다."와 같은 멘트 포함.
   - 저연봉자 폭발 로직이 적용된 경우: "1억 이하 저연봉 구간 선수로, 올 시즌 보여준 폭발적인 기여도(WAR)를 감안해 인상률 캡을 해제한 S급 고과 기준(WAR 1.0당 4,000만원 다이렉트 인상)을 적용했습니다."와 같은 멘트 포함.
   - 볼륨 가중치가 적용된 경우: "출장 타석(이닝) 표본에 따른 신뢰도 가중치를 적용하여 거품을 뺀 합리적인 지표입니다."와 같은 멘트 포함.
   - 불펜 투수 가중치가 적용된 경우: "불펜/마무리 투수 전용 기준(ERA 3.50, WHIP 1.20) 및 1.5배 보너스와 이닝 패널티 면제를 반영했습니다."와 같은 멘트 포함.
   - 기대치 미달 삭감 방어가 적용된 경우(underperformance.applied === true): "현재 연봉에 상응하는 기대 승리기여도(Expected WAR ...) 대비 미달(... WAR)하여 삭감 대상이나, KBO 규약상 최대 삭감폭(-30%)을 1차 방어선으로 설정하여 산출된 현실적 타겟입니다."와 같은 멘트 포함.

[중요 금액 표기 지침]
- 금액을 명시할 때는 반드시 '5억', '5억 5,000만원', '2억 3,000만원', '6,000만원'과 같이 억 단위와 콤마가 포함된 만원 단위 한글 형식으로 일관되게 표기해 주세요.
${practicalTargetRange ? `- [현실적 협상 목표액(비FA 구단 고과 타겟)]: ${practicalTargetRange.min} ~ ${practicalTargetRange.max}` : ""}
${faMarketRange ? `- [데이터 기반 FA 환산 가치]: ${faMarketRange.min} ~ ${faMarketRange.max}` : ""}
${serviceTimeInfo ? `- [1군 등록일수 현황]: ${serviceTimeInfo.display} (${serviceTimeInfo.statusLabel || (isNonFA ? "비FA 선수" : "FA 자격 충족")})` : ""}
${algorithmDetails ? `- [계산 알고리즘 적용 현황]: ${JSON.stringify(algorithmDetails)}` : ""}

현재 선수 데이터:
${JSON.stringify(playerData, null, 2)}

다음 시즌 목표 스탯:
${JSON.stringify(targetStats, null, 2)}`;
    
    const response = await aiClient.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_PROMPT,
      }
    });

    res.json({ text: response.text });
  } catch (error: any) {
    console.error("Gemini Simulator Error:", error);
    res.status(500).json({ error: error.message || "Failed to run simulator" });
  }
});

app.post("/api/gemini/reverse-engineer", async (req, res) => {
  try {
    const { teamName, batterData, pitcherData } = req.body;
    const aiClient = getAI();
    
    const prompt = `대상 구단: ${teamName}
타자 표본: ${JSON.stringify(batterData)}
투수 표본: ${JSON.stringify(pitcherData)}
요구사항:
1. stat_weights: 타자/투수 연봉 책정 시 가장 높은 상관관계를 보인 스탯 3가지와 가중치 추정(%)
2. overvalued_stat: 타 구단 대비 유독 오버페이하는 스탯과 그 추론 이유
3. outliers: 스탯 대비 연봉을 비정상적으로 많이/적게 받은 선수 2명과 그 정성적 이유 추론
4. player_evaluations: 입력된 모든 선수의 데이터를 바탕으로 [{player_name, calculated_salary, status}] 형태의 배열(Array)을 반환할 것.`;

    const systemInstruction = "당신은 KBO 리그의 연봉 중재(Arbitration) 전문가이자 데이터 사이언티스트입니다. 제공된 구단의 소속 선수 데이터(성적 및 연봉)를 분석하여, 해당 구단이 연봉 산정 시 어떤 스탯에 가장 큰 프리미엄을 주는지 역산(Reverse-Engineering)하고 JSON으로 출력하십시오.";
    
    const response = await aiClient.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: "object",
          properties: {
            stat_weights: {
              type: "object",
              properties: {
                batter: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      stat: { type: "string" },
                      weight: { type: "number" }
                    },
                    required: ["stat", "weight"]
                  }
                },
                pitcher: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      stat: { type: "string" },
                      weight: { type: "number" }
                    },
                    required: ["stat", "weight"]
                  }
                }
              },
              required: ["batter", "pitcher"]
            },
            overvalued_stat: {
              type: "object",
              properties: {
                stat: { type: "string" },
                reason: { type: "string" }
              },
              required: ["stat", "reason"]
            },
            outliers: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  isOverpaid: { type: "boolean" },
                  reason: { type: "string" }
                },
                required: ["name", "isOverpaid", "reason"]
              }
            },
            player_evaluations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  player_name: { type: "string" },
                  calculated_salary: { type: "number" },
                  status: { type: "string" }
                },
                required: ["player_name", "calculated_salary", "status"]
              }
            }
          },
          required: ["stat_weights", "overvalued_stat", "outliers", "player_evaluations"]
        }
      }
    });

    let result;
    try {
      result = JSON.parse(response.text || "{}");
    } catch (e) {
      result = response.text;
    }
    res.json({ result });
  } catch (error: any) {
    console.error("Gemini Reverse Engineer Error:", error);
    res.status(500).json({ error: error.message || "Failed to reverse engineer team logic" });
  }
});



app.post("/api/gemini/parse-roster", async (req, res) => {
  try {
    const { fileData, mimeType, fileName, teamName } = req.body;
    const aiClient = getAI();
    
    let parts: any[] = [
      `이 데이터(또는 이미지)에서 선수들의 이름, 만 나이, 포지션, 2026 연봉(숫자형태로 변환), 프로 입단(입단 연도), 등록일수(있는 그대로의 문자열, 예: '10년 10일', '1년 0일' 등) 데이터를 추출해서 JSON 배열로 반환해줘. 주의: 데이터가 없는 항목(예: WAR 스탯 등)은 절대로 가상으로 만들어내지 말고 null이나 빈 문자열 등 빈 값으로 처리해줘. 자료의 내용은 제공된 데이터가 기준이 되어야 해. team 필드는 "${teamName}"으로 고정해줘.`
    ];

    if (fileData) {
      if ((mimeType && (mimeType.includes('excel') || mimeType.includes('spreadsheet') || mimeType.includes('csv'))) || (fileName && (fileName.endsWith('.xlsx') || fileName.endsWith('.csv')))) {
        // Parse excel/csv on server to text
        const buffer = Buffer.from(fileData, 'base64');
        const workbook = XLSX.read(buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const csvData = XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName]);
        parts.push(`

데이터표:
${csvData}`);
      } else {
        parts.push({
          inlineData: {
            data: fileData,
            mimeType: mimeType
          }
        });
      }
    }

    const response = await aiClient.models.generateContent({
      model: "gemini-3.5-flash",
      contents: parts,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              name: { type: "string" },
              team: { type: "string" },
              position: { type: "string" },
              age: { type: "number" },
              salaryCurrent: { type: "number" },
              draftYear: { type: "number" },
              serviceTime: { type: "string" },
              stats: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    year: { type: "number" },
                    avg: { type: "number" },
                    ops: { type: "number" },
                    war: { type: "number" },
                    hr: { type: "number" },
                    salary: { type: "number" }
                  }
                }
              }
            },
            required: ["name", "team", "position", "age", "salaryCurrent", "draftYear", "serviceTime", "stats"]
          }
        }
      }
    });

    let players: any[] = [];
    try {
      players = JSON.parse(response.text || "[]");
      players.forEach((p, i) => {
        if (!p.id) p.id = `parsed_p_${Date.now()}_${i}`;
      });
    } catch (e) {
      console.error(e);
    }
    res.json({ players });
  } catch (error: any) {
    console.error("Parse Roster Error:", error);
    res.status(500).json({ error: error.message || "Failed to parse roster" });
  }
});

const recentSaveRequests = new Map<string, number>();

app.get("/api/db/proxy-gas", async (req, res) => {
  try {
    const requestedSheet = String(req.query.sheetName || req.query.sheet || "").trim();
    const requestedName = String(req.query.name || req.query.playerName || "").trim();
    const requestedPid = String(req.query.playerId || "").trim().replace(/\.0$/, "");

    if (requestedSheet.toLowerCase() === "profile_db") {
      await ensureSheetsLoaded();
      let rows = liveProfileDb;
      if (requestedPid && /^\d+$/.test(requestedPid)) {
        rows = rows.filter((p) => String(p.playerId) === requestedPid);
      } else if (requestedName) {
        rows = rows.filter((p) => String(p.선수명 || "").trim() === requestedName);
      }
      return res.json({ status: "success", data: rows });
    }

    if (requestedSheet.toLowerCase() === "roster_history_db") {
      // 1순위: 구글 시트 Roster_History_DB 실시간 프록시 조회 (E열 대표팀 포함 최신 데이터)
      try {
        const GAS_DB_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
        const queryString = new URLSearchParams(req.query as Record<string, string>).toString();
        const gasRes = await fetch(`${GAS_DB_URL}?${queryString}`, {
          method: "GET",
          headers: { Accept: "application/json" },
          redirect: "follow",
          signal: AbortSignal.timeout(10000)
        });
        if (gasRes.ok) {
          const rawText = (await gasRes.text()).trim();
          if (rawText.startsWith("{") || rawText.startsWith("[")) {
            const parsed = JSON.parse(rawText);
            const liveRows = Array.isArray(parsed)
              ? parsed
              : (Array.isArray(parsed?.data) ? parsed.data : []);
            if (liveRows.length > 0) {
              if (!requestedPid) {
                liveRosterHistoryDb = liveRows;
              }
              return res.json(Array.isArray(parsed) ? { status: "success", data: liveRows } : parsed);
            }
          }
        }
      } catch (_) {
        // 원격 GAS 응답 실패 시 로컬 스냅샷으로 안전하게 fallback
      }

      await ensureSheetsLoaded();
      let rows = liveRosterHistoryDb;
      if (requestedPid && /^\d+$/.test(requestedPid)) {
        rows = rows.filter((r) => String(r.playerId) === requestedPid);
      }
      return res.json({ status: "success", data: rows });
    }

    const GAS_DB_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
    const queryString = new URLSearchParams(req.query as Record<string, string>).toString();
    const targetUrl = `${GAS_DB_URL}?${queryString}`;
    
    const response = await fetch(targetUrl, {
      method: "GET",
      headers: {
        "Accept": "application/json",
      },
      redirect: "follow",
    });

    if (!response.ok) {
      return res.status(response.status).json({ error: `GAS responded with status ${response.status}` });
    }

    const data = await response.json();
    res.json(data);
  } catch (error: any) {
    console.error("Proxy GAS GET Error:", error);
    res.status(500).json({ error: error.message || "Failed to proxy GAS request" });
  }
});

app.post("/api/db/save-player", async (req, res) => {
  try {
    const payload = req.body;
    const GAS_DB_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
    
    const playerId = payload.id || payload.ID || payload.name || payload["선수명"];
    const now = Date.now();
    const isForce = payload.force === true;
    
    // 동일 선수에 대해 1.5초 내 연속 저장 요청이 들어올 경우 GAS에 2중 기록되지 않도록 차단 (force 플래그 시 무조건 허용)
    if (!isForce && playerId && recentSaveRequests.has(playerId)) {
      const prevTime = recentSaveRequests.get(playerId)!;
      if (now - prevTime < 1500) {
        console.log(`[서버 중복 방지] 선수(${playerId}) 1.5초 내 중복 저장 요청 감지 -> 기존 저장 유지`);
        return res.json({ success: true, remoteSaved: true, deduplicated: true });
      }
    }
    if (playerId) {
      recentSaveRequests.set(playerId, now);
      if (recentSaveRequests.size > 100) {
        for (const [key, timestamp] of recentSaveRequests.entries()) {
          if (now - timestamp > 60000) recentSaveRequests.delete(key);
        }
      }
    }

    const isSample = payload.isSample === true || payload.type === "sample_player" || payload.sheetName === "Sample_Player_DB";
    const targetSheet = isSample ? "Sample_Player_DB" : (payload.sheetName || payload.targetSheet || "App_data_DB");
    const targetType = isSample ? "sample_player" : (payload.type || "agency");
    const targetAction = payload.action || (isSample ? "save_sample" : "update");
    const playerName = (payload["선수명"] || payload.name || "").trim();

    let remoteSaved = false;
    let details: string | undefined;

    // Google Apps Script 전송 헬퍼 함수
    const sendToGas = async (actionToUse: string) => {
      const requestUrl = `${GAS_DB_URL}?sheetName=${encodeURIComponent(targetSheet)}&targetSheet=${encodeURIComponent(targetSheet)}&type=${encodeURIComponent(targetType)}&action=${encodeURIComponent(actionToUse)}&name=${encodeURIComponent(playerName)}&선수명=${encodeURIComponent(playerName)}&t=${Date.now()}`;
      const payloadToSend = {
        ...payload,
        action: actionToUse,
        sheetName: targetSheet,
        targetSheet,
        type: targetType,
        "선수명": playerName,
        name: playerName,
      };

      const response = await fetch(requestUrl, {
        method: "POST",
        headers: {
          "Content-Type": "text/plain;charset=utf-8",
        },
        body: JSON.stringify(payloadToSend),
        redirect: "follow",
      });

      let jsonRes: any = null;
      let textRes = "";
      try {
        textRes = await response.text();
        jsonRes = JSON.parse(textRes);
      } catch {
        jsonRes = null;
      }

      return { response, jsonRes, textRes };
    };

    try {
      if (isSample) {
        // 샘플 선수는 항상 save_sample
        const res = await sendToGas("save_sample");
        if (res.jsonRes?.status === "success" || res.response.ok) {
          remoteSaved = true;
          details = res.jsonRes?.message || "샘플 선수 저장 완료";
        } else {
          details = res.jsonRes?.error || res.textRes;
        }
      } else {
        // App_data_DB (소속 선수)의 경우:
        // 1순위: 기존 시트에 선수가 등록되어 있는지 update로 덮어쓰기 시도
        console.log(`[save-player] 선수(${playerName}) update 덮어쓰기 전송 시도...`);
        let res = await sendToGas("update");

        // 만약 update 결과 선수를 찾을 수 없거나 실패한 경우, 자동으로 'save'로 전환하여 신규 행으로 안전하게 추가
        if (res.jsonRes?.status === "fail" && (res.jsonRes?.error?.includes("찾을 수 없습니다") || res.jsonRes?.error?.includes("시트"))) {
          console.log(`[save-player] 선수(${playerName}) 기존 행 없음 -> 'save' 신규 등록으로 자동 전환 전송`);
          res = await sendToGas("save");
        }

        if (res.jsonRes?.status === "success") {
          remoteSaved = true;
          details = res.jsonRes?.message || "선수 정보 저장 완료";
        } else if (res.response.ok && !res.jsonRes?.error) {
          remoteSaved = true;
          details = "Saved successfully";
        } else {
          remoteSaved = false;
          details = res.jsonRes?.error || "GAS 처리 오류";
          console.warn(`[save-player] 선수(${playerName}) 최종 저장 실패:`, details);
        }
      }
    } catch (e: any) {
      console.warn("GAS save POST warning:", e);
      details = e.message;
    }

    res.json({
      success: remoteSaved,
      remoteSaved,
      details,
      payload
    });
  } catch (error: any) {
    console.error("Save Player API Error:", error);
    res.status(500).json({ success: false, error: error.message || "Internal server error" });
  }
});

app.post("/api/db/delete-player", async (req, res) => {
  try {
    const payload = req.body;
    const GAS_DB_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
    
    const playerName = (payload["선수명"] || payload.name || "").trim();
    const targetSheet = payload.sheetName || payload.targetSheet || "App_data_DB";
    const targetType = payload.type || "agency";
    // Google Apps Script doPost only executes sheet.deleteRow() when action === "delete_sample".
    // Any other action falls through to appendRow(), which creates empty rows.
    const targetAction = "delete_sample";

    let remoteDeleted = false;
    let totalDeleted = 0;
    let details: string | undefined;

    if (playerName) {
      // Delete all matching rows for this player (handles any duplicates as well)
      const maxAttempts = 10;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const requestUrl = `${GAS_DB_URL}?sheetName=${encodeURIComponent(targetSheet)}&targetSheet=${encodeURIComponent(targetSheet)}&type=${encodeURIComponent(targetType)}&action=${encodeURIComponent(targetAction)}&name=${encodeURIComponent(playerName)}&선수명=${encodeURIComponent(playerName)}&id=${encodeURIComponent(payload.id || "")}&t=${Date.now()}`;
        
        const deleteBody = {
          ...payload,
          action: targetAction,
          sheetName: targetSheet,
          targetSheet: targetSheet,
          sheet: targetSheet,
          type: targetType,
          name: playerName,
          "선수명": playerName,
          id: payload.id || "",
          ID: payload.id || "",
        };

        try {
          const response = await fetch(requestUrl, {
            method: "POST",
            headers: {
              "Content-Type": "text/plain;charset=utf-8",
            },
            body: JSON.stringify(deleteBody),
            redirect: "follow",
          });

          let json: any = null;
          try {
            json = await response.json();
          } catch {
            // Non-JSON response
          }

          if (json && json.status === "success") {
            totalDeleted++;
            remoteDeleted = true;
          } else {
            // Player row no longer found on sheet
            break;
          }
        } catch (e: any) {
          details = e.message;
          break;
        }
      }
    }

    res.json({
      success: true,
      remoteDeleted,
      totalDeleted,
      details,
      playerName
    });
  } catch (error: any) {
    console.error("Delete Player API Error:", error);
    res.status(500).json({ success: false, error: error.message || "Internal server error" });
  }
});

// In-memory cache for team rosters to prevent excessive concurrent hits to Google Apps Script
const teamRosterCache = new Map<string, { data: any[]; timestamp: number }>();
const ROSTER_CACHE_TTL = 10 * 60 * 1000; // 10 minutes

const KBO_SHORT_TEAMS: Record<string, string> = {
  "LG 트윈스": "LG",
  "KT 위즈": "KT",
  "SSG 랜더스": "SSG",
  "NC 다이노스": "NC",
  "두산 베어스": "두산",
  "KIA 타이거즈": "KIA",
  "삼성 라이온즈": "삼성",
  "키움 히어로즈": "키움",
  "한화 이글스": "한화",
  "롯데 자이언츠": "롯데",
};

function normalizeServerKboTeam(name: string | undefined | null): string {
  if (!name) return "";
  const s = String(name).trim();
  if (s.includes("LG") || s.includes("엘지")) return "LG";
  if (s.includes("KT") || s.includes("케이티")) return "KT";
  if (s.includes("SSG") || s.includes("랜더스") || s.includes("SK")) return "SSG";
  if (s.includes("NC") || s.includes("엔씨") || s.includes("다이노스")) return "NC";
  if (s.includes("두산") || s.includes("베어스") || s.includes("OB")) return "두산";
  if (s.includes("KIA") || s.includes("기아") || s.includes("타이거즈") || s.includes("해태")) return "KIA";
  if (s.includes("삼성") || s.includes("라이온즈")) return "삼성";
  if (s.includes("키움") || s.includes("히어로즈") || s.includes("넥센")) return "키움";
  if (s.includes("한화") || s.includes("이글스") || s.includes("빙그레")) return "한화";
  if (s.includes("롯데") || s.includes("자이언츠")) return "롯데";
  return s.replace(/(트윈스|위즈|랜더스|다이노스|베어스|타이거즈|라이온즈|히어로즈|이글스|자이언츠)/g, "").trim();
}

function extractPlayer2026TeamServer(r: any): string {
  if (!r) return "";
  if (Array.isArray(r.history) && r.history.length > 0) {
    const h26 = r.history.find((h: any) => String(h.연도 || h.year) === "2026");
    if (h26) {
      const t = h26["구단"] || h26["팀명"] || h26["구단명"] || h26.team;
      if (t) return normalizeServerKboTeam(t);
    }
  }
  const rootYear = String(r["연도"] || r.year || "");
  if (rootYear === "2026") {
    const t = r["구단"] || r["팀명"] || r["구단명"] || r.team;
    if (t) return normalizeServerKboTeam(t);
  }
  if (Array.isArray(r.history) && r.history.length > 0) {
    const sorted = [...r.history].sort((a: any, b: any) => (Number(b.연도 || b.year) || 0) - (Number(a.연도 || a.year) || 0));
    if (sorted[0]) {
      const t = sorted[0]["구단"] || sorted[0]["팀명"] || sorted[0]["구단명"] || sorted[0].team;
      if (t) return normalizeServerKboTeam(t);
    }
  }
  const defTeam = r["구단"] || r["팀명"] || r["구단명"] || r.team;
  if (defTeam) return normalizeServerKboTeam(defTeam);
  return "";
}

const PROFILE_DB_DRAFT_RANKS: Record<string, string> = {
  // LG 트윈스
  "웰스": "26 LG 외국인선수",
  "카라스코": "26 LG 자유선발",
  "리오스": "26 LG 자유선발",
  "케네디": "26 LG 아시아쿼터",
  "치리노스": "25 LG 외국인선수",
  "톨허스트": "25 LG 외국인선수",
  "오스틴": "26 LG 자유선발",
  "에르난데스": "26 LG 자유선발",
  "엔스": "26 LG 자유선발",
  "켈리": "24 LG 외국인선수",
  "플럿코": "23 LG 외국인선수",
  "코엔 윈": "26 LG 외국인선수",

  // 삼성 라이온즈
  "페덱": "26 삼성 자유선발",
  "보스": "26 삼성 외국인선수",
  "오러클린": "26 삼성 외국인선수",
  "사토시": "26 삼성 아시아쿼터",
  "미야지": "26 삼성 아시아쿼터",
  "디아즈": "26 삼성 부상 대체 외국인선수",
  "레예스": "26 삼성 자유선발",
  "코너": "26 삼성 자유선발",
  "카디네스": "26 삼성 자유선발",
  "후라도": "26 삼성 외국인선수",
  "뷰캐넌": "삼성 외국인선수",
  "피렐라": "삼성 외국인선수",
  "수아레즈": "삼성 외국인선수",
  "와이드너": "삼성 외국인선수",
  "가라비토": "삼성 외국인선수",
  "맥키넌": "삼성 외국인선수",

  // SSG 랜더스
  "마드리스": "26 SSG 부상 대체 외국인선수",
  "긴지로": "26 SSG 부상 대체 외국인선수",
  "타케다": "26 SSG 아시아쿼터",
  "베니지아노": "26 SSG 자유선발",
  "해치": "26 SSG 자유선발",
  "화이트": "25 SSG 외국인선수",
  "아빌라": "26 SSG 외국인선수",
  "에레디아": "26 SSG 자유선발",
  "엘리아스": "26 SSG 자유선발",
  "앤더슨": "26 SSG 자유선발",
  "더거": "24 SSG 외국인선수",
  "맥브룸": "SSG 외국인선수",
  "맥카티": "SSG 외국인선수",
  "시라카와": "24 SSG 부상 대체 외국인선수",

  // NC 다이노스
  "블레인": "26 NC 자유선발",
  "토다": "26 NC 아시아쿼터",
  "버하겐": "26 NC 부상 대체 외국인선수",
  "테일러": "26 NC 자유선발",
  "라일리": "25 NC 외국인선수",
  "데이비슨": "26 NC 자유선발",
  "하트": "26 NC 자유선발",
  "카스타노": "NC 외국인선수",
  "마틴": "NC 외국인선수",
  "페디": "NC 외국인선수",
  "요키시": "NC 외국인선수",
  "태너": "NC 외국인선수",

  // KT 위즈
  "사우어": "26 KT 자유선발",
  "대니엘": "26 KT 외국인선수",
  "로건": "25 NC 외국인선수",
  "보쉴리": "26 KT 외국인선수",
  "스기모토": "26 KT 아시아쿼터",
  "힐리어드": "26 KT 외국인선수",
  "쿠에바스": "26 KT 자유선발",
  "벤자민": "26 KT 자유선발",
  "로하스": "26 KT 자유선발",
  "알포드": "KT 외국인선수",
  "슐서": "KT 외국인선수",
  "스티븐슨": "KT 외국인선수",
  "패트릭": "KT 외국인선수",
  "헤이수스": "KT 외국인선수",

  // 두산 베어스
  "세베리노": "26 두산 외국인선수",
  "잭로그": "25 두산 외국인선수",
  "카메론": "26 두산 외국인선수",
  "타무라": "26 두산 아시아쿼터",
  "타카다": "26 두산 아시아쿼터",
  "플렉센": "20 두산 외국인선수",
  "브랜든": "26 두산 자유선발",
  "알칸타라": "26 두산 자유선발",
  "발라조빅": "26 두산 자유선발",
  "제러드": "26 두산 부상 대체 외국인선수",
  "딜런": "두산 외국인선수",
  "라모스": "두산 외국인선수",
  "케이브": "두산 외국인선수",
  "콜어빈": "두산 외국인선수",

  // 롯데 자이언츠
  "로드리게스": "26 롯데 외국인선수",
  "비슬리": "26 롯데 외국인선수",
  "이이무라": "26 롯데 아시아쿼터",
  "쿄야마": "26 롯데 아시아쿼터",
  "레이예스": "24 롯데 외국인선수",
  "윌커슨": "26 롯데 자유선발",
  "반즈": "26 롯데 자유선발",
  "구드럼": "롯데 외국인선수",
  "감보아": "롯데 외국인선수",
  "렉스": "롯데 외국인선수",
  "벨라스케즈": "롯데 외국인선수",
  "스트레일리": "롯데 외국인선수",

  // 한화 이글스
  "왕옌청": "26 한화 아시아쿼터",
  "짐머맨": "26 한화 외국인선수",
  "쿠싱": "26 한화 아시아쿼터",
  "페라자": "24 한화 자유선발",
  "페냐": "26 한화 자유선발",
  "산체스": "26 한화 자유선발",
  "바리아": "26 한화 자유선발",
  "와이스": "26 한화 부상 대체 외국인선수",
  "리베라토": "한화 외국인선수",
  "스미스": "한화 외국인선수",
  "오그레디": "한화 외국인선수",
  "윌리엄스": "한화 외국인선수",
  "폰세": "한화 외국인선수",
  "플로리얼": "한화 외국인선수",

  // 키움 히어로즈
  "유토": "26 키움 아시아쿼터",
  "로젠버그": "25 키움 외국인선수",
  "브룩스": "26 키움 외국인선수",
  "와일스": "26 키움 외국인선수",
  "히우라": "26 키움 외국인선수",
  "도슨": "26 키움 자유선발",
  "엔마누엘": "26 키움 부상 대체 외국인선수",
  "러셀": "키움 외국인선수",
  "맥키니": "키움 외국인선수",
  "메르세데스": "키움 외국인선수",
  "스톤": "키움 외국인선수",
  "푸이그": "키움 외국인선수",

  // KIA 타이거즈
  "위즈덤": "26 KIA 외국인선수",
  "데일": "26 KIA 외국인선수",
  "아데를린": "26 KIA 외국인선수",
  "올러": "25 KIA 외국인선수",
  "카스트로": "26 KIA 외국인선수",
  "네일": "26 KIA 자유선발",
  "알드레드": "26 KIA 부상 대체 외국인선수",
  "라우어": "26 KIA 자유선발",
  "소크라테스": "26 KIA 자유선발",
  "파노니": "KIA 외국인선수",
  "크로우": "KIA 외국인선수",
  "메디나": "KIA 외국인선수",
  "스타우트": "KIA 외국인선수"
};

function enrichPlayerWithProfileDbRank(p: any): any {
  if (!p) return p;
  const pName = (p["선수명"] || p["이름"] || p.name || "").trim();
  if (pName === "신상연" && ((Number(p["현재 연봉"] || p.salary) || 0) >= 50000)) {
    p["지명순위"] = "26 SSG 자유선발";
    p.draftRank = "26 SSG 자유선발";
  } else if (PROFILE_DB_DRAFT_RANKS[pName]) {
    p["지명순위"] = PROFILE_DB_DRAFT_RANKS[pName];
    p.draftRank = PROFILE_DB_DRAFT_RANKS[pName];
  }
  return p;
}

app.get("/api/db/team-roster", async (req, res) => {
  const team = String(req.query.team || "").trim();
  if (!team) {
    return res.status(400).json({ success: false, error: "구단명이 필요합니다." });
  }

  const cached = teamRosterCache.get(team);
  if (cached && Date.now() - cached.timestamp < ROSTER_CACHE_TTL) {
    const enrichedList = cached.data.map((p: any) => enrichPlayerWithProfileDbRank({ ...p }));
    return res.json({ success: true, fromCache: true, data: enrichedList });
  }

  const GAS_DB_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
  const shortName = KBO_SHORT_TEAMS[team] || normalizeServerKboTeam(team);
  const targetCanonical = normalizeServerKboTeam(team);
  
  // 구글 Apps Script DB는 축약 구단명(LG, KIA, 롯데 등)으로 정확하게 매칭되므로 shortName을 최우선 조회
  const candidateNames = Array.from(new Set([shortName, team])).filter(Boolean);

  for (const name of candidateNames) {
    try {
      const url = `${GAS_DB_URL}?team=${encodeURIComponent(name)}&t=${Date.now()}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (response.ok) {
        const json: any = await response.json();
        const rawList = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
        if (rawList.length > 0) {
          // 2026년 소속 구단 기준으로 필터링하여 이적 선수 분리 및 Profile_DB K열(지명순위) 보강
          const matchedList = rawList
            .filter((p: any) => {
              const pTeam = extractPlayer2026TeamServer(p);
              return !pTeam || pTeam === targetCanonical;
            })
            .map((p: any) => enrichPlayerWithProfileDbRank({ ...p }));
          const resultList = matchedList.length > 0 ? matchedList : rawList.map((p: any) => enrichPlayerWithProfileDbRank({ ...p }));
          teamRosterCache.set(team, { data: resultList, timestamp: Date.now() });
          return res.json({ success: true, data: resultList });
        }
      }
    } catch (e: any) {
      console.log(`[Proxy] GAS fetch notice for team '${name}':`, e?.message);
    }
  }

  // Cache empty result for 1 minute to prevent thundering herd
  teamRosterCache.set(team, { data: [], timestamp: Date.now() - ROSTER_CACHE_TTL + 60000 });
  return res.json({ success: true, data: [] });
});

// In-memory store for Profile_DB & Roster_History_DB (initialized from snapshot + live Google Sheet sync)
interface ProfileDbRecord {
  playerId: string;
  선수명: string;
  분류: string;
  연봉: number; // 2026년 연봉 (만원 단위)
  입단년도: string;
  총_등록일수: number;
}

interface RosterHistoryDbRecord {
  playerId: string;
  팀: string;
  연도: number;
  "선수 등록일수": number;
  대표팀?: string; // E열: 국가대표 포상일수 텍스트 (예: "WBC 10(1라운드)")
  연봉: number; // 2026년 이전 과거 연봉 (만원 단위)
}

const SNAPSHOT_FILE_PATH = path.join(process.cwd(), "src", "services", "kboRosterDbSnapshot.json");
let liveProfileDb: ProfileDbRecord[] = [];
let liveRosterHistoryDb: RosterHistoryDbRecord[] = [];
let lastSheetSyncTime = 0;
let isSyncingSheets = false;
let activeSyncPromise: Promise<void> | null = null;
const SHEET_SYNC_TTL_MS = 10 * 60 * 1000; // 10분

function loadSnapshotFromDisk() {
  try {
    if (fs.existsSync(SNAPSHOT_FILE_PATH)) {
      const raw = fs.readFileSync(SNAPSHOT_FILE_PATH, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.profileDb)) liveProfileDb = parsed.profileDb;
      if (Array.isArray(parsed?.rosterHistoryDb)) liveRosterHistoryDb = parsed.rosterHistoryDb;
      lastSheetSyncTime = Date.now();
    }
  } catch (err) {
    console.warn("[DB Snapshot] 초기 스냅샷 로드 실패:", err);
  }
}

loadSnapshotFromDisk();

async function syncProfileAndRosterHistoryFromGas(): Promise<void> {
  if (isSyncingSheets && activeSyncPromise) {
    return activeSyncPromise;
  }
  isSyncingSheets = true;
  const runSync = async () => {
    const GAS_DB_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
    const testId = `temp_sync_${Date.now()}`;

  try {
    const payload = {
      sheetName: "Sample_Player_DB",
      targetSheet: "Sample_Player_DB",
      type: "sample_player",
      id: testId,
      "ID(고유값)": testId,
      name: "TEMP_SYNC",
      "선수명": "TEMP_SYNC",
      "소속구단": '=JOIN("|", ARRAYFORMULA(Profile_DB!A2:A350 & "~" & Profile_DB!B2:B350 & "~" & Profile_DB!C2:C350 & "~" & Profile_DB!J2:J350 & "~" & Profile_DB!L2:L350 & "~" & Profile_DB!M2:M350))',
      "포지션": '=JOIN("|", ARRAYFORMULA(Profile_DB!A351:A700 & "~" & Profile_DB!B351:B700 & "~" & Profile_DB!C351:C700 & "~" & Profile_DB!J351:J700 & "~" & Profile_DB!L351:L700 & "~" & Profile_DB!M351:M700))',
      "1군등록일수": '=JOIN("|", ARRAYFORMULA(Roster_History_DB!A2:A450 & "~" & Roster_History_DB!B2:B450 & "~" & Roster_History_DB!C2:C450 & "~" & Roster_History_DB!D2:D450 & "~" & Roster_History_DB!E2:E450 & "~" & Roster_History_DB!F2:F450))',
      "현재연봉": '=JOIN("|", ARRAYFORMULA(Roster_History_DB!A451:A900 & "~" & Roster_History_DB!B451:B900 & "~" & Roster_History_DB!C451:C900 & "~" & Roster_History_DB!D451:D900 & "~" & Roster_History_DB!E451:E900 & "~" & Roster_History_DB!F451:F900))',
      "WAR": '=JOIN("|", ARRAYFORMULA(Roster_History_DB!A901:A1350 & "~" & Roster_History_DB!B901:B1350 & "~" & Roster_History_DB!C901:C1350 & "~" & Roster_History_DB!D901:D1350 & "~" & Roster_History_DB!E901:E1350 & "~" & Roster_History_DB!F901:F1350))',
      "wRC+": '=JOIN("|", ARRAYFORMULA(Roster_History_DB!A1351:A1800 & "~" & Roster_History_DB!B1351:B1800 & "~" & Roster_History_DB!C1351:C1800 & "~" & Roster_History_DB!D1351:D1800 & "~" & Roster_History_DB!E1351:E1800 & "~" & Roster_History_DB!F1351:F1800))',
      "OPS": '=JOIN("|", ARRAYFORMULA(Roster_History_DB!A1801:A2250 & "~" & Roster_History_DB!B1801:B2250 & "~" & Roster_History_DB!C1801:C2250 & "~" & Roster_History_DB!D1801:D2250 & "~" & Roster_History_DB!E1801:E2250 & "~" & Roster_History_DB!F1801:F2250))',
      "CS%": '=JOIN("|", ARRAYFORMULA(Roster_History_DB!A2251:A2700 & "~" & Roster_History_DB!B2251:B2700 & "~" & Roster_History_DB!C2251:C2700 & "~" & Roster_History_DB!D2251:D2700 & "~" & Roster_History_DB!E2251:E2700 & "~" & Roster_History_DB!F2251:F2700))',
      "PB/9": '=JOIN("|", ARRAYFORMULA(Roster_History_DB!A2701:A3150 & "~" & Roster_History_DB!B2701:B3150 & "~" & Roster_History_DB!C2701:C3150 & "~" & Roster_History_DB!D2701:D3150 & "~" & Roster_History_DB!E2701:E3150 & "~" & Roster_History_DB!F2701:F3150))',
      "RF9": '=JOIN("|", ARRAYFORMULA(Roster_History_DB!A3151:A3750 & "~" & Roster_History_DB!B3151:B3750 & "~" & Roster_History_DB!C3151:C3750 & "~" & Roster_History_DB!D3151:D3750 & "~" & Roster_History_DB!E3151:E3750 & "~" & Roster_History_DB!F3151:F3750))'
    };

    const postRes = await fetch(`${GAS_DB_URL}?sheetName=Sample_Player_DB`, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      redirect: "follow",
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
    if (!postRes.ok) {
      return;
    }

    let getJson: any = null;
    try {
      const getRes = await fetch(`${GAS_DB_URL}?sheetName=Sample_Player_DB&t=${Date.now()}`, {
        headers: { Accept: "application/json" },
        redirect: "follow",
        signal: AbortSignal.timeout(10000)
      });
      if (getRes.ok) {
        const rawText = (await getRes.text()).trim();
        if (rawText.startsWith("{") || rawText.startsWith("[")) {
          getJson = JSON.parse(rawText);
        }
      }
    } finally {
      await fetch(`${GAS_DB_URL}?sheetName=Sample_Player_DB&action=delete_sample`, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        redirect: "follow",
        body: JSON.stringify({
          action: "delete_sample",
          sheetName: "Sample_Player_DB",
          targetSheet: "Sample_Player_DB",
          type: "sample_player",
          id: testId,
          name: "TEMP_SYNC",
          "선수명": "TEMP_SYNC"
        }),
        signal: AbortSignal.timeout(10000)
      }).catch(() => {});
    }

    const row = Array.isArray(getJson?.data)
      ? getJson.data.find((r: any) => r["ID(고유값)"] === testId)
      : null;

    if (row) {
      const profileRaw = [row["소속구단"], row["포지션"]].join("|");
      const rosterRaw = [
        row["1군등록일수"], row["현재연봉"], row["WAR"], row["wRC+"],
        row["OPS"], row["CS%"], row["PB/9"], row["RF9"]
      ].join("|");

      const nextProfileDb: ProfileDbRecord[] = [];
      for (const line of profileRaw.split("|")) {
        const [pid, name, category, salary2026, draftYear, serviceDays] = line.split("~");
        if (pid && name && /^\d+$/.test(pid.trim())) {
          nextProfileDb.push({
            playerId: pid.trim(),
            선수명: name.trim(),
            분류: (category || "").trim(),
            연봉: Number(String(salary2026 || "0").replace(/[^0-9.-]/g, "")) || 0,
            입단년도: (draftYear || "").trim(),
            총_등록일수: Number(String(serviceDays || "0").replace(/[^0-9.-]/g, "")) || 0
          });
        }
      }

      const nextRosterHistoryDb: RosterHistoryDbRecord[] = [];
      for (const line of rosterRaw.split("|")) {
        const parts = line.split("~");
        const [pid, team, year, days, nationalTeam, salary] = parts.length >= 6
          ? parts
          : [parts[0], parts[1], parts[2], parts[3], "", parts[4]];
        if (pid && year && /^\d+$/.test(pid.trim())) {
          const y = Number(year.trim());
          const sal = Number(String(salary || "0").replace(/[^0-9.-]/g, "")) || 0;
          const ntText = (nationalTeam || "").trim();
          if (y >= 2000 && y <= 2030) {
            const rec: RosterHistoryDbRecord = {
              playerId: pid.trim(),
              팀: (team || "").trim(),
              연도: y,
              "선수 등록일수": Number(String(days || "0").replace(/[^0-9.-]/g, "")) || 0,
              연봉: sal
            };
            if (ntText) {
              rec.대표팀 = ntText;
            }
            nextRosterHistoryDb.push(rec);
          }
        }
      }

      if (nextProfileDb.length > 0 && nextRosterHistoryDb.length > 0) {
        liveProfileDb = nextProfileDb;
        liveRosterHistoryDb = nextRosterHistoryDb;
        lastSheetSyncTime = Date.now();
        try {
          fs.writeFileSync(
            SNAPSHOT_FILE_PATH,
            JSON.stringify(
              {
                updatedAt: new Date().toISOString(),
                profileDb: liveProfileDb,
                rosterHistoryDb: liveRosterHistoryDb
              },
              null,
              2
            )
          );
        } catch (_) {}
      }
    }
  } catch (err: any) {
    console.log("[DB Sync] 스냅샷 데이터 유지:", err?.message || "원격 시트 응답 없음");
  } finally {
    isSyncingSheets = false;
    activeSyncPromise = null;
  }
  };
  activeSyncPromise = runSync();
  return activeSyncPromise;
}

async function ensureSheetsLoaded(): Promise<void> {
  if (liveProfileDb.length === 0 || liveRosterHistoryDb.length === 0) {
    loadSnapshotFromDisk();
  }
  const hasNationalTeamData = liveRosterHistoryDb.some((r) => Boolean(r.대표팀));
  const isSyncExpired = Date.now() - lastSheetSyncTime > SHEET_SYNC_TTL_MS;

  if (
    liveProfileDb.length === 0 ||
    liveRosterHistoryDb.length === 0 ||
    !hasNationalTeamData ||
    isSyncExpired
  ) {
    await syncProfileAndRosterHistoryFromGas();
  }
}

function parseServerSalaryWon(val: any): number {
  if (val === undefined || val === null || val === "") return 0;
  let num = typeof val === "number" ? val : parseFloat(String(val).replace(/,/g, "").replace(/[^0-9.-]/g, ""));
  if (isNaN(num) || num <= 0) return 0;
  while (num > 50000000000) num = Math.round(num / 10000);
  if (num < 5000000) return num * 10000;
  return num;
}

/**
 * Profile_DB 시트에서 선수 이름(선수명) 및 소속팀(team) 또는 playerId로 정확한 선수 프로필(playerId 및 2026년 연봉) 확인
 */
function findPlayerInProfileDb(
  playerName: string,
  teamName?: string,
  explicitPlayerId?: string
): ProfileDbRecord | undefined {
  const cleanPid = (explicitPlayerId || "").trim().replace(/\.0$/, "");
  if (cleanPid && /^\d+$/.test(cleanPid)) {
    const byPid = liveProfileDb.find((p) => String(p.playerId).trim() === cleanPid);
    if (byPid) return byPid;
  }

  const cleanName = (playerName || "").trim();
  if (!cleanName) return undefined;

  const candidates = liveProfileDb.filter((p) => p.선수명.trim() === cleanName);
  if (candidates.length === 0) return undefined;
  if (candidates.length === 1) return candidates[0];

  // 동명이인이 있을 경우 소속 구단(최근 Roster_History_DB 구단 또는 입단년도 구단)으로 식별
  const normTeam = normalizeServerKboTeam(teamName);
  if (normTeam) {
    for (const cand of candidates) {
      const candHistory = liveRosterHistoryDb
        .filter((r) => String(r.playerId) === String(cand.playerId))
        .sort((a, b) => b.연도 - a.연도);
      if (candHistory.length > 0 && normalizeServerKboTeam(candHistory[0].팀) === normTeam) {
        return cand;
      }
      if (cand.입단년도 && normalizeServerKboTeam(cand.입단년도) === normTeam) {
        return cand;
      }
    }
  }

  return candidates[0];
}

app.get("/api/db/roster-history", async (req, res) => {
  try {
    const forceRefresh = String(req.query.refresh || "").toLowerCase() === "true";
    if (forceRefresh) {
      if (liveProfileDb.length === 0 || liveRosterHistoryDb.length === 0) {
        loadSnapshotFromDisk();
      }
      await syncProfileAndRosterHistoryFromGas();
    } else {
      await ensureSheetsLoaded();
    }

    const playerName = String(req.query.name || req.query.playerName || "").trim();
    const teamName = String(req.query.team || req.query.teamName || "").trim();
    const queryPid = String(req.query.playerId || req.query.id || "").trim().replace(/\.0$/, "");

    // 파라미터 없이 전체 시트를 요청한 경우 전체 Roster_History_DB 반환
    if (!playerName && (!queryPid || !/^\d+$/.test(queryPid))) {
      return res.json({
        status: "success",
        success: true,
        data: liveRosterHistoryDb,
        profileData: liveProfileDb
      });
    }

    // 1단계: Profile_DB 시트에서 선수 이름과 playerId 확인 및 2026년 연봉 확보
    let matchedProfile = findPlayerInProfileDb(playerName, teamName, queryPid);

    // 만약 스냅샷에 없는 신규 선수라면 실시간 시트 동기화 1회 시도
    if (!matchedProfile && Date.now() - lastSheetSyncTime > 60000) {
      await syncProfileAndRosterHistoryFromGas();
      matchedProfile = findPlayerInProfileDb(playerName, teamName, queryPid);
    }

    const targetPlayerId = matchedProfile
      ? String(matchedProfile.playerId).trim()
      : (/^\d+$/.test(queryPid) ? queryPid : "");

    const salaryMap: Record<number, number> = {};
    const matchedHistoryRows: RosterHistoryDbRecord[] = [];

    // 2단계: Roster_History_DB 시트에서 playerId를 확인 후 2026년 이전 과거 연봉 정보(연도 < 2026) 불러오기
    if (targetPlayerId) {
      for (const row of liveRosterHistoryDb) {
        if (String(row.playerId).trim() === targetPlayerId) {
          matchedHistoryRows.push(row);
          const yr = Number(row.연도);
          const salWon = parseServerSalaryWon(row.연봉);
          // 26년 이전 연봉(예: 2015~2025년)은 Roster_History_DB 시트 값 적용
          if (yr >= 2000 && yr < 2026 && salWon > 0) {
            salaryMap[yr] = salWon;
          } else if (yr === 2026 && salWon > 0 && !salaryMap[2026]) {
            salaryMap[2026] = salWon;
          }
        }
      }
    }

    // 3단계: 2026년 연봉은 Profile_DB 시트의 연봉(J열)을 최우선 적용
    if (matchedProfile && matchedProfile.연봉 > 0) {
      const profile2026Won = parseServerSalaryWon(matchedProfile.연봉);
      if (profile2026Won > 0) {
        salaryMap[2026] = profile2026Won;
      }
    }

    return res.json({
      status: "success",
      success: true,
      playerName: matchedProfile?.선수명 || playerName,
      playerId: targetPlayerId,
      salaries: salaryMap,
      data: matchedHistoryRows,
      count: Object.keys(salaryMap).length,
      fromDb: Object.keys(salaryMap).length > 0
    });
  } catch (err: any) {
    console.error("Roster History API Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
