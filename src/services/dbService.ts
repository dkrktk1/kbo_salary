/**
 * 구글 스프레드시트 REST API 데이터베이스 서비스
 * Database URL (직접 하드코딩된 Apps Script Web App 엔드포인트):
 * https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec
 */

import { Player, PlayerStat, KBO_AGENCY_DB_METADATA, KBO_HISTORICAL_SALARIES } from "../data";
import kboRosterDbSnapshot from "./kboRosterDbSnapshot.json";

// 환경변수(import.meta.env) 없이 직접 하드코딩된 구글 Apps Script Web App URL
export const GAS_DB_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";

export interface DbRawPlayerRecord {
  playerId?: string | number;
  id?: string | number;
  선수명?: string;
  이름?: string;
  name?: string;
  팀?: string;
  구단?: string;
  소속?: string;
  team?: string;
  포지션?: string;
  position?: string;
  나이?: number | string;
  age?: number | string;
  연도?: number | string;
  시즌?: number | string;
  year?: number | string;
  연봉?: number | string;
  "현재 연봉"?: number | string;
  "현재연봉"?: number | string;
  salary?: number | string;
  "CS%"?: number | string;
  "BLK/9"?: number | string;
  OPS?: number | string;
  ops?: number | string;
  Ops?: number | string;
  "wRC+"?: number | string;
  WAR?: number | string;
  "핵심 스탯(WAR)"?: number | string;
  war?: number | string;
  팝타임?: number | string;
  타율?: number | string;
  AVG?: number | string;
  avg?: number | string;
  Avg?: number | string;
  홈런?: number | string;
  HR?: number | string;
  hr?: number | string;
  Hr?: number | string;
  입단연도?: number | string;
  "입단 연도"?: number | string;
  draftYear?: number | string;
  등록일수?: string | number;
  "총등록일수"?: string | number;
  serviceTime?: string | number;
  [key: string]: any;
}

export interface DbFetchResult {
  success: boolean;
  playerName: string;
  teamName?: string;
  records: DbRawPlayerRecord[];
  summaryRecord?: DbRawPlayerRecord | null;
  stat2024?: DbRawPlayerRecord | null;
  stat2025?: DbRawPlayerRecord | null;
  stat2026?: DbRawPlayerRecord | null;
  error?: string;
}

/**
 * 10개 구단 머신러닝 가중치 데이터 모델 (Team_Weight_DB 시트 규격)
 */
export interface TeamMLWeight {
  intercept: number;
  w_war0: number;
  w_war1: number;
  w_war2: number;
  w_sal0: number;
  w_sal1: number;
  w_sal2: number;
  w_age: number;
  w_service: number;
  r2: number;
  sampleSize: number;
  prevRank: number;
  incTolerance: number;
  cutApplied: number;
  W_주전헌신도?: number;
  W_고액연봉자?: number;
  W_반등국면?: number;
  W_스텝업?: number;
  기본급?: number;
  W_직전연봉?: number;
  W_최근WAR?: number;
  W_과거WAR?: number;
  W_과거WAR1?: number;
  W_과거WAR2?: number;
  W_log직전연봉?: number;
  W_나이?: number;
  W_연차?: number;
  스몰샘플_페널티?: number;
  표본부족_페널티?: number;
  // 💡 투타 분리 및 스텝업(Breakout) 동적 고과 모델 속성
  볼륨_적용_상한선?: number;
  타자_절대WAR단가?: number;
  투수_절대WAR단가?: number;
  투수_선발_WAR단가?: number;
  투수_불펜_WAR단가?: number;
  볼륨_타석단가?: number;
  볼륨_이닝단가?: number;
  Track_A_상승수렴율?: number;
  Track_A_하락수렴율?: number;
  Track_B_일반상승수렴율?: number;
  Track_B_스텝업수렴율?: number;
  Track_B_하락수렴율?: number;
  Track_A_최대상한선?: number;
  Track_B_최대상한선?: number;
  팀순위_프리미엄?: number;
  고연봉자_최대가중삭감률?: number;
  백업_볼륨보장_최대상한액?: number;
  주전_동결방어_최소WAR?: number;
  타자_스텝업_최소WAR?: number;
  타자_스텝업_최소PA?: number;
  투수_스텝업_최소WAR?: number;
  투수_스텝업_최소IP?: number;
  선발투수_스텝업_최소WAR?: number;
  불펜투수_스텝업_최소WAR?: number;
  선발투수_스텝업_최소IP?: number;
  불펜투수_스텝업_최소IP?: number;

  // 💡 포지션별 세분화 컬럼 (타자/포수/내야수/외야수)
  타자_전체평균단가?: number;
  포수_절대WAR단가?: number;
  내야수_절대WAR단가?: number;
  외야수_절대WAR단가?: number;
  포수_스텝업_최소WAR?: number;
  내야수_스텝업_최소WAR?: number;
  외야수_스텝업_최소WAR?: number;
  포수_스텝업_최소PA?: number;
  내야수_스텝업_최소PA?: number;
  외야수_스텝업_최소PA?: number;
  // 💡 [추가] 포지션별 볼륨 단가 및 풀타임 기준 볼륨(PA/IP)
  포수_볼륨_타석단가?: number;
  내야수_볼륨_타석단가?: number;
  외야수_볼륨_타석단가?: number;
  선발_볼륨_이닝단가?: number;
  불펜_볼륨_이닝단가?: number;
  포수_풀타임_기준PA?: number;
  내야수_풀타임_기준PA?: number;
  외야수_풀타임_기준PA?: number;
  선발투수_풀타임_기준IP?: number;
  불펜투수_풀타임_기준IP?: number;

  Track_B_절대WAR단가?: number;
  Track_A_볼륨_타석단가?: number;
  Track_A_볼륨_이닝단가?: number;
  Track_B_상승수렴율?: number;

  // 💡 절대 가치 기반 갭(Gap) 수렴 모델 속성 (하위 호환)
  절대_WAR단가?: number;
  상승_수렴율?: number;
  하락_수렴율?: number;
  최대_상한선?: number;
  
  삭감_방어율?: number;
  WAR_단가?: number;
  WAR단가_하위?: number;
  WAR단가_중위?: number;
  WAR단가_상위?: number;
  삭감페널티_하위?: number;
  삭감페널티_중위?: number;
  삭감페널티_상위?: number;
  볼륨가치_타석?: number;
  볼륨가치_이닝?: number;
  상한선_임계점?: number;
  비주전_인상상한?: number;
  무급WAR_기준선?: number;
  기존연봉_보전율?: number;
  Q30_기준액?: number;
  Q70_기준액?: number;
  고액_억제율?: number;
  스텝업_가속도?: number;
  티어1_경계선?: number;
  티어2_경계선?: number;
  인상단가_T1?: number;
  인상단가_T2?: number;
  인상단가_T3?: number;
  삭감단가_T1?: number;
  삭감단가_T2?: number;
  삭감단가_T3?: number;
  상한선_T1?: number;
  상한선_T2?: number;
  상한선_T3?: number;
  타석당_단가?: number;
  이닝당_단가?: number;
}

const ALL_KBO_TEAMS = [
  "LG 트윈스",
  "KT 위즈",
  "SSG 랜더스",
  "NC 다이노스",
  "두산 베어스",
  "KIA 타이거즈",
  "롯데 자이언츠",
  "삼성 라이온즈",
  "한화 이글스",
  "키움 히어로즈"
];

export const KBO_SHORT_TEAMS: Record<string, string> = {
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

export const KBO_FULL_TEAMS: Record<string, string> = {
  "LG": "LG 트윈스",
  "KT": "KT 위즈",
  "SSG": "SSG 랜더스",
  "NC": "NC 다이노스",
  "두산": "두산 베어스",
  "KIA": "KIA 타이거즈",
  "삼성": "삼성 라이온즈",
  "키움": "키움 히어로즈",
  "한화": "한화 이글스",
  "롯데": "롯데 자이언츠",
};

/**
 * KBO 구단명 정규화 헬퍼 (축약형, 풀네임, 이전 명칭 모두 지원)
 */
export function normalizeKboTeamName(name: string | undefined | null): string {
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

/**
 * 구글 스프레드시트(Team_Weight_DB)에서 10개 구단 머신러닝 가중치 데이터 로드
 */
export async function fetchTeamWeightsFromDatabase(): Promise<Record<string, TeamMLWeight>> {
  const timestamp = Date.now();
  let rawList: any[] = [];
  
  const isBrowser = typeof window !== "undefined";
  const proxyUrl = isBrowser ? `/api/db/proxy-gas?sheetName=Team_Weight_DB&t=${timestamp}` : `http://localhost:3000/api/db/proxy-gas?sheetName=Team_Weight_DB&t=${timestamp}`;
  const directUrl = `${GAS_DB_URL}?sheetName=Team_Weight_DB&t=${timestamp}`;

  const urls = [proxyUrl, directUrl];

  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        // 💡 승현님이 확인해주신 {"status":"success", "data": [...]} 구조 완벽 대응
        if (data?.status === "success" && Array.isArray(data?.data)) {
          rawList = data.data;
          break;
        } else if (Array.isArray(data)) {
          rawList = data;
          break;
        }
      }
    } catch (e) {
      console.warn(`[Team_Weight_DB] URL 통신 실패: ${url}`);
    }
  }

  const result: Record<string, TeamMLWeight> = {};

  if (rawList.length > 0) {
    for (const row of rawList) {
      const teamName = row["team"] || row["선수명"] || row["구단"];
      if (!teamName) continue;

      const cleanTeam = String(teamName).trim();
      const normTeam = normalizeKboTeamName(cleanTeam);
      const shortTeam = cleanTeam.split(" ")[0];

      const interceptVal = Number(row["기본급(Intercept)"]) || Number(row["기본급"]) || Number(row["intercept"]) || 0;
      const wWar0Val = Number(row["W_최근WAR"]) || Number(row["최근WAR"]) || Number(row["w_war0"]) || 0;
      const wWar1Val = Number(row["W_과거WAR"]) || Number(row["과거WAR"]) || Number(row["W_과거WAR1"]) || Number(row["w_war1"]) || 0;
      const wWar2Val = Number(row["W_과거WAR2"]) || Number(row["w_war2"]) || 0;
      const wLogSalVal = Number(row["W_직전연봉"]) || Number(row["직전연봉"]) || Number(row["W_log직전연봉"]) || Number(row["w_sal0"]) || 0;
      const wAgeVal = Number(row["W_나이"]) || Number(row["나이"]) || Number(row["w_age"]) || 0;
      const wServiceVal = Number(row["W_연차"]) || Number(row["연차"]) || Number(row["w_service"]) || 0;
      const smallSamplePenalty = row["스몰샘플_페널티"] !== undefined ? Number(row["스몰샘플_페널티"]) : (row["스몰샘플페널티"] !== undefined ? Number(row["스몰샘플페널티"]) : (row["표본부족_페널티"] !== undefined ? Number(row["표본부족_페널티"]) : 0.85));
      const highEarnerRestraint = row["고액_억제율"] !== undefined ? Number(row["고액_억제율"]) : (row["고액억제율"] !== undefined ? Number(row["고액억제율"]) : 0.90);
      const stepUpAccel = row["스텝업_가속도"] !== undefined ? Number(row["스텝업_가속도"]) : (row["스텝업가속도"] !== undefined ? Number(row["스텝업가속도"]) : 1.25);

      const weightObj: TeamMLWeight = {
        intercept: interceptVal,
        기본급: interceptVal,
        w_war0: wWar0Val,
        W_최근WAR: wWar0Val,
        w_war1: wWar1Val,
        W_과거WAR: wWar1Val,
        W_과거WAR1: wWar1Val,
        w_war2: wWar2Val,
        W_과거WAR2: wWar2Val,
        w_sal0: wLogSalVal,
        W_직전연봉: wLogSalVal,
        W_log직전연봉: wLogSalVal,
        w_sal1: Number(row["W_과거연봉1"]) || 0,
        w_sal2: Number(row["W_과거연봉2"]) || 0,
        w_age: wAgeVal,
        W_나이: wAgeVal,
        w_service: wServiceVal,
        W_연차: wServiceVal,
        r2: Number(row["설명력(R2)"]) || 0,
        sampleSize: Number(row["표본수"]) || 0,
        prevRank: Number(row["전년도_순위"]) || 0,
        incTolerance: Number(row["인상_관대도"]) || 1.05,
        cutApplied: Number(row["삭감_적용률"]) || 0.85,
        W_주전헌신도: row["W_주전헌신도"] !== undefined ? Number(row["W_주전헌신도"]) : (row["주전헌신도"] !== undefined ? Number(row["주전헌신도"]) : undefined),
        W_고액연봉자: row["W_고액연봉자"] !== undefined ? Number(row["W_고액연봉자"]) : (row["고액연봉자"] !== undefined ? Number(row["고액연봉자"]) : undefined),
        W_반등국면: row["W_반등국면"] !== undefined ? Number(row["W_반등국면"]) : (row["반등국면"] !== undefined ? Number(row["반등국면"]) : undefined),
        W_스텝업: row["W_스텝업"] !== undefined ? Number(row["W_스텝업"]) : (row["스텝업"] !== undefined ? Number(row["스텝업"]) : undefined),
        // 💡 투타 분리 및 스텝업(Breakout) 동적 고과 모델 속성
        볼륨_적용_상한선: row["볼륨_적용_상한선"] !== undefined ? Number(row["볼륨_적용_상한선"]) : (row["볼륨적용상한선"] !== undefined ? Number(row["볼륨적용상한선"]) : 8000),
        타자_절대WAR단가: row["타자_절대WAR단가"] !== undefined ? Number(row["타자_절대WAR단가"]) : (row["타자절대WAR단가"] !== undefined ? Number(row["타자절대WAR단가"]) : (row["Track_B_절대WAR단가"] !== undefined ? Number(row["Track_B_절대WAR단가"]) : 8000)),
        투수_절대WAR단가: row["투수_절대WAR단가"] !== undefined ? Number(row["투수_절대WAR단가"]) : (row["투수절대WAR단가"] !== undefined ? Number(row["투수절대WAR단가"]) : (row["Track_B_절대WAR단가"] !== undefined ? Number(row["Track_B_절대WAR단가"]) : 10000)),
        투수_선발_WAR단가: row["투수_선발_WAR단가"] !== undefined ? Number(row["투수_선발_WAR단가"]) : (row["투수선발WAR단가"] !== undefined ? Number(row["투수선발WAR단가"]) : (row["투수_절대WAR단가"] !== undefined ? Number(row["투수_절대WAR단가"]) : 12000)),
        투수_불펜_WAR단가: row["투수_불펜_WAR단가"] !== undefined ? Number(row["투수_불펜_WAR단가"]) : (row["투수불펜WAR단가"] !== undefined ? Number(row["투수불펜WAR단가"]) : (row["투수_절대WAR단가"] !== undefined ? Number(row["투수_절대WAR단가"]) : 9000)),
        볼륨_타석단가: row["볼륨_타석단가"] !== undefined ? Number(row["볼륨_타석단가"]) : (row["볼륨타석단가"] !== undefined ? Number(row["볼륨타석단가"]) : (row["Track_A_볼륨_타석단가"] !== undefined ? Number(row["Track_A_볼륨_타석단가"]) : (row["타석당_단가"] !== undefined ? Number(row["타석당_단가"]) : 35))),
        볼륨_이닝단가: row["볼륨_이닝단가"] !== undefined ? Number(row["볼륨_이닝단가"]) : (row["볼륨이닝단가"] !== undefined ? Number(row["볼륨이닝단가"]) : (row["Track_A_볼륨_이닝단가"] !== undefined ? Number(row["Track_A_볼륨_이닝단가"]) : (row["이닝당_단가"] !== undefined ? Number(row["이닝당_단가"]) : 50))),
        Track_A_상승수렴율: row["Track_A_상승수렴율"] !== undefined ? Number(row["Track_A_상승수렴율"]) : (row["TrackA상승수렴율"] !== undefined ? Number(row["TrackA상승수렴율"]) : 0.5),
        Track_A_하락수렴율: row["Track_A_하락수렴율"] !== undefined ? Number(row["Track_A_하락수렴율"]) : (row["TrackA하락수렴율"] !== undefined ? Number(row["TrackA하락수렴율"]) : 0.15),
        Track_B_일반상승수렴율: row["Track_B_일반상승수렴율"] !== undefined ? Number(row["Track_B_일반상승수렴율"]) : (row["TrackB일반상승수렴율"] !== undefined ? Number(row["TrackB일반상승수렴율"]) : (row["Track_B_상승수렴율"] !== undefined ? Number(row["Track_B_상승수렴율"]) : 0.5)),
        Track_B_스텝업수렴율: row["Track_B_스텝업수렴율"] !== undefined ? Number(row["Track_B_스텝업수렴율"]) : (row["TrackB스텝업수렴율"] !== undefined ? Number(row["TrackB스텝업수렴율"]) : (row["Track_B_상승수렴율"] !== undefined ? Number(row["Track_B_상승수렴율"]) : 0.8)),
        Track_B_하락수렴율: row["Track_B_하락수렴율"] !== undefined ? Number(row["Track_B_하락수렴율"]) : (row["TrackB하락수렴율"] !== undefined ? Number(row["TrackB하락수렴율"]) : 0.18),
        Track_A_최대상한선: row["Track_A_최대상한선"] !== undefined ? Number(row["Track_A_최대상한선"]) : (row["TrackA최대상한선"] !== undefined ? Number(row["TrackA최대상한선"]) : 2.5),
        Track_B_최대상한선: row["Track_B_최대상한선"] !== undefined ? Number(row["Track_B_최대상한선"]) : (row["TrackB최대상한선"] !== undefined ? Number(row["TrackB최대상한선"]) : 1.8),
        팀순위_프리미엄: row["팀순위_프리미엄"] !== undefined ? Number(row["팀순위_프리미엄"]) : (row["팀순위프리미엄"] !== undefined ? Number(row["팀순위프리미엄"]) : (row["순위프리미엄"] !== undefined ? Number(row["순위프리미엄"]) : 1.0)),
        고연봉자_최대가중삭감률: row["고연봉자_최대가중삭감률"] !== undefined ? Number(row["고연봉자_최대가중삭감률"]) : (row["고연봉자최대가중삭감률"] !== undefined ? Number(row["고연봉자최대가중삭감률"]) : undefined),
        백업_볼륨보장_최대상한액: row["백업_볼륨보장_최대상한액"] !== undefined ? Number(row["백업_볼륨보장_최대상한액"]) : (row["백업볼륨보장최대상한액"] !== undefined ? Number(row["백업볼륨보장최대상한액"]) : undefined),
        주전_동결방어_최소WAR: row["주전_동결방어_최소WAR"] !== undefined ? Number(row["주전_동결방어_최소WAR"]) : (row["주전동결방어최소WAR"] !== undefined ? Number(row["주전동결방어최소WAR"]) : undefined),
        타자_스텝업_최소WAR: row["타자_스텝업_최소WAR"] !== undefined ? Number(row["타자_스텝업_최소WAR"]) : (row["타자스텝업최소WAR"] !== undefined ? Number(row["타자스텝업최소WAR"]) : undefined),
        타자_스텝업_최소PA: row["타자_스텝업_최소PA"] !== undefined ? Number(row["타자_스텝업_최소PA"]) : (row["타자스텝업최소PA"] !== undefined ? Number(row["타자스텝업최소PA"]) : undefined),
        투수_스텝업_최소WAR: row["투수_스텝업_최소WAR"] !== undefined ? Number(row["투수_스텝업_최소WAR"]) : (row["투수스텝업최소WAR"] !== undefined ? Number(row["투수스텝업최소WAR"]) : undefined),
        투수_스텝업_최소IP: row["투수_스텝업_최소IP"] !== undefined ? Number(row["투수_스텝업_최소IP"]) : (row["투수스텝업최소IP"] !== undefined ? Number(row["투수스텝업최소IP"]) : undefined),
        선발투수_스텝업_최소WAR: row["선발투수_스텝업_최소WAR"] !== undefined ? Number(row["선발투수_스텝업_최소WAR"]) : (row["선발투수스텝업최소WAR"] !== undefined ? Number(row["선발투수스텝업최소WAR"]) : undefined),
        불펜투수_스텝업_최소WAR: row["불펜투수_스텝업_최소WAR"] !== undefined ? Number(row["불펜투수_스텝업_최소WAR"]) : (row["불펜투수스텝업최소WAR"] !== undefined ? Number(row["불펜투수스텝업최소WAR"]) : undefined),
        선발투수_스텝업_최소IP: row["선발투수_스텝업_최소IP"] !== undefined ? Number(row["선발투수_스텝업_최소IP"]) : (row["선발투수스텝업최소IP"] !== undefined ? Number(row["선발투수스텝업최소IP"]) : undefined),
        불펜투수_스텝업_최소IP: row["불펜투수_스텝업_최소IP"] !== undefined ? Number(row["불펜투수_스텝업_최소IP"]) : (row["불펜투수스텝업최소IP"] !== undefined ? Number(row["불펜투수스텝업최소IP"]) : undefined),

        // 💡 포지션별 세분화 컬럼 (타자/포수/내야수/외야수)
        타자_전체평균단가: row["타자_전체평균단가"] !== undefined ? Number(row["타자_전체평균단가"]) : (row["타자전체평균단가"] !== undefined ? Number(row["타자전체평균단가"]) : (row["타자_절대WAR단가"] !== undefined ? Number(row["타자_절대WAR단가"]) : undefined)),
        포수_절대WAR단가: row["포수_절대WAR단가"] !== undefined ? Number(row["포수_절대WAR단가"]) : (row["포수절대WAR단가"] !== undefined ? Number(row["포수절대WAR단가"]) : undefined),
        내야수_절대WAR단가: row["내야수_절대WAR단가"] !== undefined ? Number(row["내야수_절대WAR단가"]) : (row["내야수절대WAR단가"] !== undefined ? Number(row["내야수절대WAR단가"]) : undefined),
        외야수_절대WAR단가: row["외야수_절대WAR단가"] !== undefined ? Number(row["외야수_절대WAR단가"]) : (row["외야수절대WAR단가"] !== undefined ? Number(row["외야수절대WAR단가"]) : undefined),
        포수_스텝업_최소WAR: row["포수_스텝업_최소WAR"] !== undefined ? Number(row["포수_스텝업_최소WAR"]) : (row["포수스텝업최소WAR"] !== undefined ? Number(row["포수스텝업최소WAR"]) : undefined),
        내야수_스텝업_최소WAR: row["내야수_스텝업_최소WAR"] !== undefined ? Number(row["내야수_스텝업_최소WAR"]) : (row["내야수스텝업최소WAR"] !== undefined ? Number(row["내야수스텝업최소WAR"]) : undefined),
        외야수_스텝업_최소WAR: row["외야수_스텝업_최소WAR"] !== undefined ? Number(row["외야수_스텝업_최소WAR"]) : (row["외야수스텝업최소WAR"] !== undefined ? Number(row["외야수스텝업최소WAR"]) : undefined),
        포수_스텝업_최소PA: row["포수_스텝업_최소PA"] !== undefined ? Number(row["포수_스텝업_최소PA"]) : (row["포수스텝업최소PA"] !== undefined ? Number(row["포수스텝업최소PA"]) : undefined),
        내야수_스텝업_최소PA: row["내야수_스텝업_최소PA"] !== undefined ? Number(row["내야수_스텝업_최소PA"]) : (row["내야수스텝업최소PA"] !== undefined ? Number(row["내야수스텝업최소PA"]) : undefined),
        외야수_스텝업_최소PA: row["외야수_스텝업_최소PA"] !== undefined ? Number(row["외야수_스텝업_최소PA"]) : (row["외야수스텝업최소PA"] !== undefined ? Number(row["외야수스텝업최소PA"]) : undefined),
        포수_볼륨_타석단가: row["포수_볼륨_타석단가"] !== undefined ? Number(row["포수_볼륨_타석단가"]) : undefined,
        내야수_볼륨_타석단가: row["내야수_볼륨_타석단가"] !== undefined ? Number(row["내야수_볼륨_타석단가"]) : undefined,
        외야수_볼륨_타석단가: row["외야수_볼륨_타석단가"] !== undefined ? Number(row["외야수_볼륨_타석단가"]) : undefined,
        선발_볼륨_이닝단가: row["선발_볼륨_이닝단가"] !== undefined ? Number(row["선발_볼륨_이닝단가"]) : undefined,
        불펜_볼륨_이닝단가: row["불펜_볼륨_이닝단가"] !== undefined ? Number(row["불펜_볼륨_이닝단가"]) : undefined,
        포수_풀타임_기준PA: row["포수_풀타임_기준PA"] !== undefined ? Number(row["포수_풀타임_기준PA"]) : undefined,
        내야수_풀타임_기준PA: row["내야수_풀타임_기준PA"] !== undefined ? Number(row["내야수_풀타임_기준PA"]) : undefined,
        외야수_풀타임_기준PA: row["외야수_풀타임_기준PA"] !== undefined ? Number(row["외야수_풀타임_기준PA"]) : undefined,
        선발투수_풀타임_기준IP: row["선발투수_풀타임_기준IP"] !== undefined ? Number(row["선발투수_풀타임_기준IP"]) : undefined,
        불펜투수_풀타임_기준IP: row["불펜투수_풀타임_기준IP"] !== undefined ? Number(row["불펜투수_풀타임_기준IP"]) : undefined,

        Track_B_절대WAR단가: row["Track_B_절대WAR단가"] !== undefined ? Number(row["Track_B_절대WAR단가"]) : (row["TrackB절대WAR단가"] !== undefined ? Number(row["TrackB절대WAR단가"]) : (row["타자_절대WAR단가"] !== undefined ? Number(row["타자_절대WAR단가"]) : 8000)),
        Track_A_볼륨_타석단가: row["Track_A_볼륨_타석단가"] !== undefined ? Number(row["Track_A_볼륨_타석단가"]) : (row["TrackA볼륨타석단가"] !== undefined ? Number(row["TrackA볼륨타석단가"]) : (row["볼륨_타석단가"] !== undefined ? Number(row["볼륨_타석단가"]) : 35)),
        Track_A_볼륨_이닝단가: row["Track_A_볼륨_이닝단가"] !== undefined ? Number(row["Track_A_볼륨_이닝단가"]) : (row["TrackA볼륨이닝단가"] !== undefined ? Number(row["TrackA볼륨이닝단가"]) : (row["볼륨_이닝단가"] !== undefined ? Number(row["볼륨_이닝단가"]) : 50)),
        Track_B_상승수렴율: row["Track_B_상승수렴율"] !== undefined ? Number(row["Track_B_상승수렴율"]) : (row["TrackB상승수렴율"] !== undefined ? Number(row["TrackB상승수렴율"]) : (row["Track_B_일반상승수렴율"] !== undefined ? Number(row["Track_B_일반상승수렴율"]) : 0.5)),

        // 💡 절대 가치 기반 갭(Gap) 수렴 모델 속성 (하위 호환)
        절대_WAR단가: row["절대_WAR단가"] !== undefined ? Number(row["절대_WAR단가"]) : (row["절대WAR단가"] !== undefined ? Number(row["절대WAR단가"]) : (row["WAR_단가"] !== undefined ? Number(row["WAR_단가"]) : 8000)),
        상승_수렴율: row["상승_수렴율"] !== undefined ? Number(row["상승_수렴율"]) : (row["상승수렴율"] !== undefined ? Number(row["상승수렴율"]) : 1.0),
        하락_수렴율: row["하락_수렴율"] !== undefined ? Number(row["하락_수렴율"]) : (row["하락수렴율"] !== undefined ? Number(row["하락수렴율"]) : 0.15),
        최대_상한선: row["최대_상한선"] !== undefined ? Number(row["최대_상한선"]) : (row["최대상한선"] !== undefined ? Number(row["최대상한선"]) : 2.2),

        WAR_단가: row["WAR_단가"] !== undefined ? Number(row["WAR_단가"]) : (row["WAR단가"] !== undefined ? Number(row["WAR단가"]) : (row["단가"] !== undefined ? Number(row["단가"]) : 2500)),
        WAR단가_하위: row["WAR단가_하위"] !== undefined ? Number(row["WAR단가_하위"]) : (row["WAR단가하위"] !== undefined ? Number(row["WAR단가하위"]) : 3000),
        WAR단가_중위: row["WAR단가_중위"] !== undefined ? Number(row["WAR단가_중위"]) : (row["WAR단가중위"] !== undefined ? Number(row["WAR단가중위"]) : (row["WAR_단가"] !== undefined ? Number(row["WAR_단가"]) : 4000)),
        WAR단가_상위: row["WAR단가_상위"] !== undefined ? Number(row["WAR단가_상위"]) : (row["WAR단가상위"] !== undefined ? Number(row["WAR단가상위"]) : 3500),
        삭감페널티_하위: row["삭감페널티_하위"] !== undefined ? Number(row["삭감페널티_하위"]) : (row["삭감페널티하위"] !== undefined ? Number(row["삭감페널티하위"]) : 0),
        삭감페널티_중위: row["삭감페널티_중위"] !== undefined ? Number(row["삭감페널티_중위"]) : (row["삭감페널티중위"] !== undefined ? Number(row["삭감페널티중위"]) : 0.1),
        삭감페널티_상위: row["삭감페널티_상위"] !== undefined ? Number(row["삭감페널티_상위"]) : (row["삭감페널티상위"] !== undefined ? Number(row["삭감페널티상위"]) : 0.4),
        볼륨가치_타석: row["볼륨가치_타석"] !== undefined ? Number(row["볼륨가치_타석"]) : (row["볼륨가치타석"] !== undefined ? Number(row["볼륨가치타석"]) : 400),
        볼륨가치_이닝: row["볼륨가치_이닝"] !== undefined ? Number(row["볼륨가치_이닝"]) : (row["볼륨가치이닝"] !== undefined ? Number(row["볼륨가치이닝"]) : 100),
        상한선_임계점: row["상한선_임계점"] !== undefined ? Number(row["상한선_임계점"]) : (row["상한선임계점"] !== undefined ? Number(row["상한선임계점"]) : 8000),
        비주전_인상상한: row["비주전_인상상한"] !== undefined ? Number(row["비주전_인상상한"]) : (row["비주전인상상한"] !== undefined ? Number(row["비주전인상상한"]) : 2.3),
        무급WAR_기준선: row["무급WAR_기준선"] !== undefined ? Number(row["무급WAR_기준선"]) : (row["무급WAR기준선"] !== undefined ? Number(row["무급WAR기준선"]) : 0.1),
        기존연봉_보전율: row["기존연봉_보전율"] !== undefined ? Number(row["기존연봉_보전율"]) : (row["기존연봉보전율"] !== undefined ? Number(row["기존연봉보전율"]) : (row["연봉보전율"] !== undefined ? Number(row["연봉보전율"]) : 1.05)),
        Q30_기준액: row["Q30_기준액"] !== undefined ? Number(row["Q30_기준액"]) : (row["Q30기준액"] !== undefined ? Number(row["Q30기준액"]) : (row["Q30"] !== undefined ? Number(row["Q30"]) : 5000)),
        Q70_기준액: row["Q70_기준액"] !== undefined ? Number(row["Q70_기준액"]) : (row["Q70기준액"] !== undefined ? Number(row["Q70기준액"]) : (row["Q70"] !== undefined ? Number(row["Q70"]) : 14000)),
        티어1_경계선: row["티어1_경계선"] !== undefined ? Number(row["티어1_경계선"]) : (row["티어1경계선"] !== undefined ? Number(row["티어1경계선"]) : (row["Q30_기준액"] !== undefined ? Number(row["Q30_기준액"]) : 4500)),
        티어2_경계선: row["티어2_경계선"] !== undefined ? Number(row["티어2_경계선"]) : (row["티어2경계선"] !== undefined ? Number(row["티어2경계선"]) : (row["Q70_기준액"] !== undefined ? Number(row["Q70_기준액"]) : 9000)),
        인상단가_T1: row["인상단가_T1"] !== undefined ? Number(row["인상단가_T1"]) : (row["인상단가T1"] !== undefined ? Number(row["인상단가T1"]) : (row["WAR단가_하위"] !== undefined ? Number(row["WAR단가_하위"]) : 2000)),
        인상단가_T2: row["인상단가_T2"] !== undefined ? Number(row["인상단가_T2"]) : (row["인상단가T2"] !== undefined ? Number(row["인상단가T2"]) : (row["WAR단가_중위"] !== undefined ? Number(row["WAR단가_중위"]) : 3000)),
        인상단가_T3: row["인상단가_T3"] !== undefined ? Number(row["인상단가_T3"]) : (row["인상단가T3"] !== undefined ? Number(row["인상단가T3"]) : (row["WAR단가_상위"] !== undefined ? Number(row["WAR단가_상위"]) : 4000)),
        삭감단가_T1: row["삭감단가_T1"] !== undefined ? Number(row["삭감단가_T1"]) : (row["삭감단가T1"] !== undefined ? Number(row["삭감단가T1"]) : 0),
        삭감단가_T2: row["삭감단가_T2"] !== undefined ? Number(row["삭감단가_T2"]) : (row["삭감단가T2"] !== undefined ? Number(row["삭감단가T2"]) : 1500),
        삭감단가_T3: row["삭감단가_T3"] !== undefined ? Number(row["삭감단가_T3"]) : (row["삭감단가T3"] !== undefined ? Number(row["삭감단가T3"]) : 3500),
        상한선_T1: row["상한선_T1"] !== undefined ? Number(row["상한선_T1"]) : (row["상한선T1"] !== undefined ? Number(row["상한선T1"]) : 1.5),
        상한선_T2: row["상한선_T2"] !== undefined ? Number(row["상한선_T2"]) : (row["상한선T2"] !== undefined ? Number(row["상한선T2"]) : 1.3),
        상한선_T3: row["상한선_T3"] !== undefined ? Number(row["상한선_T3"]) : (row["상한선T3"] !== undefined ? Number(row["상한선T3"]) : 1.1),
        타석당_단가: row["타석당_단가"] !== undefined ? Number(row["타석당_단가"]) : (row["타석당단가"] !== undefined ? Number(row["타석당단가"]) : 15),
        이닝당_단가: row["이닝당_단가"] !== undefined ? Number(row["이닝당_단가"]) : (row["이닝당단가"] !== undefined ? Number(row["이닝당단가"]) : 50),
        스몰샘플_페널티: smallSamplePenalty,
        표본부족_페널티: smallSamplePenalty,
        고액_억제율: highEarnerRestraint,
        스텝업_가속도: stepUpAccel,
        삭감_방어율: row["삭감_방어율"] !== undefined ? Number(row["삭감_방어율"]) : (row["삭감방어율"] !== undefined ? Number(row["삭감방어율"]) : 0.40)
      };

      if (normTeam) result[normTeam] = weightObj;
      result[cleanTeam] = weightObj;
      result[shortTeam] = weightObj;
    }
  }

  return result;
}

/**
 * DB 레코드에서 선수의 2026년 기준 실제 소속 구단 정확히 추출
 * 1) history 배열 내 2026년 시즌 항목 우선 확인
 * 2) 루트 레코드의 연도가 2026년인 경우
 * 3) history 배열의 가장 최신 연도 기준
 * 4) 기본 루트 구단 정보
 */
export function extractPlayer2026Team(r: any): string {
  if (!r) return "";

  // 1. history 배열 내 2026년 구단 우선 확인
  if (Array.isArray(r.history) && r.history.length > 0) {
    const h26 = r.history.find((h: any) => String(h.연도 || h.year) === "2026");
    if (h26) {
      const t = h26["구단"] || h26["팀명"] || h26["구단명"] || h26.team;
      if (t) return normalizeKboTeamName(t);
    }
  }

  // 2. 루트 레코드의 연도가 2026년인 경우
  const rootYear = String(r["연도"] || r.year || "");
  if (rootYear === "2026") {
    const t = r["구단"] || r["팀명"] || r["구단명"] || r.team;
    if (t) return normalizeKboTeamName(t);
  }

  // 3. history 배열의 최신 연도 기준
  if (Array.isArray(r.history) && r.history.length > 0) {
    const sorted = [...r.history].sort((a: any, b: any) => (Number(b.연도 || b.year) || 0) - (Number(a.연도 || a.year) || 0));
    if (sorted[0]) {
      const t = sorted[0]["구단"] || sorted[0]["팀명"] || sorted[0]["구단명"] || sorted[0].team;
      if (t) return normalizeKboTeamName(t);
    }
  }

  // 4. 기본 루트 구단 정보
  const defTeam = r["구단"] || r["팀명"] || r["구단명"] || r.team;
  if (defTeam) {
    return normalizeKboTeamName(defTeam);
  }

  return "";
}

// 구단간 이적 선수 데이터 공유를 위한 2026년 선수 풀 (예: 키움 조회 시 발견된 26년 NC 소속 김휘집, 26년 삼성 소속 후라도)
const crossTeamPlayerPool: Map<string, Map<string, DbTeamPlayer>> = new Map();

/**
 * 구글 시트 헤더의 보이지 않는 공백, 대소문자, 언더스코어 차이를 유연하게 매칭하여 값을 추출하는 Fuzzy Matching 헬퍼 함수
 */
export function getValue(obj: any, targetKeys: string | string[], fallback: any = undefined): any {
  if (!obj || typeof obj !== "object") return fallback;

  const targets = Array.isArray(targetKeys) ? targetKeys : [targetKeys];
  const normalizedTargets = targets.map((t) => String(t).trim().toUpperCase());
  const strippedTargets = normalizedTargets.map((t) => t.replace(/[\s_\-/]/g, ""));

  // 1. 직접 프로퍼티 키 매칭 확인 (가장 빠름)
  for (const t of targets) {
    const val = obj[t];
    if (val !== undefined && val !== null && val !== "" && val !== "-") {
      return val;
    }
  }

  // 2. 객체의 전체 키 순회 (.trim().toUpperCase() 및 공백/특수문자 제거 후 유연한 매칭)
  const keys = Object.keys(obj);
  for (const key of keys) {
    const cleanKey = key.trim().toUpperCase();
    const strippedKey = cleanKey.replace(/[\s_\-/]/g, "");

    for (let i = 0; i < normalizedTargets.length; i++) {
      if (cleanKey === normalizedTargets[i] || strippedKey === strippedTargets[i]) {
        const val = obj[key];
        if (val !== undefined && val !== null && val !== "" && val !== "-") {
          return val;
        }
      }
    }
  }

  // 3. 내부 부문별 서브 객체 (defenseRecord, batterRecord, pitcherRecord) 확인 (안전장치)
  if (obj.defenseRecord && typeof obj.defenseRecord === "object") {
    for (const t of targets) {
      const v = obj.defenseRecord[t];
      if (v !== undefined && v !== null && v !== "" && v !== "-") return v;
    }
  }

  return fallback;
}

/**
 * 도루저지율(CS%) 파서
 */
export function parsePlayerCsPercent(rawCs: any): number | undefined {
  if (rawCs === undefined || rawCs === null || rawCs === "" || rawCs === "-") return undefined;
  if (typeof rawCs === "number") {
    if (isNaN(rawCs) || rawCs < 0) return undefined;
    // 0.354 처럼 0과 1 사이 소수면 35.4%로 변환
    if (rawCs > 0 && rawCs <= 1) {
      return Number((rawCs * 100).toFixed(1));
    }
    return Number(rawCs.toFixed(1));
  }
  const clean = String(rawCs).replace(/%/g, "").trim();
  if (!clean || clean === "-") return undefined;
  const num = parseFloat(clean);
  if (isNaN(num) || num < 0) return undefined;
  if (num > 0 && num <= 1) {
    return Number((num * 100).toFixed(1));
  }
  return Number(num.toFixed(1));
}

/**
 * 임의의 객체에서 CS% (도루저지율) 값을 다양한 키 이름에서 추출 (공백 및 대소문자 무관 Fuzzy matching)
 */
export function extractCsFromObject(obj: any): number | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const val = getValue(obj, [
    "CS%",
    "도루저지율",
    "도루 저지율",
    "도루저지",
    "도루 저지",
    "CS",
    "cs%",
    "cs",
    "cs_percent",
    "csPercent",
    "CS_PCT",
    "도루저지(CS%)",
    "도루저지율(CS%)",
    "도루저지율(%)",
    "CS Rate",
    "csRate",
    "CS_pct",
    "cs_pct",
    "csPercentage"
  ]);
  return parsePlayerCsPercent(val);
}

/**
 * 타율(AVG) 파서
 */
export function parsePlayerAvg(rawAvg: any): number | undefined {
  if (rawAvg === undefined || rawAvg === null || rawAvg === "") return undefined;
  const num = typeof rawAvg === "number" ? rawAvg : parseFloat(String(rawAvg).replace(/[^0-9.-]/g, ""));
  if (isNaN(num) || num < 0) return undefined;
  // 타율이 3자리 정수 형태인 경우 (예: 312 -> 0.312)
  if (num > 1 && num < 1000) {
    return Number((num / 1000).toFixed(3));
  }
  return Number(num.toFixed(3));
}

/**
 * OPS 파서
 */
export function parsePlayerOps(rawOps: any): number | undefined {
  if (rawOps === undefined || rawOps === null || rawOps === "") return undefined;
  const num = typeof rawOps === "number" ? rawOps : parseFloat(String(rawOps).replace(/[^0-9.-]/g, ""));
  if (isNaN(num) || num < 0) return undefined;
  // OPS가 3~4자리 정수 형태인 경우 (예: 875 -> 0.875)
  if (num > 10 && num < 2000) {
    return Number((num / 1000).toFixed(3));
  }
  return Number(num.toFixed(3));
}

/**
 * 홈런(HR) 파서
 */
export function parsePlayerHr(rawHr: any): number | undefined {
  if (rawHr === undefined || rawHr === null || rawHr === "") return undefined;
  const num = typeof rawHr === "number" ? rawHr : parseInt(String(rawHr).replace(/[^0-9-]/g, ""), 10);
  if (isNaN(num) || num < 0) return undefined;
  return num;
}

/**
 * WAR 파서 (해당되는 값이 없으면 0 반환)
 */
export function parsePlayerWar(rawWar: any): number {
  if (rawWar === undefined || rawWar === null || rawWar === "") return 0;
  const num = typeof rawWar === "number" ? rawWar : parseFloat(String(rawWar).replace(/[^0-9.-]/g, ""));
  if (isNaN(num)) return 0;
  return Number(num.toFixed(2));
}

/**
 * 임의의 객체에서 타율/AVG 값을 대소문자 무관하게 추출
 */
export function extractAvgFromObject(obj: any): number | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const val = obj.AVG ?? obj.avg ?? obj.Avg ?? obj.타율 ?? obj["타율"] ?? obj["AVG (타율)"] ?? obj.BA ?? obj.ba;
  return parsePlayerAvg(val);
}

/**
 * 임의의 객체에서 홈런/HR 값을 대소문자 무관하게 추출
 */
export function extractHrFromObject(obj: any): number | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const val = obj.HR ?? obj.hr ?? obj.Hr ?? obj.홈런 ?? obj["홈런"] ?? obj["HR (홈런)"] ?? obj.HomeRun ?? obj.homeruns;
  return parsePlayerHr(val);
}

/**
 * 임의의 객체에서 OPS 값을 대소문자 무관하게 추출
 */
export function extractOpsFromObject(obj: any): number | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const val = obj.OPS ?? obj.ops ?? obj.Ops ?? obj["OPS"] ?? obj["출루율+장타율"];
  return parsePlayerOps(val);
}

/**
 * 임의의 객체에서 WAR 값을 대소문자 무관하게 추출
 */
export function extractWarFromObject(obj: any): number {
  if (!obj || typeof obj !== "object") return 0;
  const val =
    obj["핵심 스탯(WAR)"] ??
    obj["핵심스탯(WAR)"] ??
    obj["최근 WAR"] ??
    obj["최근WAR"] ??
    obj.WAR ??
    obj.war ??
    obj.War ??
    obj["WAR"] ??
    obj["WAR(승리기여도)"] ??
    obj["기여도"] ??
    obj["승리기여도"] ??
    obj["핵심 스탯"] ??
    obj["핵심스탯"];
  return parsePlayerWar(val);
}

/**
 * 평균자책점 (ERA) 파서
 */
export function parsePlayerEra(rawEra: any): number | undefined {
  if (rawEra === undefined || rawEra === null || rawEra === "" || rawEra === "-") return undefined;
  const num = typeof rawEra === "number" ? rawEra : parseFloat(String(rawEra).replace(/[^0-9.-]/g, ""));
  if (isNaN(num) || num < 0) return undefined;
  return Number(num.toFixed(2));
}

/**
 * WHIP 파서
 */
export function parsePlayerWhip(rawWhip: any): number | undefined {
  if (rawWhip === undefined || rawWhip === null || rawWhip === "" || rawWhip === "-") return undefined;
  const num = typeof rawWhip === "number" ? rawWhip : parseFloat(String(rawWhip).replace(/[^0-9.-]/g, ""));
  if (isNaN(num) || num < 0) return undefined;
  return Number(num.toFixed(2));
}

/**
 * 승/홀/세 파서
 */
export function parsePlayerWls(rawWls: any): string | undefined {
  if (rawWls === undefined || rawWls === null || rawWls === "" || rawWls === "-") return undefined;
  if (typeof rawWls === "string") return rawWls.trim();
  return String(rawWls);
}

/**
 * 임의의 객체에서 ERA 값 추출
 */
export function extractEraFromObject(obj: any): number | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const val = getValue(obj, ["ERA", "era", "평균자책점", "평균자책", "평자", "자책점"]);
  return parsePlayerEra(val);
}

/**
 * 임의의 객체에서 WHIP 값 추출
 */
export function extractWhipFromObject(obj: any): number | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const val = getValue(obj, ["WHIP", "whip", "Whip", "이닝당출루허용률"]);
  return parsePlayerWhip(val);
}

/**
 * 임의의 객체에서 승/홀/세 값 추출
 */
export function extractWlsFromObject(obj: any): string | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const directVal = getValue(obj, [
    "승/홀/세",
    "승/패/세",
    "승패세",
    "승홀세",
    "wls",
    "WLS",
    "기록",
    "성적",
    "W-L-S",
    "W-H-S"
  ]);
  if (directVal) return String(directVal).trim();

  // 개별 키 조합 시도
  const w = getValue(obj, ["승", "승리", "W", "wins", "win"]);
  const l = getValue(obj, ["패", "패전", "L", "losses", "loss"]);
  const h = getValue(obj, ["홀드", "홀", "H", "holds", "hold"]);
  const s = getValue(obj, ["세이브", "세", "S", "saves", "save"]);

  const parts: string[] = [];
  if (w !== undefined && w !== null && w !== "" && w !== "-") parts.push(`${w}승`);
  if (l !== undefined && l !== null && l !== "" && l !== "-") parts.push(`${l}패`);
  if (h !== undefined && h !== null && h !== "" && h !== "-") parts.push(`${h}홀`);
  if (s !== undefined && s !== null && s !== "" && s !== "-") parts.push(`${s}세`);

  if (parts.length > 0) return parts.join(" ");
  return undefined;
}

/**
 * API 응답 JSON으로부터 선수의 기록 및 history 배열을 추출하여 단일 레코드 목록으로 정규화
 */
function extractRecordsFromResponse(j: any, trimmedName: string, targetTeam?: string): {
  records: DbRawPlayerRecord[];
  resolvedTeam?: string;
  resolvedPosition?: string;
} {
  const records: DbRawPlayerRecord[] = [];
  let resolvedTeam: string | undefined = targetTeam;
  let resolvedPosition: string | undefined;

  // 💡 루트 객체에서 선수의 고유 숫자형 playerId 우선 추출
  const extractValidPid = (obj: any): string | undefined => {
    if (!obj || typeof obj !== "object") return undefined;
    const raw = getValue(obj, ["playerId", "player_id", "playerid", "선수ID", "id", "ID"]);
    if (raw === undefined || raw === null) return undefined;
    const clean = String(raw).trim().replace(/\.0$/, "");
    return /^\d+$/.test(clean) ? clean : undefined;
  };

  let rootPlayerId: string | undefined = extractValidPid(j);

  const processItem = (item: any) => {
    if (!item || typeof item !== "object") return;
    const name = (item.선수명 || item.이름 || item.name || "").trim();
    
    // 이름 비교 (이름이 없는 객체면 통과, 있으면 일치 여부 확인)
    if (name && trimmedName && !name.includes(trimmedName) && !trimmedName.includes(name)) {
      return;
    }

    const itemPid = extractValidPid(item) || rootPlayerId;
    if (itemPid && !rootPlayerId) {
      rootPlayerId = itemPid;
    }

    if (item.팀 || item.구단 || item.소속 || item.team) {
      resolvedTeam = item.팀 || item.구단 || item.소속 || item.team;
    }
    if (item.포지션 || item.position) {
      resolvedPosition = item.포지션 || item.position;
    }

    // 1. 객체 내부에 `history` 배열이 존재하는 경우 순회하여 연도별 기록 추출 (상위 playerId 강제 주입)
    if (Array.isArray(item.history)) {
      item.history.forEach((h: any) => {
        if (h && typeof h === "object") {
          const hPid = extractValidPid(h) || itemPid;
          records.push({
            ...h,
            ...(hPid ? { playerId: hPid } : {}),
            선수명: h.선수명 || h.이름 || h.name || name || trimmedName,
            팀: h.팀 || h.구단 || h.team || resolvedTeam,
            포지션: h.포지션 || h.position || resolvedPosition,
            "CS%": (h["CS%"] !== undefined && h["CS%"] !== null && h["CS%"] !== "") ? h["CS%"] : (extractCsFromObject(h) ?? extractCsFromObject(item)),
            OPS: (h["OPS"] !== undefined && h["OPS"] !== null && h["OPS"] !== "") ? h["OPS"] : (extractOpsFromObject(h) ?? extractOpsFromObject(item)),
            WAR: (h["WAR"] !== undefined && h["WAR"] !== null && h["WAR"] !== "") ? h["WAR"] : (extractWarFromObject(h) ?? extractWarFromObject(item)),
          });
        }
      });
    }

    // 2. 객체 자체에 연도, 스탯 정보, 또는 playerId가 포함된 경우 레코드로 추가
    const warVal = extractWarFromObject(item);
    const eraVal = extractEraFromObject(item);
    const whipVal = extractWhipFromObject(item);
    const wlsVal = extractWlsFromObject(item);
    const hasYear = item.연도 !== undefined || item.시즌 !== undefined || item.year !== undefined || item.Year !== undefined;
    const hasStat =
      Boolean(itemPid) ||
      item["CS%"] !== undefined ||
      item["도루저지율"] !== undefined ||
      item.OPS !== undefined ||
      item.WAR !== undefined ||
      item.war !== undefined ||
      item.War !== undefined ||
      item.타율 !== undefined ||
      item.홈런 !== undefined ||
      item.HR !== undefined ||
      item.ERA !== undefined ||
      item.era !== undefined ||
      item.WHIP !== undefined ||
      item.whip !== undefined ||
      item.이닝 !== undefined ||
      item.IP !== undefined ||
      item["승/홀/세"] !== undefined ||
      item["승/패/세"] !== undefined ||
      eraVal !== undefined ||
      whipVal !== undefined ||
      wlsVal !== undefined ||
      item["핵심 스탯(WAR)"] !== undefined ||
      item["핵심스탯(WAR)"] !== undefined ||
      item["최근 WAR"] !== undefined ||
      item["최근WAR"] !== undefined ||
      item["현재 연봉"] !== undefined ||
      item["현재연봉"] !== undefined ||
      warVal !== 0;

    if (hasYear || hasStat) {
      records.push({
        ...item,
        ...(itemPid ? { playerId: itemPid } : {}),
        선수명: name || trimmedName,
        팀: resolvedTeam,
        포지션: resolvedPosition,
        "CS%": (item["CS%"] !== undefined && item["CS%"] !== null && item["CS%"] !== "") ? item["CS%"] : extractCsFromObject(item),
        OPS: (item["OPS"] !== undefined && item["OPS"] !== null && item["OPS"] !== "") ? item["OPS"] : extractOpsFromObject(item),
        WAR: (item["WAR"] !== undefined && item["WAR"] !== null && item["WAR"] !== "") ? item["WAR"] : (warVal !== 0 ? warVal : extractWarFromObject(item)),
        ERA: (item.ERA !== undefined && item.ERA !== null && item.ERA !== "") ? item.ERA : eraVal,
        WHIP: (item.WHIP !== undefined && item.WHIP !== null && item.WHIP !== "") ? item.WHIP : whipVal,
        "승/홀/세": (item["승/홀/세"] !== undefined && item["승/홀/세"] !== null && item["승/홀/세"] !== "") ? item["승/홀/세"] : wlsVal,
        "핵심 스탯(WAR)": item["핵심 스탯(WAR)"] ?? item["핵심스탯(WAR)"] ?? (warVal !== 0 ? warVal : undefined),
        "최근 WAR": item["최근 WAR"] ?? item["최근WAR"] ?? (warVal !== 0 ? warVal : undefined),
      });
    }
  };

  if (Array.isArray(j?.data)) {
    j.data.forEach(processItem);
  } else if (j?.data && typeof j.data === "object") {
    processItem(j.data);
  } else if (Array.isArray(j)) {
    j.forEach(processItem);
  } else if (j && typeof j === "object") {
    if (Array.isArray(j.history)) {
      j.history.forEach((h: any) => {
        if (h && typeof h === "object") {
          const hPid = extractValidPid(h) || rootPlayerId;
          records.push({
            ...h,
            ...(hPid ? { playerId: hPid } : {}),
            선수명: h.선수명 || h.이름 || h.name || j.선수명 || j.이름 || j.name || trimmedName,
            팀: h.팀 || h.구단 || j.팀 || j.구단 || targetTeam,
            포지션: h.포지션 || j.포지션 || resolvedPosition,
            "CS%": (h["CS%"] !== undefined && h["CS%"] !== null && h["CS%"] !== "") ? h["CS%"] : (extractCsFromObject(h) ?? extractCsFromObject(j)),
            OPS: (h["OPS"] !== undefined && h["OPS"] !== null && h["OPS"] !== "") ? h["OPS"] : (extractOpsFromObject(h) ?? extractOpsFromObject(j)),
            WAR: (h["WAR"] !== undefined && h["WAR"] !== null && h["WAR"] !== "") ? h["WAR"] : (extractWarFromObject(h) ?? extractWarFromObject(j)),
          });
        }
      });
    }
    processItem(j);
  }

  return { records, resolvedTeam, resolvedPosition };
}

/**
 * 특정 연도의 여러 부문 레코드(타자, 수비, 주루, 투수 등)를 하나의 완전한 단일 레코드로 안전하게 병합
 */
export function mergeRawRecordsForYear(records: DbRawPlayerRecord[], year: number, name: string): DbRawPlayerRecord | null {
  const matchRecs = records.filter((r) => {
    const yRaw = getValue(r, ["연도", "시즌", "year", "Year", "season"]);
    const y = typeof yRaw === "number" ? yRaw : parseInt(String(yRaw).replace(/[^0-9]/g, ""), 10);
    return y === year;
  });

  if (matchRecs.length === 0) return null;

  const merged: DbRawPlayerRecord = {
    선수명: name,
    연도: year
  };

  matchRecs.forEach((r) => {
    const category = String(getValue(r, ["부문", "구분", "category", "type"]) || "").trim();

    // 3. 투수 IP vs 수비 IP 충돌 예외 처리
    if (category.includes("수비")) {
      merged.defenseRecord = r;
      const defIp = getValue(r, ["IP", "수비이닝", "수비 이닝", "이닝"]);
      if (defIp !== undefined && defIp !== null && defIp !== "" && defIp !== "-") {
        merged.DEF_IP = defIp;
        merged.IP = defIp; // 수비수/포수 기본 이닝
      }
      const cs = extractCsFromObject(r);
      if (cs !== undefined) {
        merged["CS%"] = cs;
      }
      const pb = getValue(r, ["PB/9", "Pass/9", "PASS/9", "BLK/9", "PB", "폭투포일"]);
      if (pb !== undefined && pb !== null && pb !== "" && pb !== "-") {
        merged["Pass/9"] = pb;
        merged["PB/9"] = pb;
      }
    } else if (category.includes("타자") || category.includes("타격")) {
      merged.batterRecord = r;
    } else if (category.includes("투수")) {
      merged.pitcherRecord = r;
      const pitIp = getValue(r, ["IP", "투수이닝", "투수 이닝", "이닝"]);
      if (pitIp !== undefined && pitIp !== null && pitIp !== "" && pitIp !== "-") {
        merged.PIT_IP = pitIp;
        if (!merged.DEF_IP) merged.IP = pitIp;
      }
    }

    // 모든 키를 순회하여 병합 (빈 값이 아닌 경우 보존)
    Object.keys(r).forEach((k) => {
      const v = r[k];
      if (v !== undefined && v !== null && v !== "" && v !== "-") {
        if (merged[k] === undefined || merged[k] === null || merged[k] === "" || merged[k] === "-") {
          merged[k] = v;
        } else if (category.includes("수비") && (k === "CS%" || k === "IP" || k === "PB" || k === "POS" || k === "PB/9" || k === "Pass/9")) {
          merged[k] = v;
        }
      }
    });
  });

  return merged;
}

/**
 * 선수의 이름 및 소속 구단을 기준으로 구글 스프레드시트 DB (Stat_Master_DB 및 구단 로스터 시트)에서 성적 및 프로필 조회
 */
export async function fetchPlayerFromDatabase(playerName: string, teamName?: string): Promise<DbFetchResult> {
  const trimmedName = playerName.trim();
  const targetTeam = teamName ? teamName.trim() : "";

  if (!trimmedName) {
    return {
      success: false,
      playerName: "",
      records: [],
      error: "선수 이름을 입력해주세요."
    };
  }

  // 1. 기본 API 호출 (이름 name 및 사용자가 선택한 소속 구단 team 파라미터 1순위 전송 + 타임스탬프 &t=)
  // 환경 변수 없이 직접 배포된 구글 Apps Script Web App URL 하드코딩 적용
  const GAS_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
  const timestamp = new Date().getTime();
  const isBrowser = typeof window !== "undefined";
  const proxyBase = isBrowser ? "/api/db/proxy-gas" : "http://localhost:3000/api/db/proxy-gas";

  const candidateUrls = [
    // 백엔드 프록시 (브라우저 CORS 완전 회피)
    ...(targetTeam ? [`${proxyBase}?name=${encodeURIComponent(trimmedName)}&team=${encodeURIComponent(targetTeam)}&t=${timestamp}`] : []),
    `${proxyBase}?name=${encodeURIComponent(trimmedName)}&t=${timestamp}`,
    // 소속 구단(team)이 선택되어 있다면 name과 team을 직접 전송
    ...(targetTeam ? [`https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec?name=${encodeURIComponent(trimmedName)}&team=${encodeURIComponent(targetTeam)}&t=${timestamp}`] : []),
    `https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec?name=${encodeURIComponent(trimmedName)}&t=${timestamp}`,
    `https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec?name=${encodeURIComponent(trimmedName)}&sheet=Stat_Master_DB&t=${timestamp}`,
    `https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec?name=${encodeURIComponent(trimmedName)}&sheetName=Stat_Master_DB&t=${timestamp}`,
    `https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec?team=Stat_Master_DB&name=${encodeURIComponent(trimmedName)}&t=${timestamp}`,
  ];

  let rawList: DbRawPlayerRecord[] = [];
  let foundTeamName = targetTeam;

  for (const url of candidateUrls) {
    try {
      console.log(`🌐 DB fetch 시도: ${url}`);
      const res = await fetch(url);
      if (res.ok) {
        const j = await res.json();
        const extracted = extractRecordsFromResponse(j, trimmedName, targetTeam);
        if (extracted.records.length > 0) {
          rawList = extracted.records;
          if (extracted.resolvedTeam) foundTeamName = extracted.resolvedTeam;
          break;
        }
      }
    } catch (e) {
      console.warn(`URL fetch 실패: ${url}`, e);
    }
  }

  // 만약 못 찾았으면 모든 KBO 구단별 파라미터로도 검색
  if (rawList.length === 0) {
    const teamsToSearch: string[] = targetTeam
      ? [targetTeam, ...ALL_KBO_TEAMS.filter((t) => t !== targetTeam)]
      : ALL_KBO_TEAMS;

    const searchPromises = teamsToSearch.map(async (t) => {
      try {
        const teamTimestamp = new Date().getTime();
        const res = await fetch(`https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec?name=${encodeURIComponent(trimmedName)}&team=${encodeURIComponent(t)}&t=${teamTimestamp}`);
        if (!res.ok) return null;
        const j = await res.json();
        const extracted = extractRecordsFromResponse(j, trimmedName, t);
        if (extracted.records.length > 0) {
          return { team: extracted.resolvedTeam || t, list: extracted.records };
        }
        return null;
      } catch {
        return null;
      }
    });

    const results = await Promise.all(searchPromises);
    const found = results.find((r) => r !== null && r.list.length > 0);
    if (found) {
      rawList = found.list;
      foundTeamName = found.team;
    }
  }

  // 응답된 rawList에서 해당 선수와 일치하는 레코드 필터링
  const matchedRecords = rawList.filter((r) => {
    const rName = (r.선수명 || r.이름 || r.name || "").trim();
    if (!rName) return true;
    return rName === trimmedName || rName.includes(trimmedName) || trimmedName.includes(rName);
  });

  const finalRecords = matchedRecords.length > 0 ? matchedRecords : rawList;

  if (finalRecords.length > 0) {
    const d2024 = mergeRawRecordsForYear(finalRecords, 2024, trimmedName);
    const d2025 = mergeRawRecordsForYear(finalRecords, 2025, trimmedName);
    const d2026 = mergeRawRecordsForYear(finalRecords, 2026, trimmedName);

    const firstRec = finalRecords[0];
    const resolvedTeam = firstRec.팀 || firstRec.구단 || firstRec.소속 || firstRec.team || foundTeamName || "롯데 자이언츠";
    const summaryRec = finalRecords.find((r) => {
      const y = r.연도 || r.시즌 || r.year;
      return !y && (extractWarFromObject(r) !== 0 || r["핵심 스탯(WAR)"] !== undefined || r["최근 WAR"] !== undefined || r["현재 연봉"] !== undefined);
    }) || finalRecords[0];

    return {
      success: true,
      playerName: trimmedName,
      teamName: resolvedTeam,
      records: finalRecords,
      summaryRecord: summaryRec,
      stat2024: d2024,
      stat2025: d2025,
      stat2026: d2026
    };
  }

  return {
    success: false,
    playerName: trimmedName,
    records: [],
    error: "DB에서 해당 선수를 찾을 수 없습니다."
  };
}

/**
 * DB 결과 레코드를 애플리케이션의 Player 모델 형태로 변환/병합
 */
export function convertDbToPlayer(
  dbResult: DbFetchResult,
  fallbackBase?: Partial<Player>
): Player | null {
  if (!dbResult.success || dbResult.records.length === 0) {
    return null;
  }

  const latestRecord = dbResult.stat2026 || dbResult.stat2025 || dbResult.stat2024 || dbResult.records[0];
  const summaryRec = dbResult.summaryRecord || dbResult.records.find((r) => extractWarFromObject(r) !== 0 || r["핵심 스탯(WAR)"] !== undefined || r["최근 WAR"] !== undefined) || latestRecord;

  const name = latestRecord.선수명 || latestRecord.이름 || latestRecord.name || dbResult.playerName || fallbackBase?.name || "선수";
  const team = latestRecord.팀 || latestRecord.구단 || latestRecord.소속 || dbResult.teamName || fallbackBase?.team || "롯데 자이언츠";
  const position = cleanPosition(latestRecord.포지션 || fallbackBase?.position || "내야수");
  const age = parsePlayerAge(latestRecord.나이 ?? latestRecord.age ?? summaryRec?.나이 ?? fallbackBase?.age);
  const draftInfo = parseDraftYear(latestRecord["입단 연도"] ?? latestRecord["입단연도"] ?? latestRecord.입단연도 ?? summaryRec?.["입단 연도"] ?? fallbackBase?.draftYear);
  const rawPidForService =
    getValue(latestRecord, ["playerId", "player_id", "playerid", "선수ID", "ID", "id"]) ??
    getValue(summaryRec, ["playerId", "player_id", "playerid", "선수ID", "ID", "id"]) ??
    (fallbackBase as any)?.playerId ??
    fallbackBase?.id;
  const kboFaService = calculateKboFaServiceTimeFromDbSync(name, team, rawPidForService);
  const serviceTime = kboFaService
    ? kboFaService.formatted
    : parseServiceTime(latestRecord["등록일수"] !== undefined ? latestRecord["등록일수"] : (latestRecord.등록일수 ?? summaryRec?.["등록일수"] ?? fallbackBase?.serviceTime));
  const salaryCurrent = parsePlayerSalary(latestRecord["현재 연봉"] !== undefined ? latestRecord["현재 연봉"] : (latestRecord["현재연봉"] ?? latestRecord.연봉 ?? summaryRec?.["현재 연봉"] ?? fallbackBase?.salaryCurrent));
  
  const latestAvg = parsePlayerAvg(latestRecord.타율 ?? latestRecord.AVG ?? latestRecord.avg ?? latestRecord.Avg) ?? 0;
  const latestOps = parsePlayerOps(latestRecord.OPS ?? latestRecord.ops ?? latestRecord.Ops) ?? 0;
  const latestHr = parsePlayerHr(latestRecord.홈런 ?? latestRecord.HR ?? latestRecord.hr ?? latestRecord.Hr) ?? 0;
  
  // 투수 최신 지표 확실한 추출
  const latestEra = extractEraFromObject(latestRecord) ?? extractEraFromObject(dbResult.stat2026) ?? extractEraFromObject(summaryRec) ?? extractEraFromObject(fallbackBase) ?? fallbackBase?.stats?.find((s) => s.era !== undefined)?.era;
  const latestWhip = extractWhipFromObject(latestRecord) ?? extractWhipFromObject(dbResult.stat2026) ?? extractWhipFromObject(summaryRec) ?? extractWhipFromObject(fallbackBase) ?? fallbackBase?.stats?.find((s) => s.whip !== undefined)?.whip;
  const latestWls = extractWlsFromObject(latestRecord) ?? extractWlsFromObject(dbResult.stat2026) ?? extractWlsFromObject(summaryRec) ?? extractWlsFromObject(fallbackBase) ?? fallbackBase?.stats?.find((s) => s.wls !== undefined)?.wls;

  // 마스터 프로필 객체, 2026 레코드, latestRecord, fallbackBase 순서로 유효한 최신 WAR 추출
  const dbWar = extractWarFromObject(summaryRec) || extractWarFromObject(dbResult.stat2026) || extractWarFromObject(latestRecord);
  const fallbackWar = fallbackBase?.stats?.[fallbackBase.stats.length - 1]?.war ?? 0;
  const effectiveLatestWar = dbWar !== 0 ? dbWar : fallbackWar;

  // 3개년 스탯 조립 (해당 연도 값이 없으면 0 반환)
  const stats: PlayerStat[] = [];
  
  const dbSalHist = getPlayerSalaryHistoryFromDbSync(name, team).salaries;

  [2024, 2025, 2026].forEach((year) => {
    const raw = (year === 2024 ? dbResult.stat2024 : year === 2025 ? dbResult.stat2025 : dbResult.stat2026);
    if (raw) {
      const yAvg = parsePlayerAvg(raw.타율 ?? raw.AVG ?? raw.avg ?? raw.Avg) ?? 0;
      const yOps = parsePlayerOps(raw.OPS ?? raw.ops ?? raw.Ops) ?? 0;
      const yHr = parsePlayerHr(raw.홈런 ?? raw.HR ?? raw.hr ?? raw.Hr) ?? 0;
      const parsedYWar = parsePlayerWar(raw["핵심 스탯(WAR)"] !== undefined ? raw["핵심 스탯(WAR)"] : (raw["최근 WAR"] ?? raw.WAR ?? raw.war));
      const yWar = (year === 2026 && effectiveLatestWar !== 0) ? effectiveLatestWar : parsedYWar;
      // 💡 Profile_DB(2026) 및 Roster_History_DB(26년 이전) 연봉 최우선 반영
      let ySalary = dbSalHist[year] || (
        year === 2026
          ? parsePlayerSalary(raw["현재 연봉"] ?? raw["현재연봉"] ?? raw.연봉 ?? raw.salary)
          : parsePlayerSalary(raw.연봉 ?? raw.salary)
      );
      const yEra = extractEraFromObject(raw) ?? (year === 2026 ? latestEra : undefined);
      const yWhip = extractWhipFromObject(raw) ?? (year === 2026 ? latestWhip : undefined);
      const yWls = extractWlsFromObject(raw) ?? (year === 2026 ? latestWls : undefined);

      stats.push({
        year,
        avg: yAvg,
        ops: yOps,
        war: yWar,
        hr: yHr,
        era: yEra,
        whip: yWhip,
        wls: yWls,
        salary: ySalary
      });
    } else {
      const existing = fallbackBase?.stats?.find((s) => s.year === year);
      if (existing) {
        stats.push({
          ...existing,
          war: (year === 2026 && effectiveLatestWar !== 0) ? effectiveLatestWar : existing.war,
          era: existing.era ?? (year === 2026 ? latestEra : undefined),
          whip: existing.whip ?? (year === 2026 ? latestWhip : undefined),
          wls: existing.wls ?? (year === 2026 ? latestWls : undefined),
        });
      } else {
        stats.push({
          year,
          avg: year === 2026 ? latestAvg : 0,
          ops: year === 2026 ? latestOps : 0,
          war: year === 2026 ? effectiveLatestWar : 0,
          hr: year === 2026 ? latestHr : 0,
          era: year === 2026 ? latestEra : undefined,
          whip: year === 2026 ? latestWhip : undefined,
          wls: year === 2026 ? latestWls : undefined,
          salary: year === 2026 ? salaryCurrent : 0
        });
      }
    }
  });

  // 최신 연도(2026) 스탯에 effectiveLatestWar 안전하게 보장
  const s2026 = stats.find((s) => s.year === 2026) || stats[stats.length - 1];
  if (s2026 && effectiveLatestWar !== 0) {
    s2026.war = effectiveLatestWar;
  }

  // 계약기간 및 에이전트 안전 추출 (구글 시트 '에이전트 계약기간' 및 '에이전트' 키 우선 매핑)
  const resolvedContractPeriod =
    latestRecord["에이전트 계약기간"] ||
    latestRecord["에이전트 계약기간 관리"] ||
    latestRecord["계약기간"] ||
    fallbackBase?.contractPeriod ||
    "-";

  const rawAgentValue =
    latestRecord["에이전트"] ||
    latestRecord["담당 에이전트"] ||
    latestRecord["담당에이전트"] ||
    latestRecord.agent ||
    fallbackBase?.agent;

  const resolvedAgent =
    rawAgentValue && String(rawAgentValue).trim() && String(rawAgentValue).trim() !== "미정"
      ? String(rawAgentValue).trim()
      : "미정";

  // 💡 DB 레코드에서 선수의 고유 playerId(예: 55996, 65056)를 찾아 보존
  const recWithPid = dbResult.records.find((r) => getValue(r, ["playerId", "player_id", "선수ID", "id", "ID"]) !== undefined);
  const rawPid = recWithPid
    ? getValue(recWithPid, ["playerId", "player_id", "선수ID", "id", "ID"])
    : ((fallbackBase as any)?.playerId ?? fallbackBase?.id);
  const cleanPid = rawPid !== undefined && rawPid !== null
    ? String(rawPid).trim().replace(/\.0$/, "")
    : "";
  const validPlayerId = /^\d+$/.test(cleanPid) ? cleanPid : ((fallbackBase as any)?.playerId || undefined);

  const playerResult: Player = {
    id: validPlayerId || fallbackBase?.id || `db_player_${Date.now()}`,
    name,
    team,
    position,
    age,
    salaryCurrent,
    draftYear: draftInfo.draftYear,
    serviceTime,
    contractPeriod: resolvedContractPeriod,
    agent: resolvedAgent,
    stats: stats.length > 0 ? stats : (fallbackBase?.stats || [])
  };
  if (validPlayerId) {
    (playerResult as any).playerId = validPlayerId;
  }
  return playerResult;
}

export interface DbTeamPlayer {
  id?: string;
  playerId?: string | number;
  name: string;
  age: number | string;
  position: string;
  war: number;
  war2025?: number;
  salary: number;
  draftYear: number | string;
  draftYearDisplay?: string;
  draftRank?: string;
  serviceTime: string;
  team: string;
  hitterStats?: any;
  pitcherStats?: any;
  stats?: any[];
  targetStat?: any;
  pa?: number;
  ip?: number;
  g?: number;
  games?: number;
  [key: string]: any;
}

/**
 * 구글 스프레드시트 Profile_DB 시트의 K열(지명순위)에 '자유선발', '외국인선수', '아시아쿼터' 단어가 포함된
 * 외국인/아시아쿼터/자유선발 선수를 식별하는 판정 함수입니다.
 */
export const EXCLUDED_DRAFT_KEYWORDS = ['자유선발', '외국인선수', '아시아쿼터'] as const;

/**
 * Profile_DB 시트에 등록된 K열(지명순위) 대상 선수명 매핑 (외국인 선수, 아시아쿼터, 자유선발)
 */
export const KNOWN_PROFILE_DB_EXCLUDED_PLAYERS = new Set<string>([
  // LG 트윈스
  '웰스', '카라스코', '리오스', '케네디', '치리노스', '톨허스트', '오스틴', '에르난데스', '엔스', '켈리', '플럿코', '코엔 윈',
  // 삼성 라이온즈
  '페덱', '보스', '오러클린', '사토시', '미야지', '디아즈', '레예스', '코너', '카디네스', '후라도', '뷰캐넌', '피렐라', '수아레즈', '와이드너', '가라비토', '맥키넌',
  // SSG 랜더스
  '마드리스', '긴지로', '타케다', '베니지아노', '해치', '화이트', '아빌라', '에레디아', '엘리아스', '앤더슨', '더거', '맥브룸', '맥카티', '시라카와',
  // NC 다이노스
  '블레인', '토다', '버하겐', '테일러', '라일리', '데이비슨', '하트', '카스타노', '페디', '요키시', '태너', '마틴',
  // KT 위즈
  '사우어', '대니엘', '로건', '보쉴리', '스기모토', '힐리어드', '쿠에바스', '벤자민', '로하스', '알포드', '슐서', '스티븐슨', '패트릭', '헤이수스',
  // 두산 베어스
  '세베리노', '잭로그', '카메론', '타무라', '타카다', '플렉센', '브랜든', '알칸타라', '발라조빅', '제러드', '딜런', '라모스', '케이브', '콜어빈',
  // 롯데 자이언츠
  '로드리게스', '비슬리', '이이무라', '쿄야마', '레이예스', '윌커슨', '반즈', '구드럼', '감보아', '렉스', '벨라스케즈', '스트레일리',
  // 한화 이글스
  '왕옌청', '에르난데스', '짐머맨', '쿠싱', '화이트', '페라자', '페냐', '산체스', '바리아', '와이스', '리베라토', '스미스', '오그레디', '윌리엄스', '폰세', '플로리얼',
  // 키움 히어로즈
  '유토', '로젠버그', '브룩스', '와일스', '히우라', '후라도', '헤이수스', '도슨', '엔마누엘', '러셀', '맥키니', '메르세데스', '스톤', '푸이그', '알칸타라',
  // KIA 타이거즈
  '위즈덤', '데일', '아데를린', '올러', '카스트로', '네일', '알드레드', '라우어', '소크라테스', '파노니', '크로우', '메디나', '스타우트'
]);

/**
 * 선수 정보(지명순위 텍스트 또는 선수명)를 바탕으로 Profile_DB 시트의 K열(지명순위) 제외 기준에 해당하는지 판별합니다.
 * (외국인 선수, 아시아쿼터, 자유선발)
 */
export function isProfileDbExcludedByDraftRank(player: {
  draftRank?: string;
  name?: string;
  salary?: number;
  serviceTime?: string;
  draftYearDisplay?: string;
  draftYear?: string | number;
}): boolean {
  if (!player) return false;
  
  const cleanName = (player.name || '').replace(/\s+/g, '');

  // 1. Profile_DB 시트에 등록된 외국인선수/아시아쿼터/자유선발 선수 목록 매칭 (최우선 판정)
  if (cleanName && KNOWN_PROFILE_DB_EXCLUDED_PLAYERS.has(cleanName)) {
    return true;
  }

  // 2. K열(지명순위), 입단연도 등 모든 텍스트에 '자유선발', '외국인선수', '외국인', '아시아쿼터' 단어가 포함되어 있는지 확인
  const textCandidates = [
    player.draftRank,
    player.draftYearDisplay,
    player.draftYear,
    (player as any)?.draftOrder,
    (player as any)?.["지명순위"],
    (player as any)?.["입단 연도"],
    (player as any)?.["입단정보"]
  ];

  for (const text of textCandidates) {
    if (text) {
      const s = String(text).trim();
      if (['자유선발', '외국인선수', '외국인', '아시아쿼터'].some((kw) => s.includes(kw))) {
        return true;
      }
    }
  }

  // 3. 1997년생 베네수엘라 투수 '신상연'과 같이 동명이인이면서 자유선발인 케이스 (연봉 5억 이상)
  if (cleanName === '신상연' && (player.salary || 0) >= 50000) {
    return true;
  }

  return false;
}

export interface DbTeamRosterResult {
  success: boolean;
  teamName: string;
  players: DbTeamPlayer[];
  error?: string;
}

/**
 * 나이 필드 파서 (생년월일 YYYY-MM-DD 또는 숫자 나이 대응, 없으면 0 반환)
 */
export function parsePlayerAge(rawAge: any): number {
  if (typeof rawAge === "number" && !isNaN(rawAge)) return rawAge;
  if (!rawAge) return 0;
  const str = String(rawAge).trim();
  // 생년월일 형식인 경우 (예: "2001-05-09..." 또는 "2001-05-09")
  const dateMatch = str.match(/^(\d{4})/);
  if (dateMatch) {
    const birthYear = parseInt(dateMatch[1], 10);
    const currentYear = new Date().getFullYear();
    const calculatedAge = currentYear - birthYear;
    return calculatedAge > 0 && calculatedAge < 80 ? calculatedAge : 0;
  }
  const num = parseInt(str, 10);
  return isNaN(num) ? 0 : num;
}

/**
 * 연봉 필드 파서 (해당되는 값이 없으면 0 반환)
 * - 데이터베이스에는 연봉이 만원 단위 숫자(예: 6000 -> 6,000만원, 9500 -> 9,500만원, 40000 -> 4억원, 100000 -> 10억원, 220000 -> 22억원)로 저장되어 있습니다.
 * - 500만 미만의 숫자는 만원 단위로 판단하여 10,000을 곱해 원(KRW) 단위로 변환합니다.
 * - 500만 이상의 숫자는 이미 원(KRW) 단위로 계산된 값이므로 그대로 보존합니다.
 * - 500억원 초과의 기형적 숫자는 중복 10,000 곱셈 오류를 복원합니다.
 */
export function parsePlayerSalary(rawSalary: any): number {
  if (rawSalary === undefined || rawSalary === null || rawSalary === "") return 0;
  let num = typeof rawSalary === "number" ? rawSalary : parseFloat(String(rawSalary).replace(/,/g, "").replace(/[^0-9.-]/g, ""));
  if (isNaN(num) || num <= 0) return 0;

  // 500억원 초과 비정상적인 값(과거 중복 곱하기 오류) 복원
  while (num > 50000000000) {
    num = Math.round(num / 10000);
  }

  // 500만 미만의 숫자는 만원 단위(예: 3000 -> 3천만원, 6000 -> 6천만원, 9500 -> 9,500만원, 40000 -> 4억원, 100000 -> 10억원)로 판단하여 10,000을 곱함
  if (num < 5000000) {
    return num * 10000;
  }
  return num;
}

/**
 * DB 원본 연봉 파서 (순수 숫자 만원 단위 보존)
 * - 임의로 * 10000 곱하기 연산을 하거나 문자열을 붙이지 않고, DB 원본 숫자(예: 6000, 9500, 105000) 그대로 반환
 * - 500만 원 이상(원 단위)의 숫자가 들어온 경우 10,000으로 나누어 만원 단위로 복원 (예: 60,000,000 -> 6,000)
 */
export function parsePlayerSalaryToManwon(rawSalary: any): number {
  if (rawSalary === undefined || rawSalary === null || rawSalary === "") return 0;
  let num = typeof rawSalary === "number" ? rawSalary : parseFloat(String(rawSalary).replace(/,/g, "").replace(/[^0-9.-]/g, ""));
  if (isNaN(num) || num <= 0) return 0;

  // 500억원 초과 비정상적인 값 복원
  while (num > 50000000000) {
    num = Math.round(num / 10000);
  }

  // 5,000,000(500만) 이상의 숫자는 원(KRW) 단위이므로 10,000으로 나누어 만원 단위로 복원 (예: 60,000,000원 -> 6,000만원)
  while (num >= 5000000) {
    num = num / 10000;
  }
  return Math.round(num);
}

/**
 * 포지션 정제 파서 (우투좌타 등 투타 정보를 제외하고 순수 포지션명만 추출)
 */
export function cleanPosition(rawPos: any): string {
  if (!rawPos) return "";
  let str = String(rawPos).trim();
  
  // 1. 괄호 안의 투타 정보 제거: (우투우타), (우투좌타), (좌투좌타), (우언우타), (우언좌타), (우사좌타), (우투양타) 등
  str = str.replace(/\([^\)]*(?:투|타|언|사|hand|bat|throw)[^\)]*\)/gi, '');
  str = str.replace(/\[[^\]]*(?:투|타|언|사|hand|bat|throw)[^\]]*\]/gi, '');
  
  // 2. 괄호 없는 투타 단어 제거: 우투우타, 우투좌타, 좌투좌타, 우투양타, 좌투우타, 좌투양타, 우언우타, 우언좌타, 우사우타, 우사좌타, 우투, 좌투, 우타, 좌타, 양타 등
  str = str.replace(/(?:우투우타|우투좌타|우투양타|좌투좌타|좌투우타|좌투양타|우언우타|우언좌타|우사우타|우사좌타)/g, '');
  str = str.replace(/\b(?:우투|좌투|우타|좌타|양타|우언|좌언|우사|좌사)\b/g, '');
  
  // 3. 특수문자 및 공백 정리
  str = str.replace(/[\/\-_,·]/g, ' ').replace(/\s+/g, ' ').trim();
  
  // 4. 주요 포지션 키워드 우선 매칭
  if (str.includes('투수')) return '투수';
  if (str.includes('포수')) return '포수';
  if (str.includes('1루수')) return '1루수';
  if (str.includes('2루수')) return '2루수';
  if (str.includes('3루수')) return '3루수';
  if (str.includes('유격수')) return '유격수';
  if (str.includes('좌익수')) return '좌익수';
  if (str.includes('중견수')) return '중견수';
  if (str.includes('우익수')) return '우익수';
  if (str.includes('내야수') || str.includes('내야')) return '내야수';
  if (str.includes('외야수') || str.includes('외야')) return '외야수';
  if (str.includes('지명타자')) return '지명타자';
  
  return str || '';
}

/**
 * 입단 연도 파서 (예: "22SSG", "2022", 2022, 없으면 0 반환)
 */
export function parseDraftYear(rawDraft: any): { draftYear: number; display: string } {
  if (!rawDraft) return { draftYear: 0, display: "0" };
  const str = String(rawDraft).trim();
  
  // 4자리 연도
  const y4Match = str.match(/\b(19\d{2}|20\d{2})\b/);
  if (y4Match) {
    const year = parseInt(y4Match[1], 10);
    return { draftYear: year, display: `${year}년` };
  }

  // "22SSG" 또는 "22년" 같은 2자리 연도 접두사
  const y2Match = str.match(/^(\d{2})/);
  if (y2Match) {
    const y2 = parseInt(y2Match[1], 10);
    const fullYear = y2 >= 70 ? 1900 + y2 : 2000 + y2;
    return { draftYear: fullYear, display: str.includes("년") ? str : `${str}` };
  }

  const parsed = parseInt(str, 10);
  if (!isNaN(parsed) && parsed > 1950 && parsed < 2050) {
    return { draftYear: parsed, display: `${parsed}년` };
  }

  return { draftYear: 0, display: str || "0" };
}

/**
 * 1군 등록일수 기반 FA / 비FA 자격 판별 결과 인터페이스
 */
export interface ServiceTimeFaStatus {
  raw: string | number;
  display: string; // 예: "3년 53일"
  seasons: number; // 1군 충족 시즌 수 (1시즌 = 145일 기준)
  remainDays: number; // 잔여 일수
  totalDays: number; // 환산 총 등록일수
  isNonFA: boolean; // 7시즌(1,015일) 미만이면 비FA(true), 충족 시 FA(false)
  faRequirementSeasons: number; // 기준 시즌 수 (7시즌)
  remainingSeasonsToFA: number; // FA 취득까지 남은 시즌 수
}

/**
 * 선수 등록일수 텍스트/숫자 파서 및 KBO 1군 등록일수 기준 FA 자격 취득 요건 판정 함수
 * - KBO 규약: 정규시즌 1군 등록일수 145일 이상 = 1시즌 인정
 * - FA 자격 기준: 정규시즌 7시즌 (총 1,015일) 이상 시 FA 충족, 미만 시 비FA
 * - 지원 형식: '3년 53일', '3년', '488일', 숫자 488, '5시즌 30일' 등
 */
export function parseServiceTimeFaStatus(rawService: any): ServiceTimeFaStatus {
  const FA_REQ_SEASONS = 7; // KBO FA 요건 기준 시즌 (약 7~8시즌 중 최소 7시즌)
  const DAYS_PER_SEASON = 145; // 1시즌 인정 기준 등록일수

  if (rawService === undefined || rawService === null || rawService === "" || rawService === "0" || rawService === 0) {
    return {
      raw: rawService ?? "",
      display: "0일",
      seasons: 0,
      remainDays: 0,
      totalDays: 0,
      isNonFA: true,
      faRequirementSeasons: FA_REQ_SEASONS,
      remainingSeasonsToFA: FA_REQ_SEASONS
    };
  }

  // 1. 순수 숫자 또는 숫자형 문자열 (예: 367, "367")
  if (typeof rawService === "number" || /^\d+$/.test(String(rawService).trim())) {
    const totalDays = typeof rawService === "number" ? rawService : parseInt(String(rawService).trim(), 10);
    const seasons = Math.floor(totalDays / DAYS_PER_SEASON);
    const remainDays = totalDays % DAYS_PER_SEASON;
    const isNonFA = seasons < FA_REQ_SEASONS;
    const display = seasons > 0 
      ? (remainDays > 0 ? `${seasons}년 ${remainDays}일` : `${seasons}년`)
      : `${totalDays}일`;

    return {
      raw: rawService,
      display,
      seasons,
      remainDays,
      totalDays,
      isNonFA,
      faRequirementSeasons: FA_REQ_SEASONS,
      remainingSeasonsToFA: Math.max(0, FA_REQ_SEASONS - seasons)
    };
  }

  const str = String(rawService).trim();
  // 괄호 안 누적 일수 표기(예: "(총 668일)", "(568일)")는 FA 년/일 파싱에서 제외하여 오파싱 방지
  const mainStr = str.replace(/\([^)]*\)/g, "").trim();

  // 2. 'X년 Y일' 또는 'X시즌 Y일' 정규식 파싱
  const yearMatch = mainStr.match(/(\d+)\s*(?:년|시즌)/);
  const dayMatch = mainStr.match(/(\d+)\s*일/);

  let parsedYears = yearMatch ? parseInt(yearMatch[1], 10) : 0;
  let parsedDays = dayMatch ? parseInt(dayMatch[1], 10) : 0;

  // '년'이나 '시즌' 없이 '250일' 형태인 경우
  if (!yearMatch && dayMatch) {
    const totalDays = parsedDays;
    const seasons = Math.floor(totalDays / DAYS_PER_SEASON);
    const remainDays = totalDays % DAYS_PER_SEASON;
    const isNonFA = seasons < FA_REQ_SEASONS;
    const display = seasons > 0 
      ? (remainDays > 0 ? `${seasons}년 ${remainDays}일` : `${seasons}년`)
      : `${totalDays}일`;

    return {
      raw: rawService,
      display,
      seasons,
      remainDays,
      totalDays,
      isNonFA,
      faRequirementSeasons: FA_REQ_SEASONS,
      remainingSeasonsToFA: Math.max(0, FA_REQ_SEASONS - seasons)
    };
  }

  // 'X년 Y일' 형태인 경우
  const totalDays = parsedYears * DAYS_PER_SEASON + parsedDays;
  const seasons = parsedYears + Math.floor(parsedDays / DAYS_PER_SEASON);
  const remainDays = parsedDays % DAYS_PER_SEASON;
  const isNonFA = seasons < FA_REQ_SEASONS;

  const display = parsedYears > 0 
    ? (remainDays > 0 ? `${parsedYears}년 ${remainDays}일` : `${parsedYears}년`)
    : (parsedDays > 0 ? `${parsedDays}일` : str);

  return {
    raw: rawService,
    display: display || str,
    seasons,
    remainDays,
    totalDays,
    isNonFA,
    faRequirementSeasons: FA_REQ_SEASONS,
    remainingSeasonsToFA: Math.max(0, FA_REQ_SEASONS - seasons)
  };
}

/**
 * 괄호 속 일수가 1,000단위가 넘어가면 콤마로 구분 (예: (1028일) -> (1,028일))
 */
export function formatServiceTimeWithComma(str: string): string {
  if (!str) return "";
  return str.replace(/\((총\s*)?([\d,]+)\s*일\)/g, (_, prefix, digits) => {
    const num = parseInt(digits.replace(/,/g, ""), 10);
    const label = prefix ? prefix : "";
    return isNaN(num) ? `(${label}${digits}일)` : `(${label}${num.toLocaleString()}일)`;
  });
}

/**
 * 등록일수 파서 (예: 568 -> "3년 133일 (568일)", 1028 -> "7년 13일 (1,028일)", 69 -> "69일", 없으면 "0일" 반환)
 */
export function parseServiceTime(rawService: any): string {
  const status = parseServiceTimeFaStatus(rawService);
  if (status.totalDays > 0 && status.seasons > 0 && !status.display.includes("일)")) {
    return `${status.display} (${status.totalDays.toLocaleString()}일)`;
  }
  return formatServiceTimeWithComma(status.display);
}

/**
 * 구단명을 기준으로 구글 스프레드시트 5개 시트 JOIN DB에서 해당 구단 소속 선수 전체 로스터 조회
 */
export async function fetchTeamRosterFromDatabase(teamName: string): Promise<DbTeamRosterResult> {
  const trimmed = (teamName || "").trim();
  if (!trimmed) {
    return {
      success: false,
      teamName: "",
      players: [],
      error: "구단명을 입력해주세요."
    };
  }

  try {
    let rawList: any[] = [];
    let fetchSucceeded = false;

    // 1. 백엔드 프록시 캐시 우선 시도 (로컬 Node/Cloud Run 환경)
    try {
      const proxyRes = await fetch(`/api/db/team-roster?team=${encodeURIComponent(trimmed)}`);
      if (proxyRes.ok) {
        const proxyJson = await proxyRes.json();
        if (proxyJson && proxyJson.success && Array.isArray(proxyJson.data) && proxyJson.data.length > 0) {
          rawList = proxyJson.data;
          fetchSucceeded = true;
        }
      }
    } catch {
      // 프록시 호출 실패 시 직접 GAS URL로 진행
    }

    // 2. 프록시 실패 또는 미지원 환경일 때 구글 Apps Script Web App 직접 호출
    if (!fetchSucceeded) {
      const timestamp = new Date().getTime();
      const shortName = trimmed.replace(/(트윈스|위즈|랜더스|다이노스|베어스|타이거즈|라이온즈|히어로즈|이글스|자이언츠)/g, "").trim();
      const candidateNames = Array.from(new Set([shortName, trimmed])).filter(Boolean);

      for (const name of candidateNames) {
        try {
          const url = `https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec?team=${encodeURIComponent(name)}&t=${timestamp}`;
          const response = await fetch(url);
          if (response.ok) {
            const json = await response.json();
            const list = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
            if (list.length > 0) {
              rawList = list;
              fetchSucceeded = true;
              break;
            }
          }
        } catch (e: any) {
          console.log(`[DB] '${name}' 직접 조회 시도 안내:`, e?.message);
        }
      }
    }

    if (rawList.length > 0) {
      const targetCanonicalTeam = normalizeKboTeamName(trimmed);

      const parsedPlayers: DbTeamPlayer[] = rawList.map((r: any, idx: number) => {
        const pId = String(r.playerId || r.id || `p_${idx}`);
        
        // 나이 파싱
        const age = parsePlayerAge(r["나이"] || r.age);
        
        // WAR 파싱
        const warRaw = r["핵심 스탯(WAR)"] !== undefined ? r["핵심 스탯(WAR)"] : (r["WAR"] !== undefined ? r["WAR"] : (r.war !== undefined ? r.war : 0));
        const war = typeof warRaw === "number" ? warRaw : (parseFloat(String(warRaw)) || 0);

        // 연봉 파싱 (2026년 기준 현재 연봉, 순수 숫자 형태 그대로 만원 단위 보존)
        const salary = parsePlayerSalaryToManwon(r["현재 연봉"] !== undefined ? r["현재 연봉"] : (r["현재연봉"] !== undefined ? r["현재연봉"] : (r["연봉"] !== undefined ? r["연봉"] : r.salary)));

        // 입단 연도 파싱
        const draftInfo = parseDraftYear(r["입단 연도"] !== undefined ? r["입단 연도"] : (r["입단연도"] !== undefined ? r["입단연도"] : r.draftYear));

        // 포지션 파싱 (투타 정보 제외)
        const position = cleanPosition(r["포지션"] || r.position || "내야수");

        // Profile_DB K열(지명순위) 파싱
        const rawDraftRank = r["지명순위"] !== undefined ? r["지명순위"] : (r["지명 순위"] !== undefined ? r["지명 순위"] : (r["지명"] !== undefined ? r["지명"] : (r.draftRank !== undefined ? r.draftRank : (r.draftOrder !== undefined ? r.draftOrder : ""))));
        const pName = String(r["선수명"] || r["이름"] || r.name || "선수").trim();
        let draftRank = typeof rawDraftRank === "string" ? rawDraftRank.trim() : (rawDraftRank != null ? String(rawDraftRank).trim() : "");
        if (!draftRank && KNOWN_PROFILE_DB_EXCLUDED_PLAYERS.has(pName)) {
          draftRank = "외국인선수";
        }

        // 2026년 기준 실제 소속 구단 정확히 판정
        const player2026TeamShort = extractPlayer2026Team(r) || targetCanonicalTeam;
        const playerTeam = KBO_FULL_TEAMS[player2026TeamShort] || (player2026TeamShort ? player2026TeamShort : trimmed);

        // 등록일수 파싱 (KBO 공식 규약 기반 Roster_History_DB 계산 최우선 적용)
        const kboFaService = calculateKboFaServiceTimeFromDbSync(pName, playerTeam, pId);
        const serviceTime = kboFaService
          ? kboFaService.formatted
          : parseServiceTime(r["등록일수"] !== undefined ? r["등록일수"] : (r["총등록일수"] !== undefined ? r["총등록일수"] : r.serviceTime));

        // 연도별 성적 배열(stats) 구성 (r.stats, r.history, r.stat2025 등에서 추출)
        let playerStats: any[] = [];
        if (Array.isArray(r.stats) && r.stats.length > 0) {
          playerStats = r.stats.map((s: any) => ({
            ...s,
            year: Number(s.year || s.연도 || s.시즌) || 0,
            war: extractWarFromObject(s) ?? (typeof s.war === 'number' ? s.war : parseFloat(String(s.war)) || 0)
          }));
        } else if (Array.isArray(r.history) && r.history.length > 0) {
          playerStats = r.history.map((h: any) => ({
            ...h,
            year: Number(h.연도 || h.시즌 || h.year || h.Year) || 0,
            war: extractWarFromObject(h) ?? h.war ?? 0
          }));
        }

        // 2025년 순수 스탯 탐색 (r.stats/history 내 2025년, r.stat2025, 또는 루트 행 자체가 순수 2025년인 경우)
        let explicit2025Stat: any = playerStats.find((s: any) => String(s.year || s.연도 || s.시즌) === '2025');
        if (!explicit2025Stat && r.stat2025) {
          explicit2025Stat = {
            year: 2025,
            ...r.stat2025,
            war: extractWarFromObject(r.stat2025) ?? (typeof r.stat2025.war === 'number' ? r.stat2025.war : parseFloat(String(r.stat2025.war)) || 0)
          };
          playerStats.push(explicit2025Stat);
        } else if (!explicit2025Stat && String(r["연도"] || r.year || r.season || r.시즌) === '2025') {
          // 루트 행 자체가 순수 2025년도 데이터인 경우에만 루트 행 스탯을 2025년 성적으로 인정
          explicit2025Stat = {
            year: 2025,
            war: Number(war.toFixed(2)),
            salary: salary,
            pa: r["타석"] ?? r["PA"] ?? r["pa"],
            ip: r["이닝"] ?? r["IP"] ?? r["ip"],
            g: r["경기"] ?? r["G"] ?? r["g"]
          };
          playerStats.unshift(explicit2025Stat);
        } else if (!explicit2025Stat && (r["2025 WAR"] !== undefined || r["2025WAR"] !== undefined || r["2025년 WAR"] !== undefined)) {
          // 명시적인 2025년도 전용 WAR 컬럼이 존재하는 경우
          const raw2025War = r["2025 WAR"] ?? r["2025WAR"] ?? r["2025년 WAR"] ?? r["2025_WAR"] ?? r["25_WAR"];
          if (raw2025War !== undefined && raw2025War !== null && String(raw2025War).trim() !== '') {
            const parsed2025War = typeof raw2025War === 'number' ? raw2025War : parseFloat(String(raw2025War));
            if (!isNaN(parsed2025War)) {
              explicit2025Stat = {
                year: 2025,
                war: Number(parsed2025War.toFixed(2)),
                salary: salary
              };
              playerStats.unshift(explicit2025Stat);
            }
          }
        }

        // 2025년 순수 스탯이 있는 경우에만 2025 세부 지표(타석, 이닝, 경기) 보강
        const isRoot2025 = String(r["연도"] || r.year || r.season || r.시즌) === '2025';
        let war2025Val: number | undefined = undefined;
        let pa2025: any = undefined;
        let ip2025: any = undefined;
        let g2025: any = undefined;

        if (explicit2025Stat) {
          pa2025 = explicit2025Stat.pa ?? explicit2025Stat.PA ?? explicit2025Stat["타석"] ?? (isRoot2025 ? (r["타석"] ?? r["PA"] ?? r["pa"]) : undefined);
          ip2025 = explicit2025Stat.ip ?? explicit2025Stat.IP ?? explicit2025Stat["이닝"] ?? (isRoot2025 ? (r["이닝"] ?? r["IP"] ?? r["ip"]) : undefined);
          g2025 = explicit2025Stat.g ?? explicit2025Stat.G ?? explicit2025Stat["경기"] ?? explicit2025Stat["경기수"] ?? explicit2025Stat["출장"] ?? explicit2025Stat["출장경기"] ?? explicit2025Stat["등판"] ?? explicit2025Stat.games ?? explicit2025Stat.Games ?? (isRoot2025 ? (r["경기"] ?? r["G"] ?? r["g"] ?? r["경기수"] ?? r["출장"] ?? r["등판"] ?? r.games) : undefined);

          // 추가로 pitcherStats / hitterStats 객체가 있다면 fallback 탐색
          if (g2025 === undefined) {
            const pStats = r.pitcherStats;
            const hStats = r.hitterStats;
            if (pStats && typeof pStats === 'object') {
              g2025 = pStats.g ?? pStats.G ?? pStats["경기"] ?? pStats["경기수"] ?? pStats["등판"];
            }
            if (g2025 === undefined && hStats && typeof hStats === 'object') {
              g2025 = hStats.g ?? hStats.G ?? hStats["경기"] ?? hStats["경기수"] ?? hStats["출장"];
            }
          }

          if (pa2025 !== undefined) {
            explicit2025Stat.pa = pa2025;
            explicit2025Stat.PA = pa2025;
            explicit2025Stat["타석"] = pa2025;
          }
          if (ip2025 !== undefined) {
            explicit2025Stat.ip = ip2025;
            explicit2025Stat.IP = ip2025;
            explicit2025Stat["이닝"] = ip2025;
          }
          if (g2025 !== undefined) {
            const parsedGNum = typeof g2025 === 'number' ? g2025 : parseInt(String(g2025), 10);
            const validG = !isNaN(parsedGNum) ? parsedGNum : g2025;
            explicit2025Stat.g = validG;
            explicit2025Stat.G = validG;
            explicit2025Stat["경기"] = validG;
            explicit2025Stat.games = validG;
          }

          const rawWar = explicit2025Stat.war !== undefined ? explicit2025Stat.war : (explicit2025Stat.WAR ?? war);
          war2025Val = Number((typeof rawWar === 'number' ? rawWar : parseFloat(String(rawWar)) || 0).toFixed(2));
        }

        const parsedGValue = g2025 !== undefined && g2025 !== null && g2025 !== '' && g2025 !== '-'
          ? (typeof g2025 === 'number' ? g2025 : parseInt(String(g2025), 10))
          : undefined;
        const finalG = (parsedGValue !== undefined && !isNaN(parsedGValue)) ? parsedGValue : undefined;

        const playerObj: DbTeamPlayer = {
          id: pId,
          playerId: r.playerId || pId,
          name: r["선수명"] || r["이름"] || r.name || "선수",
          age: age,
          position: position,
          war: Number(war.toFixed(2)),
          war2025: war2025Val,
          targetStat: explicit2025Stat || undefined,
          salary: salary,
          draftYear: draftInfo.draftYear,
          draftYearDisplay: draftInfo.display,
          draftRank: draftRank,
          serviceTime: serviceTime,
          team: playerTeam,
          stats: playerStats,
          hitterStats: r.hitterStats || null,
          pitcherStats: r.pitcherStats || null,
          pa: pa2025 !== undefined ? (Number(pa2025) || pa2025) : undefined,
          ip: ip2025 !== undefined ? (Number(ip2025) || ip2025) : undefined,
          g: finalG,
          games: finalG
        };

        // 이적 선수 풀(crossTeamPlayerPool)에 선수의 2026년 소속 구단별로 등록
        if (player2026TeamShort) {
          if (!crossTeamPlayerPool.has(player2026TeamShort)) {
            crossTeamPlayerPool.set(player2026TeamShort, new Map());
          }
          crossTeamPlayerPool.get(player2026TeamShort)!.set(playerObj.name, playerObj);
        }

        return playerObj;
      });

      // 1. 현재 조회된 데이터셋에서 2026년 소속 구단이 정확히 일치하는 선수만 1차 필터링
      const teamMatchedPlayers = parsedPlayers.filter((p) => {
        const pTeam = normalizeKboTeamName(p.team);
        return pTeam === targetCanonicalTeam;
      });

      // 2. 다른 구단 조회 중 발견된 해당 구단의 2026년 이적 선수(예: 타 구단에서 이적해 온 선수) 보강
      const pool = crossTeamPlayerPool.get(targetCanonicalTeam);
      if (pool) {
        for (const [name, poolPlayer] of pool.entries()) {
          const exists = teamMatchedPlayers.some((p) => p.name === name || (p.id && poolPlayer.id && p.id === poolPlayer.id));
          if (!exists && poolPlayer.salary && poolPlayer.salary > 0) {
            teamMatchedPlayers.push(poolPlayer);
          }
        }
      }

      // 3. 연봉 정보가 없는(salary <= 0) 선수는 제외하고, 연봉 높은 순(내림차순)으로 정렬
      const validPlayers = teamMatchedPlayers
        .filter((p) => typeof p.salary === "number" && p.salary > 0)
        .sort((a, b) => (b.salary || 0) - (a.salary || 0));

      return {
        success: true,
        teamName: trimmed,
        players: validPlayers
      };
    } else {
      return {
        success: false,
        teamName: trimmed,
        players: [],
        error: `'${trimmed}' 구단의 선수 데이터가 DB에 등록되어 있지 않습니다.`
      };
    }
  } catch (err: any) {
    console.warn("DB Team Fetch Warning:", err?.message || err);
    return {
      success: false,
      teamName: trimmed,
      players: [],
      error: `DB 연결 실패: ${err?.message || "네트워크 상태를 확인해주세요."}`
    };
  }
}

export interface DbSavePlayerPayload {
  "선수명": string;
  "구단": string;
  "포지션": string;
  "나이": number;
  "타율"?: number | string;
  "OPS"?: number | string;
  "홈런"?: number | string;
  "ERA"?: number | string;
  "WHIP"?: number | string;
  "승/홀/세"?: string;
  "최근 WAR": number;
  "현재 연봉": number;
  "에이전트 계약기간 관리": string;
  "에이전트"?: string;
  "담당 에이전트"?: string;
  [key: string]: any;
}

/**
 * Player 객체를 App_data_DB 구글 시트 규격에 일치하는 Payload로 변환하는 유틸리티
 */
export function convertPlayerToAppDbPayload(player: Player, action: "update" | "save" = "update"): Record<string, any> {
  const cleanName = (player.name || "").trim();
  const rawPos = player.position || "내야수";
  const cleanedPos = cleanPosition(rawPos);
  const isPitcher =
    rawPos.includes("투수") ||
    rawPos.includes("선발") ||
    rawPos.includes("구원") ||
    rawPos.includes("마무리") ||
    rawPos.includes("계투") ||
    rawPos.includes("불펜") ||
    rawPos.includes("우완") ||
    rawPos.includes("좌완") ||
    rawPos.includes("언더") ||
    cleanedPos.includes("투수");

  // 1. 최신 유효 스탯 추출 (역순 탐색으로 가장 최근의 실적 우선 확보)
  let latestStat: PlayerStat | undefined;
  if (Array.isArray(player.stats) && player.stats.length > 0) {
    for (let i = player.stats.length - 1; i >= 0; i--) {
      const st = player.stats[i];
      if (isPitcher) {
        const hasPitcherStat =
          (st.era !== undefined && !isNaN(st.era)) ||
          (st.whip !== undefined && !isNaN(st.whip)) ||
          Boolean(st.wls) ||
          extractEraFromObject(st) !== undefined ||
          extractWhipFromObject(st) !== undefined ||
          extractWlsFromObject(st) !== undefined;
        if (hasPitcherStat) {
          latestStat = st;
          break;
        }
      } else {
        if ((st.avg !== undefined && st.avg > 0) || (st.ops !== undefined && st.ops > 0) || (st.hr !== undefined && st.hr > 0)) {
          latestStat = st;
          break;
        }
      }
    }
    if (!latestStat) {
      latestStat = player.stats[player.stats.length - 1];
    }
  }

  // 2. 타자 스탯 (투수면 공백)
  let finalAvg: any = "";
  let finalOps: any = "";
  let finalHr: any = "";
  if (!isPitcher && latestStat) {
    if (latestStat.avg !== undefined && latestStat.avg !== null && !isNaN(latestStat.avg)) {
      finalAvg = typeof latestStat.avg === "number" ? Number(latestStat.avg.toFixed(3)) : latestStat.avg;
    }
    if (latestStat.ops !== undefined && latestStat.ops !== null && !isNaN(latestStat.ops)) {
      finalOps = typeof latestStat.ops === "number" ? Number(latestStat.ops.toFixed(3)) : latestStat.ops;
    }
    if (latestStat.hr !== undefined && latestStat.hr !== null && !isNaN(latestStat.hr)) {
      finalHr = Number(latestStat.hr);
    }
  }

  // 3. 투수 스탯 (타자면 공백)
  let finalEra: any = "";
  let finalWhip: any = "";
  let finalWls: any = "";
  let finalIp: any = "";

  if (isPitcher) {
    // 1) latestStat에서 1차 추출
    const statEra = latestStat ? (latestStat.era ?? extractEraFromObject(latestStat)) : undefined;
    const statWhip = latestStat ? (latestStat.whip ?? extractWhipFromObject(latestStat)) : undefined;
    const statWls = latestStat ? (latestStat.wls ?? extractWlsFromObject(latestStat)) : undefined;
    const statIp = latestStat ? getValue(latestStat, ["이닝", "IP", "innings", "ip"]) : undefined;

    // 2) player 객체 본체 및 타 연도 stats에서 fallback 확보
    const rawEra = statEra ?? (player as any).era ?? (player as any).ERA ?? extractEraFromObject(player) ?? player.stats?.find((s) => extractEraFromObject(s) !== undefined)?.era;
    const rawWhip = statWhip ?? (player as any).whip ?? (player as any).WHIP ?? extractWhipFromObject(player) ?? player.stats?.find((s) => extractWhipFromObject(s) !== undefined)?.whip;
    const rawWls = statWls ?? (player as any).wls ?? (player as any)["승/홀/세"] ?? extractWlsFromObject(player) ?? player.stats?.find((s) => extractWlsFromObject(s))?.wls;
    const rawIp = statIp ?? (player as any).innings ?? (player as any).이닝 ?? (player as any).IP;

    if (rawEra !== undefined && rawEra !== null && rawEra !== "" && !isNaN(Number(rawEra))) {
      finalEra = typeof rawEra === "number" ? Number(rawEra.toFixed(2)) : parseFloat(String(rawEra));
    }
    if (rawWhip !== undefined && rawWhip !== null && rawWhip !== "" && !isNaN(Number(rawWhip))) {
      finalWhip = typeof rawWhip === "number" ? Number(rawWhip.toFixed(2)) : parseFloat(String(rawWhip));
    }
    if (rawWls) {
      finalWls = String(rawWls).trim();
    }
    if (rawIp !== undefined && rawIp !== null && rawIp !== "" && !isNaN(Number(rawIp))) {
      finalIp = Number(rawIp);
    }
  }

  // 4. WAR 추출 (소수점 2자리)
  let war: any = "";
  if (latestStat?.war !== undefined && latestStat?.war !== null && !isNaN(latestStat.war)) {
    war = typeof latestStat.war === "number" ? Number(latestStat.war.toFixed(2)) : parseFloat(String(latestStat.war)) || 0;
  } else {
    const rawWar = extractWarFromObject(player);
    if (rawWar !== 0) war = Number(rawWar.toFixed(2));
  }

  // 5. 연봉 만원 단위 복원 (예: 60,000,000 -> 6000)
  const salaryManwon = parsePlayerSalaryToManwon(player.salaryCurrent);

  // 6. 구단명 축약 (예: "롯데 자이언츠" -> "롯데")
  const shortTeam = (player.team || "").replace(/(트윈스|위즈|랜더스|다이노스|베어스|타이거즈|라이온즈|히어로즈|이글스|자이언츠)/g, "").trim() || player.team || "롯데";

  // 7. 계약기간
  const contractPeriodText = player.contractPeriod || "";

  return {
    "선수명": cleanName,
    "name": cleanName,
    "구단": shortTeam,
    "team": shortTeam,
    "포지션": player.position,
    "position": player.position,
    "나이": player.age || 24,
    "age": player.age || 24,

    // 타자 스탯 (투수면 공백 처리하여 기존 타자 데이터 덮어쓰기 정제)
    "타율": isPitcher ? "" : finalAvg,
    "AVG": isPitcher ? "" : finalAvg,
    "avg": isPitcher ? "" : finalAvg,
    "OPS": isPitcher ? "" : finalOps,
    "ops": isPitcher ? "" : finalOps,
    "홈런": isPitcher ? "" : finalHr,
    "HR": isPitcher ? "" : finalHr,
    "hr": isPitcher ? "" : finalHr,

    // 투수 스탯 (타자면 공백, 투수면 모든 호환 키로 완벽하게 전송)
    "ERA": isPitcher ? finalEra : "",
    "era": isPitcher ? finalEra : "",
    "평균자책점": isPitcher ? finalEra : "",
    "평균자책": isPitcher ? finalEra : "",
    "기준_ERA": isPitcher ? finalEra : "",
    "기준 ERA": isPitcher ? finalEra : "",

    "WHIP": isPitcher ? finalWhip : "",
    "whip": isPitcher ? finalWhip : "",
    "이닝당출루허용률": isPitcher ? finalWhip : "",
    "기준_WHIP": isPitcher ? finalWhip : "",
    "기준 WHIP": isPitcher ? finalWhip : "",

    "승/홀/세": isPitcher ? finalWls : "",
    "승/패/세": isPitcher ? finalWls : "",
    "승패세": isPitcher ? finalWls : "",
    "승홀세": isPitcher ? finalWls : "",
    "wls": isPitcher ? finalWls : "",
    "WLS": isPitcher ? finalWls : "",
    "기록": isPitcher ? finalWls : "",
    "성적": isPitcher ? finalWls : "",
    "승률": isPitcher ? finalWls : "",

    "이닝": isPitcher ? finalIp : "",
    "IP": isPitcher ? finalIp : "",
    "투구이닝": isPitcher ? finalIp : "",
    "기준_이닝": isPitcher ? finalIp : "",
    "기준 이닝": isPitcher ? finalIp : "",

    // 공통 메타데이터
    "최근 WAR": war !== "" ? war : "",
    "최근WAR": war !== "" ? war : "",
    "핵심 스탯(WAR)": war !== "" ? war : "",
    "핵심스탯(WAR)": war !== "" ? war : "",
    "WAR": war !== "" ? war : "",
    "war": war !== "" ? war : "",
    "기준_WAR": war !== "" ? war : "",
    "기준 WAR": war !== "" ? war : "",
    "현재 연봉": salaryManwon,
    "현재연봉": salaryManwon,
    "연봉": salaryManwon,
    "salary": salaryManwon,
    "에이전트 계약기간": contractPeriodText,
    "에이전트 계약기간 관리": contractPeriodText,
    "계약기간": contractPeriodText,
    "에이전트": player.agent || "미지정",
    "담당 에이전트": player.agent || "미지정",
    "agent": player.agent || "미지정",
    "입단 연도": player.draftYear > 0 ? player.draftYear : "",
    "입단연도": player.draftYear > 0 ? player.draftYear : "",
    "등록일수": player.serviceTime || "",
    "관리": "",
    "sheetName": "App_data_DB",
    "targetSheet": "App_data_DB",
    "type": "agency",
    "action": action
  };
}

/**
 * 선수 데이터 영구 저장 처리 (구글 스프레드시트 App_data_DB 백엔드 연동 및 덮어쓰기)
 * 1순위: 백엔드 프록시 (/api/db/save-player) 전송 (Node.js를 통한 브라우저 CORS 회피 및 302 리다이렉트 추적)
 * 2순위: 프록시 실패 시 브라우저 직접 fetch(no-cors) fallback
 */
export async function savePlayerToDatabase(payload: DbSavePlayerPayload | Record<string, any>): Promise<{ success: boolean; remoteSaved?: boolean; data?: any; error?: string }> {
  const GAS_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
  let remoteSaved = false;

  const targetSheet = payload.sheetName || payload.targetSheet || "App_data_DB";
  const targetType = payload.type || (targetSheet === "Sample_Player_DB" ? "sample_player" : "agency");
  const targetAction = payload.action || "update";
  const playerName = payload["선수명"] || payload.name || "";
  const requestUrl = `${GAS_URL}?sheetName=${encodeURIComponent(targetSheet)}&targetSheet=${encodeURIComponent(targetSheet)}&type=${encodeURIComponent(targetType)}&action=${encodeURIComponent(targetAction)}&name=${encodeURIComponent(playerName)}&선수명=${encodeURIComponent(playerName)}&t=${Date.now()}`;

  const cleanPayload: Record<string, any> = {
    ...payload,
    sheetName: targetSheet,
    targetSheet,
    type: targetType,
    action: targetAction,
    force: payload.force !== undefined ? payload.force : true,
  };

  try {
    console.log('[savePlayerToDatabase] 전송 시작:', cleanPayload["선수명"] || cleanPayload.name, '타겟 시트:', targetSheet, '액션:', targetAction);

    // 1순위: 백엔드 프록시 (/api/db/save-player) 전송 시도
    try {
      const isBrowser = typeof window !== "undefined";
      const proxyUrl = isBrowser ? "/api/db/save-player" : "http://localhost:3000/api/db/save-player";
      const proxyRes = await fetch(proxyUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(cleanPayload),
      });
      if (proxyRes.ok) {
        const json = await proxyRes.json();
        if (json.remoteSaved || json.success) {
          remoteSaved = true;
          console.log(`[savePlayerToDatabase] '${cleanPayload["선수명"] || cleanPayload.name}' 백엔드 프록시 전송 성공:`, json.details || "");
          return {
            success: true,
            remoteSaved: true,
            data: json,
          };
        }
      }
    } catch (proxyErr) {
      console.warn("[savePlayerToDatabase] Backend proxy save warning, fallback to direct fetch:", proxyErr);
    }

    // 2순위: 백엔드 프록시 미응답/실패 시 브라우저에서 직접 전송 fallback
    if (!remoteSaved) {
      try {
        await fetch(requestUrl, {
          method: "POST",
          headers: {
            "Content-Type": "text/plain;charset=utf-8",
          },
          body: JSON.stringify(cleanPayload),
          mode: "no-cors",
        });
        remoteSaved = true;
        console.log(`[savePlayerToDatabase] '${cleanPayload["선수명"] || cleanPayload.name}' 브라우저 직접 fetch 전송 완료`);
      } catch (directErr) {
        console.warn("[savePlayerToDatabase] Direct fetch error:", directErr);
      }
    }

    return {
      success: true,
      remoteSaved,
    };
  } catch (error: any) {
    console.error('[savePlayerToDatabase] DB 저장 실패:', error);
    return {
      success: true,
      remoteSaved: false,
      error: error?.message,
    };
  }
}

/**
 * App_data_DB에 등록된 소속 선수 목록을 프록시 및 GAS 직접 fetch를 통해 안정적으로 조회
 */
export async function fetchAppDataFromDatabase(): Promise<Player[]> {
  const timestamp = new Date().getTime();
  const isBrowser = typeof window !== "undefined";
  const proxyUrl = isBrowser ? `/api/db/proxy-gas?sheetName=App_data_DB&type=agency&t=${timestamp}` : `http://localhost:3000/api/db/proxy-gas?sheetName=App_data_DB&type=agency&t=${timestamp}`;
  const urls = [
    proxyUrl,
    `${GAS_DB_URL}?sheetName=App_data_DB&type=agency&t=${timestamp}`
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        const list: any[] = Array.isArray(json) ? json : (json?.data || json?.players || json?.records || []);
        if (list.length > 0) {
          const mapped: Player[] = [];
          list.forEach((item, idx) => {
            const p = mapRawToPlayer(item, idx);
            if (p) mapped.push(p);
          });
          if (mapped.length > 0) return mapped;
        }
      }
    } catch (err) {
      console.warn(`[fetchAppDataFromDatabase] ${url} fetch error:`, err);
    }
  }
  return [];
}

// 💡 Profile_DB (선수명 -> playerId 및 2026 연봉) 및 Roster_History_DB (26년 이전 과거 연봉) 메모리 캐시
let profileDbRowsCache: any[] = Array.isArray((kboRosterDbSnapshot as any)?.profileDb)
  ? (kboRosterDbSnapshot as any).profileDb
  : [];
let rosterHistorySheetCache: any[] = Array.isArray((kboRosterDbSnapshot as any)?.rosterHistoryDb)
  ? (kboRosterDbSnapshot as any).rosterHistoryDb
  : [];
let profileNamePidMapCache: Record<string, string> = {};
let profileCacheLoaded = profileDbRowsCache.length > 0;
let rosterHistoryCacheTime = rosterHistorySheetCache.length > 0 ? Date.now() : 0;

/**
 * Profile_DB 시트에서 선수 이름(선수명)과 소속팀(team) 또는 playerId를 기반으로
 * 정확한 선수 프로필 행(playerId 및 2026년 연봉 포함)을 찾는 헬퍼 함수
 */
export function findPlayerProfileInDbSync(
  name: string,
  team?: string,
  playerId?: string | number
): { playerId: string; 선수명: string; 연봉: number; 입단년도?: string; 총_등록일수?: number } | null {
  const cleanName = (name || "").trim();
  let targetPid = playerId !== undefined && playerId !== null
    ? String(playerId).trim().replace(/\.0$/, "")
    : "";
  if (
    targetPid.startsWith("db_player_") ||
    targetPid.startsWith("gas_player_") ||
    targetPid.startsWith("sample-") ||
    !/^\d+$/.test(targetPid)
  ) {
    targetPid = "";
  }

  // 1) 유효한 숫자형 playerId가 주어진 경우 Profile_DB A열(playerId)에서 직접 확인
  if (targetPid && profileDbRowsCache.length > 0) {
    const byPid = profileDbRowsCache.find((row) => {
      const rPid = String(getValue(row, ["playerId", "player_id", "playerid", "선수ID", "ID", "id"]) || "")
        .trim()
        .replace(/\.0$/, "");
      return rPid === targetPid || parseInt(rPid, 10) === parseInt(targetPid, 10);
    });
    if (byPid) {
      const rPid = String(getValue(byPid, ["playerId", "player_id", "playerid", "선수ID", "ID", "id"]) || "").trim().replace(/\.0$/, "");
      const rName = String(getValue(byPid, ["선수명", "이름", "name", "Name"]) || cleanName).trim();
      const rSal = Number(getValue(byPid, ["연봉", "현재 연봉", "현재연봉", "salary", "Salary"]) || 0);
      return {
        playerId: rPid,
        선수명: rName,
        연봉: rSal,
        입단년도: String(getValue(byPid, ["입단년도", "입단 연도"]) || ""),
        총_등록일수: Number(getValue(byPid, ["총_등록일수", "등록일수"]) || 0)
      };
    }
  }

  if (!cleanName) return null;

  // 2) 선수명(B열)으로 Profile_DB 후보군 검색
  const candidates = profileDbRowsCache.filter((row) => {
    const rName = String(getValue(row, ["선수명", "이름", "name", "Name"]) || "").trim();
    return rName === cleanName;
  });

  if (candidates.length === 0) return null;

  let chosen = candidates[0];
  if (candidates.length > 1 && team) {
    const normTeam = normalizeKboTeamName(team);
    if (normTeam) {
      for (const cand of candidates) {
        const cPid = String(getValue(cand, ["playerId", "id"]) || "").trim().replace(/\.0$/, "");
        // Roster_History_DB의 최근 소속팀과 비교하여 동명이인 구분
        const cHist = rosterHistorySheetCache
          .filter((r) => String(getValue(r, ["playerId", "id"]) || "").trim().replace(/\.0$/, "") === cPid)
          .sort((a, b) => Number(getValue(b, ["연도", "year"]) || 0) - Number(getValue(a, ["연도", "year"]) || 0));
        if (cHist.length > 0) {
          const histTeam = normalizeKboTeamName(String(getValue(cHist[0], ["팀", "구단", "team"]) || ""));
          if (histTeam && histTeam === normTeam) {
            chosen = cand;
            break;
          }
        }
        const draftTeam = normalizeKboTeamName(String(getValue(cand, ["입단년도", "입단 연도"]) || ""));
        if (draftTeam && draftTeam === normTeam) {
          chosen = cand;
          break;
        }
      }
    }
  }

  const chosenPid = String(getValue(chosen, ["playerId", "player_id", "playerid", "선수ID", "ID", "id"]) || "").trim().replace(/\.0$/, "");
  const chosenName = String(getValue(chosen, ["선수명", "이름", "name", "Name"]) || cleanName).trim();
  const chosenSal = Number(getValue(chosen, ["연봉", "현재 연봉", "현재연봉", "salary", "Salary"]) || 0);

  if (chosenName && chosenPid && candidates.length === 1) {
    profileNamePidMapCache[chosenName] = chosenPid;
  }

  return {
    playerId: chosenPid,
    선수명: chosenName,
    연봉: chosenSal,
    입단년도: String(getValue(chosen, ["입단년도", "입단 연도"]) || ""),
    총_등록일수: Number(getValue(chosen, ["총_등록일수", "등록일수"]) || 0)
  };
}

/**
 * 동기식으로 Profile_DB에서 선수명과 playerId 및 2026년 연봉을 확인하고,
 * Roster_History_DB에서 해당 playerId의 26년 이전 과거 연봉 이력을 즉시 추출하는 함수
 */
export function getPlayerSalaryHistoryFromDbSync(
  name: string,
  team?: string,
  playerId?: string | number
): { playerId: string; salaries: Record<number, number> } {
  const cleanName = (name || "").trim();
  const profile = findPlayerProfileInDbSync(cleanName, team, playerId);

  let targetPid = profile?.playerId || "";
  if (!targetPid && playerId !== undefined && playerId !== null) {
    const rawPid = String(playerId).trim().replace(/\.0$/, "");
    if (/^\d+$/.test(rawPid)) targetPid = rawPid;
  }

  const salaries: Record<number, number> = {};

  // 1) Roster_History_DB 시트에서 playerId를 확인 후 2026년 이전 연봉(C열: 연도, F열: 연봉) 추출
  if (targetPid && rosterHistorySheetCache.length > 0) {
    for (const row of rosterHistorySheetCache) {
      if (!row || typeof row !== "object") continue;
      const rPidRaw = getValue(row, ["playerId", "player_id", "playerid", "선수ID", "ID", "id"]);
      const rPid = rPidRaw !== undefined && rPidRaw !== null ? String(rPidRaw).trim().replace(/\.0$/, "") : "";
      if (!rPid || (rPid !== targetPid && parseInt(rPid, 10) !== parseInt(targetPid, 10))) continue;

      const yRaw = getValue(row, ["연도", "시즌", "year", "Year", "season"]);
      const y = typeof yRaw === "number" ? yRaw : parseInt(String(yRaw || "").replace(/[^0-9]/g, ""), 10);
      const salRaw = getValue(row, ["연봉", "확정연봉", "확정 연봉", "기준연봉", "기준 연봉", "연봉(만원)", "salary", "Salary"]);
      const sal = parsePlayerSalary(salRaw);

      // 2026년 이전 과거 연봉은 Roster_History_DB 시트 데이터 반영
      if (y >= 2000 && y < 2026 && sal > 0) {
        salaries[y] = sal;
      } else if (y === 2026 && sal > 0 && !salaries[2026]) {
        salaries[2026] = sal;
      }
    }
  }

  // 2) 2026년 연봉은 Profile_DB 시트(J열: 연봉)의 값을 최우선 반영
  if (profile && profile.연봉 > 0) {
    const sal2026 = parsePlayerSalary(profile.연봉);
    if (sal2026 > 0) {
      salaries[2026] = sal2026;
    }
  }

  return { playerId: targetPid, salaries };
}

export interface KboFaServiceTimeResult {
  playerId: string;
  fullSeasons: number;
  partialDaysSum: number;
  extraSeasons: number;
  seasons: number;
  remainDays: number;
  totalRawDays: number;
  nationalTeamBonusDays: number;
  display: string;
  formatted: string;
}

/**
 * Roster_History_DB E열('대표팀') 국가대표 포상일수 파서
 * - 문자열에서 여는 괄호 '(' 바로 앞에 위치한 숫자를 모두 찾아 합산 (/(\d+)\s*\(/g)
 *   예: "WBC 10(1라운드)" -> 10
 *       "APBC 10(준우승)" -> 10
 *       "프리미어12 10(5위)" -> 10 (대회명의 12, 괄호 안의 5는 무시)
 *       "아시안게임 병역(금메달)" -> 0
 *       "WBC 10(1라운드), 아시안게임 25(금메달)" -> 35
 * - 예외 처리: 괄호 패턴 매칭이 없고 순수 숫자("10") 또는 "10일" 형태일 때만 보조 추출, 그 외 0
 */
export function parseNationalTeamBonusDays(rawVal: any): number {
  if (rawVal === undefined || rawVal === null || rawVal === "") return 0;

  if (typeof rawVal === "number") {
    return !isNaN(rawVal) && rawVal > 0 ? Math.floor(rawVal) : 0;
  }

  const str = String(rawVal).trim();
  if (!str) return 0;

  const regex = /(\d+)\s*\(/g;
  let match: RegExpExecArray | null;
  let sum = 0;
  let hasParenMatch = false;

  while ((match = regex.exec(str)) !== null) {
    const num = parseInt(match[1], 10);
    if (!isNaN(num) && num > 0) {
      sum += num;
      hasParenMatch = true;
    }
  }

  if (hasParenMatch) {
    return sum;
  }

  // 예외 처리: 괄호 패턴이 없고 순수 숫자("10") 또는 "10일" 형태인 경우에만 보조 추출
  const pureMatch = str.match(/^(\d+)\s*일?$/);
  if (pureMatch) {
    const num = parseInt(pureMatch[1], 10);
    return !isNaN(num) && num > 0 ? num : 0;
  }

  return 0;
}

/**
 * 구글 시트(Roster_History_DB) 전체 행(E열 대표팀 포함)을 실시간 조회하여
 * 브라우저 메모리 캐시(rosterHistorySheetCache)를 갱신하는 함수
 * - 1순위: /api/db/proxy-gas?sheetName=Roster_History_DB&t=...
 * - 2순위 (실패 또는 대표팀 컬럼 누락 시 fallback): ${GAS_DB_URL}?sheetName=Roster_History_DB&t=...
 */
export async function syncRosterHistoryCacheFromServer(): Promise<boolean> {
  const timestamp = Date.now();
  const isBrowser = typeof window !== "undefined";
  const proxyUrl = isBrowser
    ? `/api/db/proxy-gas?sheetName=Roster_History_DB&t=${timestamp}`
    : `http://localhost:3000/api/db/proxy-gas?sheetName=Roster_History_DB&t=${timestamp}`;
  const directUrl = `${GAS_DB_URL}?sheetName=Roster_History_DB&t=${timestamp}`;

  const urls = [proxyUrl, directUrl];
  let bestList: any[] = [];

  const hasNationalTeamColumn = (rows: any[]): boolean =>
    rows.some(
      (r) =>
        r &&
        typeof r === "object" &&
        ("대표팀" in r ||
          "국가대표" in r ||
          "대표팀 포상일수" in r ||
          "대표팀_포상일수" in r)
    );

  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (!res.ok) continue;

      const rawText = (await res.text()).trim();
      if (!rawText.startsWith("{") && !rawText.startsWith("[")) continue;

      const data = JSON.parse(rawText);
      let rows: any[] = [];
      if (Array.isArray(data)) {
        rows = data;
      } else if (Array.isArray(data?.data)) {
        rows = data.data;
      }

      if (rows.length > 0) {
        bestList = rows;
        // E열(대표팀) 데이터가 포함된 실시간 응답이면 즉시 확정, 아니면 다음 URL(GAS 직접 조회)도 시도
        if (hasNationalTeamColumn(rows)) {
          break;
        }
      }
    } catch (_) {
      // 다음 fallback URL 시도
    }
  }

  if (bestList.length > 0) {
    rosterHistorySheetCache = bestList;
    rosterHistoryCacheTime = Date.now();
    if (isBrowser) {
      window.dispatchEvent(new Event("kbo_roster_history_updated"));
    }
    return true;
  }

  return false;
}

/**
 * KBO 공식 FA 등록일수 규약에 따라 Roster_History_DB 시트 데이터
 * (연도별 D열 선수 등록일수 + E열 대표팀 포상일수)로 선수의 FA 인정 연차 및 잔여 일수를 정밀 계산하는 함수
 * - 연도별 (D열 + E열) 합계 >= 145일: 1시즌 인정 (145일 초과분 소멸)
 * - 0 < 연도별 (D열 + E열) 합계 < 145일: 잔여 일수 별도 합산 후 145일로 나누어 추가 시즌/잔여일 산출
 * - Roster_History_DB에 해당 선수 기록이 아예 없을 때만 null 반환 (호출부에서 기존 parseServiceTime으로 fallback)
 */
export function calculateKboFaServiceTimeFromDbSync(
  name: string,
  team?: string,
  playerId?: string | number
): KboFaServiceTimeResult | null {
  const DAYS_PER_SEASON = 145;
  const cleanName = (name || "").trim();
  const profile = findPlayerProfileInDbSync(cleanName, team, playerId);

  let targetPid = profile?.playerId || "";
  if (!targetPid && playerId !== undefined && playerId !== null) {
    const rawPid = String(playerId).trim().replace(/\.0$/, "");
    if (/^\d+$/.test(rawPid)) {
      targetPid = rawPid;
    }
  }

  if (!targetPid || rosterHistorySheetCache.length === 0) {
    return null;
  }

  // 연도별 (D열 선수 등록일수 + E열 대표팀 포상일수) 합산 (시즌 중 이적 등으로 동일 연도 복수 행 존재 대비)
  const seasonDaysMap = new Map<number, number>();
  let matchedRowCount = 0;
  let totalNationalTeamBonusDays = 0;

  for (const row of rosterHistorySheetCache) {
    if (!row || typeof row !== "object") continue;
    const rPidRaw = getValue(row, ["playerId", "player_id", "playerid", "선수ID", "ID", "id"]);
    const rPid = rPidRaw !== undefined && rPidRaw !== null ? String(rPidRaw).trim().replace(/\.0$/, "") : "";
    if (!rPid || (rPid !== targetPid && parseInt(rPid, 10) !== parseInt(targetPid, 10))) continue;

    const yRaw = getValue(row, ["연도", "시즌", "year", "Year", "season"]);
    const year = typeof yRaw === "number" ? yRaw : parseInt(String(yRaw || "").replace(/[^0-9]/g, ""), 10);
    if (!year || isNaN(year) || year < 1982) continue;

    matchedRowCount++;
    const daysRaw = getValue(row, ["선수 등록일수", "선수_등록일수", "등록일수", "days", "serviceDays"]);
    const parsedDays = typeof daysRaw === "number"
      ? daysRaw
      : parseFloat(String(daysRaw ?? "").replace(/[^0-9.-]/g, ""));
    const validDays = !isNaN(parsedDays) && parsedDays > 0 ? Math.floor(parsedDays) : 0;

    const ntRaw = getValue(row, ["대표팀", "국가대표", "대표팀 포상일수", "대표팀_포상일수", "포상일수", "nationalTeam"]);
    const bonusDays = parseNationalTeamBonusDays(ntRaw);
    totalNationalTeamBonusDays += bonusDays;

    seasonDaysMap.set(year, (seasonDaysMap.get(year) || 0) + validDays + bonusDays);
  }

  if (matchedRowCount === 0 || seasonDaysMap.size === 0) {
    return null;
  }

  let fullSeasons = 0;
  let partialDaysSum = 0;
  let totalRawDays = 0;

  for (const seasonDays of seasonDaysMap.values()) {
    totalRawDays += seasonDays;
    if (seasonDays >= DAYS_PER_SEASON) {
      fullSeasons += 1;
    } else if (seasonDays > 0) {
      partialDaysSum += seasonDays;
    }
  }

  const extraSeasons = Math.floor(partialDaysSum / DAYS_PER_SEASON);
  const remainDays = partialDaysSum % DAYS_PER_SEASON;
  const totalSeasons = fullSeasons + extraSeasons;

  let display = "";
  if (totalSeasons > 0 && remainDays > 0) {
    display = `${totalSeasons}년 ${remainDays}일`;
  } else if (totalSeasons > 0 && remainDays === 0) {
    display = `${totalSeasons}년`;
  } else {
    display = `${remainDays}일`;
  }

  const formatted =
    totalSeasons > 0
      ? `${display} (${totalRawDays.toLocaleString()}일)`
      : `${remainDays}일`;

  return {
    playerId: targetPid,
    fullSeasons,
    partialDaysSum,
    extraSeasons,
    seasons: totalSeasons,
    remainDays,
    totalRawDays,
    nationalTeamBonusDays: totalNationalTeamBonusDays,
    display,
    formatted
  };
}

/**
 * Profile_DB 및 구단 로스터 캐시에서 선수명(name)으로 고유 숫자형 playerId(A열)를 찾아내는 헬퍼 함수
 */
async function resolvePlayerIdFromProfileDb(cleanName: string, team?: string): Promise<string> {
  if (!cleanName) return "";

  // 1) Profile_DB 동기식 캐시에서 즉시 확인 (동명이인 구단 구분 포함)
  const syncProfile = findPlayerProfileInDbSync(cleanName, team);
  if (syncProfile && syncProfile.playerId) {
    return syncProfile.playerId;
  }

  // 2) crossTeamPlayerPool (이미 조회된 구단 로스터 데이터)에서 확인
  for (const [, teamMap] of crossTeamPlayerPool.entries()) {
    const found = teamMap.get(cleanName);
    if (found) {
      const cand = String(found.playerId || found.id || "").trim().replace(/\.0$/, "");
      if (/^\d+$/.test(cand)) {
        profileNamePidMapCache[cleanName] = cand;
        return cand;
      }
    }
  }

  const isBrowser = typeof window !== "undefined";
  const timestamp = Date.now();
  const proxyBase = isBrowser ? "/api/db/proxy-gas" : "http://localhost:3000/api/db/proxy-gas";

  // 3) 백엔드 Profile_DB 프록시에서 선수명 조회
  try {
    const res = await fetch(`${proxyBase}?sheetName=Profile_DB&name=${encodeURIComponent(cleanName)}&t=${timestamp}`);
    if (res.ok) {
      const data = await res.json();
      const rows = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
      for (const r of rows) {
        const rName = String(getValue(r, ["선수명", "이름", "name", "Name"]) || "").trim();
        const rawPid = getValue(r, ["playerId", "player_id", "playerid", "선수ID", "id", "ID"]);
        const cleanPid = rawPid !== undefined && rawPid !== null ? String(rawPid).trim().replace(/\.0$/, "") : "";
        if (rName === cleanName && /^\d+$/.test(cleanPid)) {
          return cleanPid;
        }
      }
    }
  } catch (_) {}

  // 4) 마지막 대안: fetchPlayerFromDatabase에서 추출
  try {
    const dbRes = await fetchPlayerFromDatabase(cleanName, team);
    if (dbRes.success && dbRes.records.length > 0) {
      for (const r of dbRes.records) {
        const cand = getValue(r, ["playerId", "player_id", "playerid", "선수ID", "ID", "id"]);
        if (cand !== undefined && cand !== null) {
          const sCand = String(cand).trim().replace(/\.0$/, "");
          if (/^\d+$/.test(sCand)) {
            profileNamePidMapCache[cleanName] = sCand;
            return sCand;
          }
        }
      }
    }
  } catch (_) {}

  return "";
}

/**
 * Profile_DB 시트에서 선수 이름과 playerId 및 2026년 연봉을 확인한 뒤,
 * Roster_History_DB 시트에서 해당 playerId의 26년 이전 과거 연봉(C열: 연도, F열: 연봉)을 불러오는 함수
 * - 반환: { [연도]: 연봉(원 단위) }
 */
export async function fetchPlayerSalaryHistory(
  name: string,
  team?: string,
  playerId?: string | number
): Promise<Record<number, number>> {
  try {
    const isBrowser = typeof window !== "undefined";
    const timestamp = Date.now();
    const cleanName = (name || "").trim();
    if (!cleanName && !playerId) return {};

    // 1. 로컬에 동기화된 Profile_DB + Roster_History_DB 스냅샷에서 즉시 조회
    const syncResult = getPlayerSalaryHistoryFromDbSync(cleanName, team, playerId);
    let targetPid = syncResult.playerId;
    const parsedHistory: Record<number, number> = { ...syncResult.salaries };

    // 2. playerId가 아직 없으면 비동기 Profile_DB 리졸버로 확인
    if (!targetPid && cleanName) {
      targetPid = await resolvePlayerIdFromProfileDb(cleanName, team);
      if (targetPid) {
        const retrySync = getPlayerSalaryHistoryFromDbSync(cleanName, team, targetPid);
        Object.assign(parsedHistory, retrySync.salaries);
      }
    }

    // 3. 백엔드 /api/db/roster-history 엔드포인트로 최신 시트 데이터 확인 및 병합
    try {
      const params = new URLSearchParams();
      if (cleanName) params.set("name", cleanName);
      if (team) params.set("team", team);
      if (targetPid) params.set("playerId", targetPid);
      params.set("t", String(timestamp));

      const apiUrl = isBrowser
        ? `/api/db/roster-history?${params.toString()}`
        : `http://localhost:3000/api/db/roster-history?${params.toString()}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(apiUrl, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data?.playerId && !targetPid) {
          targetPid = String(data.playerId).trim();
        }
        const historyObj = data?.salaries || data?.salaryHistory;
        if (historyObj && typeof historyObj === "object" && !Array.isArray(historyObj)) {
          for (const [yStr, salVal] of Object.entries(historyObj)) {
            const y = parseInt(yStr, 10);
            const sal = parsePlayerSalary(salVal);
            if (y >= 2000 && y <= 2030 && sal > 0) {
              parsedHistory[y] = sal;
            }
          }
        }
      }
    } catch (_) {}

    console.log(
      `🔍 [Profile_DB + Roster_History_DB 연동 완료] 선수명: '${cleanName}', 고유 playerId: '${targetPid || "없음"}', 연도별 연봉:`,
      parsedHistory
    );

    return parsedHistory;
  } catch (error) {
    console.error(`[dbService] fetchPlayerSalaryHistory 에러:`, error);
    return {};
  }
}

/**
 * 소속 선수 (App_data_DB) 데이터베이스 영구 삭제 처리 함수
 * 1순위: 백엔드 프록시 (/api/db/delete-player) 전송 (Node.js 환경)
 * 2순위: 프록시 실패 시 브라우저 직접 fetch(no-cors) fallback
 */
export async function deletePlayerFromDatabase(player: { id: string; name: string; team?: string }): Promise<{ success: boolean; remoteDeleted?: boolean; error?: string }> {
  const GAS_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
  let remoteDeleted = false;

  const cleanName = (player.name || "").trim();
  // 구글 Apps Script의 doPost는 action === "delete_sample"일 때만 시트에서 해당 선수 행을 deleteRow() 합니다.
  // 그 외의 action(예: "delete")은 기본 분기로 빠져 빈 컬럼을 가진 행을 appendRow() 해버리므로 반드시 delete_sample을 지정해야 합니다.
  const deletePayload: Record<string, any> = {
    action: "delete_sample",
    mode: "delete",
    method: "delete",
    type: "agency",
    sheetName: "App_data_DB",
    targetSheet: "App_data_DB",
    sheet: "App_data_DB",
    id: player.id,
    ID: player.id,
    name: cleanName,
    "선수명": cleanName,
    team: player.team || "",
    "구단": player.team || "",
  };

  try {
    console.log('[deletePlayerFromDatabase] 삭제 요청 전송 시작:', cleanName);

    // 1순위: 백엔드 프록시 (/api/db/delete-player) 전송 시도
    try {
      const proxyRes = await fetch("/api/db/delete-player", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(deletePayload),
      });
      if (proxyRes.ok) {
        const json = await proxyRes.json();
        if (json.remoteDeleted || json.success) {
          remoteDeleted = true;
          console.log(`[deletePlayerFromDatabase] '${cleanName}' 백엔드 프록시 삭제 성공 (삭제된 행 수: ${json.totalDeleted || 1})`);
          return {
            success: true,
            remoteDeleted: true,
          };
        }
      }
    } catch (proxyErr) {
      console.warn("[deletePlayerFromDatabase] Backend proxy delete warning, fallback to direct fetch:", proxyErr);
    }

    // 2순위: 브라우저에서 직접 fetch fallback
    if (!remoteDeleted) {
      try {
        const requestUrl = `${GAS_URL}?sheetName=App_data_DB&targetSheet=App_data_DB&type=agency&action=delete_sample&mode=delete&name=${encodeURIComponent(cleanName)}&선수명=${encodeURIComponent(cleanName)}&id=${encodeURIComponent(player.id)}&t=${Date.now()}`;
        await fetch(requestUrl, {
          method: "POST",
          headers: {
            "Content-Type": "text/plain;charset=utf-8",
          },
          body: JSON.stringify(deletePayload),
          mode: "no-cors",
        });
        remoteDeleted = true;
        console.log(`[deletePlayerFromDatabase] '${cleanName}' 브라우저 직접 fetch 삭제 요청 전송 완료`);
      } catch (directErr) {
        console.warn("[deletePlayerFromDatabase] Direct fetch delete error:", directErr);
      }
    }

    return {
      success: true,
      remoteDeleted,
    };
  } catch (error: any) {
    console.error('[deletePlayerFromDatabase] DB 삭제 실패:', error);
    return {
      success: true,
      remoteDeleted: false,
      error: error?.message,
    };
  }
}

// 샘플 선수 중복 저장 방지를 위한 클라이언트 인메모리 타임스탬프 맵
const recentSampleSaves = new Map<string, number>();

/**
 * 가상 / 샘플 선수 전용 데이터베이스 영구 저장 함수
 * 오직 'Sample_Player_DB' 시트로만 격리 저장
 * 단일 요청 보장: 1순위 백엔드 프록시 성공 시 2순위 직접 전송을 절대 중복 실행하지 않음
 */
export async function saveSamplePlayerToDatabase(payload: any): Promise<{ success: boolean; remoteSaved?: boolean; data?: any; error?: string }> {
  const GAS_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
  let remoteSaved = false;

  const playerId = payload.id || payload.ID || payload.name;
  const now = Date.now();

  // 클라이언트 측 중복 저장 방지 (3초 이내 동일 선수 저장 요청 무시)
  if (playerId && recentSampleSaves.has(playerId)) {
    const lastSaved = recentSampleSaves.get(playerId)!;
    if (now - lastSaved < 3000) {
      console.log(`[클라이언트 중복 방지] 선수(${playerId}) 중복 저장 요청 무시 (최근 3초 내 저장 완료)`);
      return { success: true, remoteSaved: true };
    }
  }
  if (playerId) {
    recentSampleSaves.set(playerId, now);
    if (recentSampleSaves.size > 50) {
      for (const [k, t] of recentSampleSaves.entries()) {
        if (now - t > 60000) recentSampleSaves.delete(k);
      }
    }
  }

  const samplePayload = {
    ...payload,
    sheetName: "Sample_Player_DB",
    targetSheet: "Sample_Player_DB",
    sheet: "Sample_Player_DB",
    type: "sample_player",
    action: payload.action || "save_sample",
    isSample: true,
  };

  // Google Apps Script의 e.parameter 및 e.postData 양쪽 모두에서 Sample_Player_DB를 감지할 수 있도록 쿼리 스트링 구성
  const requestUrl = `${GAS_URL}?sheetName=Sample_Player_DB&targetSheet=Sample_Player_DB&type=sample_player&action=${encodeURIComponent(samplePayload.action)}&t=${Date.now()}`;

  try {
    console.log('Sample_Player_DB 전용 단일 전송 시작:', samplePayload);

    // 1순위: 백엔드 프록시 (/api/db/save-player) 전송 (Node.js 서버에서 302 리다이렉트 및 브라우저 iframe 제약 없이 안정 처리)
    try {
      const proxyRes = await fetch("/api/db/save-player", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(samplePayload),
      });
      if (proxyRes.ok) {
        const json = await proxyRes.json();
        if (json.remoteSaved || json.success) {
          remoteSaved = true;
          // [핵심 해결] 프록시 전송이 성공했으므로 2순위 직접 전송을 절대 실행하지 않고 즉시 리턴 (2개씩 중복 입력되는 현상 차단)
          console.log('Sample_Player_DB 백엔드 프록시 전송 성공 (단일 전송 완료)');
          return {
            success: true,
            remoteSaved: true,
            data: json,
          };
        }
      }
    } catch (proxyErr) {
      console.warn("Backend proxy save warning, fallback to direct fetch:", proxyErr);
    }

    // 2순위: 1순위 프록시가 실패했을 때만 브라우저 직접 구글 Apps Script Web App 전송 (예비 안전망)
    if (!remoteSaved) {
      try {
        await fetch(requestUrl, {
          method: "POST",
          headers: {
            "Content-Type": "text/plain;charset=utf-8",
          },
          body: JSON.stringify(samplePayload),
          mode: "no-cors",
        });
        remoteSaved = true;
        console.log('Sample_Player_DB 직접 전송 예비 실행 완료');
      } catch (directErr) {
        console.warn("Direct fetch warning:", directErr);
      }
    }

    return {
      success: true,
      remoteSaved,
    };
  } catch (error: any) {
    console.error('Sample_Player_DB 저장 실패:', error);
    return {
      success: true,
      remoteSaved: false,
      error: error?.message,
    };
  }
}

/**
 * 가상 / 샘플 선수 데이터베이스(Sample_Player_DB) 원격 삭제 함수
 * 단일 전송 원칙 적용: 구글 Apps Script Web App으로 삭제 action 직접 전송
 */
export async function deleteSamplePlayerFromDatabase(player: { id: string; name?: string; team?: string }): Promise<{ success: boolean; remoteDeleted?: boolean; error?: string }> {
  const GAS_URL = "https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec";
  let remoteDeleted = false;

  const deletePayload = {
    action: "delete_sample",
    mode: "delete",
    method: "delete",
    sheetName: "Sample_Player_DB",
    targetSheet: "Sample_Player_DB",
    sheet: "Sample_Player_DB",
    type: "sample_player",
    id: player.id,
    ID: player.id,
    name: player.name || "",
    선수명: player.name || "",
    team: player.team || "",
    소속구단: player.team || "",
    isSample: true,
  };

  const requestUrl = `${GAS_URL}?sheetName=Sample_Player_DB&targetSheet=Sample_Player_DB&type=sample_player&action=delete_sample&mode=delete&id=${encodeURIComponent(player.id)}&name=${encodeURIComponent(player.name || "")}&t=${Date.now()}`;

  try {
    console.log('Sample_Player_DB 삭제 요청 전송:', deletePayload);

    await fetch(requestUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(deletePayload),
      mode: "no-cors",
    });
    remoteDeleted = true;

    return {
      success: true,
      remoteDeleted,
    };
  } catch (error: any) {
    console.error('Sample_Player_DB 삭제 실패:', error);
    return {
      success: false,
      remoteDeleted: false,
      error: error?.message,
    };
  }
}

/**
 * App_data_DB 스프레드시트 또는 API로부터 수신한 Raw 레코드를 클라이언트 Player 객체로 표준화 매핑
 */
export function mapRawToPlayer(raw: any, index: number = 0): Player | null {
  const name = raw.name || raw["선수명"] || raw["이름"] || "";
  if (!name || name === "선수" || name === "선수명") return null;

  const cleanName = String(name).trim();
  const team = raw.team || raw["구단"] || raw["팀"] || raw["소속"] || raw["팀명"] || "롯데 자이언츠";
  const rawPos = raw.position || raw["포지션"] || "외야수";
  const position = cleanPosition(rawPos) || rawPos;
  const isPitcher =
    rawPos.includes("투수") ||
    rawPos.includes("선발") ||
    rawPos.includes("구원") ||
    rawPos.includes("마무리") ||
    position.includes("투수");

  const age = parsePlayerAge(raw.age ?? raw["나이"] ?? 27);
  const salaryCurrent = parsePlayerSalary(raw.salaryCurrent ?? raw["현재 연봉"] ?? raw["현재연봉"] ?? raw["연봉"] ?? raw.salary);
  const draftInfo = parseDraftYear(raw.draftYear ?? raw["입단 연도"] ?? raw["입단연도"]);
  const rawPidEarly = getValue(raw, ["playerId", "player_id", "선수ID", "id", "ID"]);
  const cleanPidEarly = rawPidEarly !== undefined && rawPidEarly !== null ? String(rawPidEarly).trim().replace(/\.0$/, "") : "";
  const validPidEarly = /^\d+$/.test(cleanPidEarly) ? cleanPidEarly : undefined;

  const rawService = raw.serviceTime ?? raw["등록일수"] ?? raw["총등록일수"] ?? "";
  const kboFaService = calculateKboFaServiceTimeFromDbSync(cleanName, String(team).trim(), validPidEarly);
  const serviceTime = kboFaService ? kboFaService.formatted : parseServiceTime(rawService);

  const meta = KBO_AGENCY_DB_METADATA[cleanName];
  const finalDraftYear = draftInfo.draftYear > 0 ? draftInfo.draftYear : (meta?.draftYear || 0);
  const finalServiceTime = kboFaService
    ? kboFaService.formatted
    : ((serviceTime && serviceTime !== "0일" && serviceTime !== "1년 0일" && serviceTime !== "-")
      ? serviceTime
      : (meta?.serviceTime || serviceTime || "-"));

  let stats: PlayerStat[] = [];
  if (Array.isArray(raw.stats) && raw.stats.length > 0) {
    stats = raw.stats.map((st: any) => ({
      ...st,
      war: typeof st.war === "number" ? Number(st.war.toFixed(2)) : (st.war ? Number(parseFloat(String(st.war)).toFixed(2)) : 0),
      era: extractEraFromObject(st) ?? st.era,
      whip: extractWhipFromObject(st) ?? st.whip,
      wls: extractWlsFromObject(st) ?? st.wls
    }));
  } else {
    const rawWar =
      raw["핵심 스탯(WAR)"] ??
      raw["핵심스탯(WAR)"] ??
      raw["최근 WAR"] ??
      raw["최근WAR"] ??
      raw["WAR"] ??
      raw.WAR ??
      raw.war ??
      raw.War ??
      raw["기여도"];
    let war: number = 0;
    if (rawWar !== undefined && rawWar !== null && rawWar !== "" && rawWar !== "-") {
      const parsed = typeof rawWar === "number" ? rawWar : parseFloat(String(rawWar).replace(/[^0-9.-]/g, ""));
      if (!isNaN(parsed)) {
        war = Number(parsed.toFixed(2));
      }
    }
    const rawAvg = raw["타율"] ?? raw["AVG"] ?? raw.avg ?? 0;
    const avg = typeof rawAvg === "number" ? rawAvg : (parseFloat(String(rawAvg)) || undefined);
    const rawOps = raw["OPS"] ?? raw.ops ?? 0;
    const ops = typeof rawOps === "number" ? rawOps : (parseFloat(String(rawOps)) || undefined);
    const rawHr = raw["홈런"] ?? raw["HR"] ?? raw.hr ?? 0;
    const hr = typeof rawHr === "number" ? rawHr : (parseInt(String(rawHr), 10) || undefined);

    const era = extractEraFromObject(raw);
    const whip = extractWhipFromObject(raw);
    const wls = extractWlsFromObject(raw);

    stats = [
      {
        year: 2026,
        avg: !isPitcher && avg !== undefined && !isNaN(avg) ? avg : undefined,
        ops: !isPitcher && ops !== undefined && !isNaN(ops) ? ops : undefined,
        hr: !isPitcher && hr !== undefined && !isNaN(hr) ? hr : undefined,
        era: isPitcher && era !== undefined && !isNaN(era) ? era : (era !== undefined ? era : undefined),
        whip: isPitcher && whip !== undefined && !isNaN(whip) ? whip : (whip !== undefined ? whip : undefined),
        wls: wls || undefined,
        war: Number(war.toFixed(2)),
        salary: salaryCurrent
      }
    ];
  }

  const contractPeriod = raw["에이전트 계약기간"] || raw["에이전트 계약기간 관리"] || raw["계약기간"] || "-";
  const agent = raw["에이전트"] || raw["담당 에이전트"] || raw.agent || "미지정";

  const rawPid = getValue(raw, ["playerId", "player_id", "선수ID", "id", "ID"]);
  const cleanPid = rawPid !== undefined && rawPid !== null ? String(rawPid).trim().replace(/\.0$/, "") : "";
  const validPid = /^\d+$/.test(cleanPid) ? cleanPid : undefined;

  const mappedPlayer: Player = {
    id: validPid || String(raw.id || raw.playerId || `gas_player_${index}_${Date.now()}`),
    name: cleanName,
    team: String(team).trim(),
    position,
    age,
    salaryCurrent,
    draftYear: finalDraftYear,
    serviceTime: finalServiceTime,
    contractPeriod,
    agent,
    stats
  };
  if (validPid) {
    (mappedPlayer as any).playerId = validPid;
  }
  return mappedPlayer;
}

