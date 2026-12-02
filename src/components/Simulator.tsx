import React, { useState, useEffect, useMemo, useRef } from "react";
import { loadStoredPlayers, saveStoredPlayers, Player, mockTeams, KBO_HISTORICAL_SALARIES } from "../data";
import {
  fetchPlayerFromDatabase,
  convertDbToPlayer,
  parseDraftYear,
  parseServiceTimeFaStatus,
  cleanPosition,
  deleteSamplePlayerFromDatabase,
  saveSamplePlayerToDatabase,
  mergeRawRecordsForYear,
  extractWarFromObject,
  extractOpsFromObject,
  extractAvgFromObject,
  extractHrFromObject,
  extractCsFromObject,
  extractEraFromObject,
  extractWhipFromObject,
  getValue,
  parsePlayerSalary,
  parsePlayerSalaryToManwon,
  parsePlayerCsPercent,
  DbRawPlayerRecord,
  GAS_DB_URL,
  convertPlayerToAppDbPayload,
  savePlayerToDatabase,
  mapRawToPlayer,
  fetchAppDataFromDatabase,
  normalizeKboTeamName,
  fetchTeamRosterFromDatabase,
  fetchPlayerSalaryHistory,
  getPlayerSalaryHistoryFromDbSync,
  fetchTeamWeightsFromDatabase,
  DbTeamPlayer
} from "../services/dbService";
import {
  isPurePerformanceTargetPlayer,
  getPure2025Stat,
  satisfiesMinimumSampleHurdle
} from "./ReverseEngineering";
import {
  Calculator,
  Sparkles,
  Loader2,
  Target,
  TrendingUp,
  Shield,
  Activity,
  Award,
  Search,
  Database,
  CheckCircle2,
  AlertCircle,
  Flame,
  FlaskConical,
  Plus,
  X,
  Pencil,
  Trash2,
  Calendar,
  ChevronDown,
  Check,
  ArrowRight,
  SlidersHorizontal,
  History,
  Copy,
  Save,
  RefreshCw,
  UserPlus,
  DollarSign
} from "lucide-react";
import SamplePlayerModal from "./SamplePlayerModal";
import StatInputSlider from "./StatInputSlider";

const SAMPLE_PLAYERS_STORAGE_KEY = "kbo_sample_players";

function loadSamplePlayers(): Player[] {
  try {
    const raw = localStorage.getItem(SAMPLE_PLAYERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.error("Failed to load sample players from localStorage:", e);
  }
  return [];
}

function saveSamplePlayersToStorage(players: Player[]) {
  try {
    localStorage.setItem(SAMPLE_PLAYERS_STORAGE_KEY, JSON.stringify(players));
  } catch (e) {
    console.error("Failed to save sample players:", e);
  }
}

export type PositionCategory = 'CATCHER' | 'FIELDER' | 'PITCHER';

/**
 * 포지션 분류 함수
 * - 포수: '포수'
 * - 투수: '투수', '선발투수', '구원투수', '마무리투수', '중계투수' 등
 * - 내야수/외야수: '내야수', '외야수', '1루수', '2루수', '3루수', '유격수', '좌익수', '중견수', '우익수', '지명타자' 등
 */
export function classifyPosition(rawPos: string | undefined): PositionCategory {
  if (!rawPos) return 'FIELDER';
  const pos = String(rawPos).trim();
  const upper = pos.toUpperCase();
  if (pos.includes('포수') || upper === 'C' || upper.includes('CATCHER')) return 'CATCHER';
  if (pos.includes('투수') || pos.includes('선발') || pos.includes('구원') || pos.includes('마무리') || pos.includes('계투') || upper === 'P' || upper.includes('PITCHER')) {
    return 'PITCHER';
  }
  return 'FIELDER';
}

export function getPositionCategoryLabel(category: PositionCategory): string {
  switch (category) {
    case 'CATCHER':
      return '포수';
    case 'FIELDER':
      return '내야수/외야수';
    case 'PITCHER':
      return '투수';
  }
}

/**
 * 선수의 데이터베이스 포지션을 바탕으로 내야수/외야수/포수/투수 단일 포지션 명칭 반환
 * - 내야수와 외야수가 함께 표기되지 않고 DB 기준으로 1가지만 표시
 */
export function getSinglePositionName(player: Player | null | undefined, fallbackCategory?: PositionCategory): string {
  if (!player || !player.position) {
    if (fallbackCategory === 'CATCHER') return '포수';
    if (fallbackCategory === 'PITCHER') return '투수';
    return '내야수';
  }

  const raw = String(player.position).trim();
  // 포수
  if (raw.includes('포수')) return '포수';
  // 투수
  if (raw.includes('투수') || raw.includes('선발') || raw.includes('구원') || raw.includes('마무리') || raw.includes('계투')) {
    return '투수';
  }
  // 외야수 (외야수, 좌익수, 중견수, 우익수)
  if (raw.includes('외야') || raw.includes('좌익') || raw.includes('우익') || raw.includes('중견')) {
    return '외야수';
  }
  // 내야수 (내야수, 1루수, 2루수, 3루수, 유격수)
  if (raw.includes('내야') || raw.includes('1루') || raw.includes('2루') || raw.includes('3루') || raw.includes('유격')) {
    return '내야수';
  }
  // 지명타자
  if (raw.includes('지명')) {
    return '지명타자';
  }

  const cleaned = cleanPosition(raw);
  if (cleaned) {
    if (cleaned.includes('외야') || cleaned.includes('좌익') || cleaned.includes('우익') || cleaned.includes('중견')) return '외야수';
    if (cleaned.includes('내야') || cleaned.includes('1루') || cleaned.includes('2루') || cleaned.includes('3루') || cleaned.includes('유격')) return '내야수';
    return cleaned;
  }

  return fallbackCategory === 'CATCHER' ? '포수' : fallbackCategory === 'PITCHER' ? '투수' : '내야수';
}

// 각 포지션별 기본값 (Default Parameters)
const DEFAULT_WAR = 4.5;

// 타자(포수, 내야수, 외야수) 공통 기본 타격 지표
const DEFAULT_HITTER_STATS = {
  wrcPlus: 120,        // wRC+ (조정 득점 생산력)
  ops: 0.780,          // OPS (출루율 + 장타율)
};

// 포수 프리미엄 지표
const DEFAULT_CATCHER_PREMIUM = {
  csRate: 32.0,        // 도루저지율 (CS%)
  pb9: 0.38,           // 블로킹 지표 (PB/9: 9이닝당 폭투·포일 허용, 낮을수록 우수)
};

// 내야수/외야수 프리미엄 지표
const DEFAULT_FIELDER_PREMIUM = {
  rf9: 3.85,           // RF9 (9이닝당 레인지 팩터, 수비 범위)
  iso: 0.165,          // 순수 장타율 (ISO)
};

// 투수 지표
const DEFAULT_PITCHER_STATS = {
  innings: 135,        // 이닝 (IP)
  era: 3.50,           // 평균자책점 (ERA)
  whip: 1.22,          // WHIP
};

/**
 * 연봉 및 변동액 표기 포맷터: '5억', '5억 5,000만원', '3,100만원', '100만원', '400만원' 형식
 * - 원(KRW) 단위의 숫자를 정확한 한국어 화폐 단위(억/만원/원)로 변환
 * - 1,000,000원(100만원), 4,000,000원(400만원) 등 500만원 미만의 변동액도 정확히 '만원' 단위로 표기
 * - 숫자 1,000 단위마다 쉼표(,) 구분 적용
 */

// 💡 야구 공식 이닝 표기법(예: 26.2 = 26과 2/3이닝, "26 2/3", "26-2/3", ISO 날짜 변환 문자열 등) 정밀 파서
function parsePitcherIpPrecise(rawIp: any): number {
  if (rawIp === undefined || rawIp === null || rawIp === "" || rawIp === "-") return 0;

  if (typeof rawIp === "number") {
    if (isNaN(rawIp) || rawIp <= 0) return 0;
    let n = rawIp;
    // 만약 이전 잘못된 파싱으로 2623, 2626 같은 4자리 숫자가 들어온 경우 복원 (단일 시즌 최대 이닝 250 이하 기준)
    if (n > 250) {
      const s = String(Math.round(n));
      if (s.length === 4 && (s.endsWith("13") || s.endsWith("23") || s.endsWith("26"))) {
        const base = parseInt(s.slice(0, 2), 10) || 0;
        const frac = s.endsWith("13") ? 1 / 3 : 2 / 3;
        return Number((base + frac).toFixed(2));
      }
      while (n > 250) {
        n = Math.floor(n / 10);
      }
    }
    const intPart = Math.floor(n);
    const decPart = Math.round((n - intPart) * 10);
    if (decPart === 1) return Number((intPart + 1 / 3).toFixed(2));
    if (decPart === 2) return Number((intPart + 2 / 3).toFixed(2));
    return Number(n.toFixed(2));
  }

  const str = String(rawIp).trim();
  if (!str) return 0;

  // 1. "26 2/3", "26-2/3", "26_2/3" 등 정수부와 분수부가 결합된 형태 우선 매칭
  const mixedFracMatch = str.match(/^(\d+)\s*[-\s_]+\s*(\d+)\s*\/\s*(\d+)/);
  if (mixedFracMatch) {
    const base = parseInt(mixedFracMatch[1], 10) || 0;
    const num = parseInt(mixedFracMatch[2], 10) || 0;
    const den = parseInt(mixedFracMatch[3], 10) || 1;
    return Number((base + (den > 0 ? num / den : 0)).toFixed(2));
  }

  // 2. 단독 분수 형태 (예: "2/3", "1/3")
  const pureFracMatch = str.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (pureFracMatch) {
    const num = parseInt(pureFracMatch[1], 10) || 0;
    const den = parseInt(pureFracMatch[2], 10) || 1;
    return Number((den > 0 ? num / den : 0).toFixed(2));
  }

  // 3. 슬래시(/)가 포함된 기타 문자열 안전 분리 (절대 슬래시를 단순 제거하여 숫자를 합치지 않음)
  if (str.includes("/")) {
    const slashParts = str.split("/");
    const leftNums = slashParts[0].match(/\d+/g);
    const rightNums = slashParts[1]?.match(/\d+/g);
    if (leftNums && rightNums) {
      const den = parseInt(rightNums[0], 10) || 1;
      if (leftNums.length >= 2) {
        const base = parseInt(leftNums[0], 10) || 0;
        const num = parseInt(leftNums[1], 10) || 0;
        return Number((base + num / den).toFixed(2));
      } else {
        const num = parseInt(leftNums[0], 10) || 0;
        return Number((num / den).toFixed(2));
      }
    }
  }

  // 4. 일반 소수점 또는 정수 추출 (첫 번째 유효 숫자 패턴만 추출하여 날짜 하이픈 결합 방지)
  const floatMatch = str.match(/(\d+(?:\.\d+)?)/);
  if (!floatMatch) return 0;

  let num = parseFloat(floatMatch[1]);
  if (isNaN(num) || num <= 0) return 0;

  if (num > 250) {
    const s = String(Math.round(num));
    if (s.length === 4 && (s.endsWith("13") || s.endsWith("23") || s.endsWith("26"))) {
      const base = parseInt(s.slice(0, 2), 10) || 0;
      const frac = s.endsWith("13") ? 1 / 3 : 2 / 3;
      return Number((base + frac).toFixed(2));
    }
    while (num > 250) {
      num = Math.floor(num / 10);
    }
  }

  const intPart = Math.floor(num);
  const decPart = Math.round((num - intPart) * 10);
  if (decPart === 1) return Number((intPart + 1 / 3).toFixed(2));
  if (decPart === 2) return Number((intPart + 2 / 3).toFixed(2));

  return Number(num.toFixed(2));
}

export function formatKoreanSalary(amountWon: number): string {
  if (!amountWon || isNaN(amountWon) || amountWon <= 0) return "0원";

  let won = Math.round(amountWon);
  // 500억원 초과 비정상적인 값(과거 중복 10,000 곱셈 오류) 복원
  while (won > 50000000000) {
    won = Math.round(won / 10000);
  }

  if (won >= 100000000) {
    const uk = Math.floor(won / 100000000);
    const manwon = Math.round((won % 100000000) / 10000);

    if (manwon > 0) {
      return `${uk.toLocaleString()}억 ${manwon.toLocaleString()}만원`;
    }
    return `${uk.toLocaleString()}억원`;
  }

  const manwon = Math.floor(won / 10000);
  const remainWon = won % 10000;

  if (manwon > 0) {
    if (remainWon > 0 && won < 100000) {
      // 10만원 미만의 세부 원 단위 잔액이 있는 경우
      return `${manwon.toLocaleString()}만 ${remainWon.toLocaleString()}원`;
    }
    return `${manwon.toLocaleString()}만원`;
  }

  if (won > 0) {
    return `${won.toLocaleString()}원`;
  }

  return "0원";
}

interface TeamMLWeight {
  볼륨_적용_상한선?: number;
  타자_절대WAR단가?: number;
  투수_선발_WAR단가?: number;
  투수_불펜_WAR단가?: number;
  볼륨_타석단가?: number;
  포수_볼륨_타석단가?: number;
  내야수_볼륨_타석단가?: number;
  외야수_볼륨_타석단가?: number;
  볼륨_이닝단가?: number;
  선발_볼륨_이닝단가?: number;
  불펜_볼륨_이닝단가?: number;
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
  포수_풀타임_기준PA?: number;
  내야수_풀타임_기준PA?: number;
  외야수_풀타임_기준PA?: number;
  선발투수_풀타임_기준IP?: number;
  불펜투수_풀타임_기준IP?: number;
}

interface BaselineSalaryInputProps {
  year?: number | null;
  baselineYear?: number | null;
  salaryYear?: number | null;
  isSample: boolean;
  value: string;
  onChange: (val: string) => void;
  salaryWon: number;
  isLoading?: boolean;
  dbSalaryWon?: number; // DB 연동 연봉 추가
}

function BaselineSalaryInput({
  year,
  baselineYear,
  salaryYear,
  isSample,
  value,
  onChange,
  salaryWon,
  isLoading,
  dbSalaryWon = 0,
}: BaselineSalaryInputProps) {
  const selectedBaselineYear = baselineYear !== undefined ? baselineYear : year;
  // 💡 기준 지표가 N년이면 기준 연봉은 1년 후(N+1년) 연봉 표시 (예: 기준 지표 2024년 -> 기준 연봉 2025년)
  const targetSalaryYear = salaryYear !== undefined && salaryYear !== null
    ? salaryYear
    : (selectedBaselineYear ? selectedBaselineYear + 1 : null);

  // DB 연봉 정보가 존재하는지 여부
  const hasDbSalary = dbSalaryWon > 0 && !isSample;
  const dbSalaryManwonStr = hasDbSalary ? String(Math.round(dbSalaryWon / 10000)) : "";
  // 사용자가 수기로 직접 수정 중인지 여부 (value가 비어있지 않고 DB값과 다르면 수기 수정 모드)
  const isOverridden = hasDbSalary && value !== "" && value !== dbSalaryManwonStr;
  const isDbLinked = hasDbSalary && !isOverridden;

  const displayInputValue = isDbLinked ? dbSalaryManwonStr : value;

  return (
    <div className={`p-2.5 sm:p-3 rounded-xl border flex flex-col gap-2 shadow-sm ${isDbLinked ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-gradient-to-r from-amber-500/10 via-gold/10 to-transparent border-gold/30'}`}>
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <DollarSign className={`w-3.5 h-3.5 shrink-0 ${isDbLinked ? 'text-emerald-400' : 'text-gold'}`} />
          <span className="text-xs font-bold text-white whitespace-nowrap">
            기준 연봉 {!isSample && targetSalaryYear ? `(${targetSalaryYear}년)` : !isSample ? "(연도 미선택)" : ""}
          </span>
          {isDbLinked ? (
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-emerald-300 font-semibold bg-emerald-500/20 px-1.5 py-0.5 rounded border border-emerald-500/30 whitespace-nowrap">
                ✨ DB 자동 연동
              </span>
            </div>
          ) : isOverridden ? (
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-amber-300 font-semibold bg-amber-500/20 px-1.5 py-0.5 rounded border border-amber-500/30 whitespace-nowrap">
                수기 수정 중 (DB: {Math.round(dbSalaryWon / 10000).toLocaleString()}만)
              </span>
              <button
                type="button"
                onClick={() => onChange("")}
                className="text-[9px] text-emerald-400 hover:text-emerald-300 underline cursor-pointer ml-0.5"
                title="데이터베이스 연봉으로 되돌리기"
              >
                DB 복원
              </button>
            </div>
          ) : (
            <span className="text-[10px] text-gold/80 font-semibold bg-gold/10 px-1.5 py-0.5 rounded border border-gold/20 whitespace-nowrap">
              수기 입력
            </span>
          )}
        </div>
        <div className="shrink-0 text-right ml-auto">
          {salaryWon > 0 ? (
            <span className={`text-xs font-mono font-bold whitespace-nowrap ${isDbLinked ? 'text-emerald-400' : 'text-gold'}`}>
              {formatKoreanSalary(salaryWon)}
            </span>
          ) : (
            <span className="text-[10px] text-amber-300 font-medium bg-amber-500/15 px-1.5 py-0.5 rounded border border-amber-500/25 whitespace-nowrap">
              수기 입력 필요
            </span>
          )}
        </div>
      </div>

      <div className="relative flex items-center">
        <input
          type="text"
          inputMode="numeric"
          value={displayInputValue}
          onChange={(e) => {
            const clean = e.target.value.replace(/[^0-9,]/g, "");
            onChange(clean);
          }}
          placeholder={
            targetSalaryYear
              ? `${targetSalaryYear}년 기준 연봉 (만원 단위 입력, 예: 9500)`
              : "기준 연봉 작성 (만원 단위, 예: 9500)"
          }
          className={`w-full border rounded-lg px-2.5 py-1.5 pr-11 text-xs font-mono font-bold outline-none transition-all placeholder:text-gray-500 shadow-inner ${
            isDbLinked 
              ? 'bg-black/60 border-emerald-500/40 text-emerald-200 focus:border-emerald-400' 
              : 'bg-black/60 border-white/20 focus:border-gold text-white'
          }`}
        />
        <span className={`absolute right-2.5 text-xs font-bold pointer-events-none whitespace-nowrap ${isDbLinked ? 'text-emerald-500/70' : 'text-gold'}`}>
          만원
        </span>
      </div>

      <div className="flex items-center justify-between gap-1 text-[10px] text-gray-400 px-0.5 flex-wrap">
        <span className="whitespace-nowrap">
          {isLoading ? "DB 조회 중..." : salaryWon > 0 ? `${salaryWon.toLocaleString()}원 기준` : "금액을 만원 단위로 직접 작성하세요"}
        </span>
        <span className={`whitespace-nowrap ${salaryWon > 0 ? "text-emerald-400 font-medium" : "text-amber-400/80"}`}>
          {salaryWon > 0 ? (isDbLinked ? "✓ DB 연봉 자동 적용 완료" : "✓ 수기 연봉 적용 완료") : "수기 입력 필수"}
        </span>
      </div>
    </div>
  );
}

export default function Simulator() {
  // 1. 상태 변수를 비어있는 상태로 초기화 (임시 고정값 삭제)
  const [mlWeights, setMlWeights] = useState<Record<string, TeamMLWeight>>({});

  // 2. 컴포넌트가 켜질 때 구글 시트(Team_Weight_DB)에서 최신 ML 가중치를 실시간으로 불러오는 로직
  useEffect(() => {
    const fetchMlWeights = async () => {
      try {
        const weights = await fetchTeamWeightsFromDatabase();
        if (weights && Object.keys(weights).length > 0) {
          setMlWeights(weights);
          console.log("✅ Team_Weight_DB 최신 가중치 동기화 완료:", weights);
        }
      } catch (err) {
        console.warn("Team_Weight_DB 가중치 로드 실패:", err);
      }
    };

    fetchMlWeights();
  }, []);
  const [storedPlayers, setStoredPlayers] = useState<Player[]>(loadStoredPlayers);
  const [samplePlayers, setSamplePlayers] = useState<Player[]>(loadSamplePlayers);
  const [isSampleModalOpen, setIsSampleModalOpen] = useState(false);
  const [sampleModalInitialPlayer, setSampleModalInitialPlayer] = useState<Player | null>(null);

  // DB 검색 관련 State
  const [searchName, setSearchName] = useState("");
  const [searchTeam, setSearchTeam] = useState<string>("전체");
  const [isSearching, setIsSearching] = useState(false);
  const [searchNotice, setSearchNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // [신규] 전체 DB 일괄 동기화 상태 (타자 및 투수 전체 덮어쓰기 지원)
  const [isBatchSyncing, setIsBatchSyncing] = useState(false);
  const [batchSyncProgress, setBatchSyncProgress] = useState("");

  // 현재 선택된 대상 선수 (Player 객체) - 초기 진입 시 빈칸 및 0원 상태로 대기
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);

  // 🚀 [Roster_History_DB 연동]: 선수의 연도별(C열) 확정 연봉(F열) 매핑 데이터
  const [playerSalaryHistory, setPlayerSalaryHistory] = useState<Record<number, number>>({});

  // 🚀 [구단 성향 자동 DB Fetch 및 역산 연동 State]
  // 사용자가 '구단 성향 분석' 탭을 방문하지 않아도, 시뮬레이터에서 선수를 선택하면 해당 구단의 로스터를 직접 DB에서 Fetch하여 자동 계산
  const [teamTendency, setTeamTendency] = useState<{ cpw: number; generosity: number } | null>(null);
  const [isTeamTendencyLoading, setIsTeamTendencyLoading] = useState<boolean>(false);
  const teamTendencyCacheRef = useRef<Record<string, { cpw: number; generosity: number }>>({});

  useEffect(() => {
    let isCancelled = false;

    const computeAndApplyTendency = async () => {
      const teamName = selectedPlayer?.team?.trim();
      if (!teamName) {
        setTeamTendency(null);
        setIsTeamTendencyLoading(false);
        return;
      }

      const canonicalTeam = normalizeKboTeamName(teamName);

      // 1. 메모리 캐시 우선 확인 (동일 구단 선수 재선택 시 지연 없는 즉시 반영)
      if (canonicalTeam && teamTendencyCacheRef.current[canonicalTeam]) {
        setTeamTendency(teamTendencyCacheRef.current[canonicalTeam]);
        setIsTeamTendencyLoading(false);
        return;
      }

      // 2. localStorage 캐시 확인 (기존에 이미 계산된 값이 있는 경우 즉시 반영)
      try {
        const rawLocal = localStorage.getItem('kbo_team_tendency');
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal);
          const savedTeam = normalizeKboTeamName(parsed.teamName);
          if ((parsed.teamName === teamName || (canonicalTeam && savedTeam && canonicalTeam === savedTeam)) && typeof parsed.generosity === 'number') {
            const cachedVal = {
              cpw: typeof parsed.cpw === 'number' ? parsed.cpw : 50000000,
              generosity: parsed.generosity
            };
            if (canonicalTeam) {
              teamTendencyCacheRef.current[canonicalTeam] = cachedVal;
            }
            setTeamTendency(cachedVal);
          }
        }
      } catch (_) {}

      // 3. 백그라운드에서 해당 구단 로스터를 DB에서 직접 Fetch
      setIsTeamTendencyLoading(true);

      try {
        const rosterRes = await fetchTeamRosterFromDatabase(teamName);
        if (isCancelled) return;

        if (rosterRes.success && Array.isArray(rosterRes.players) && rosterRes.players.length > 0) {
          const rawRoster = rosterRes.players;

          // 4. 순수 2025년도 기록 매핑 및 대상자 추출
          const mappedTargets: DbTeamPlayer[] = [];

          for (const player of rawRoster) {
            if (typeof player.salary !== 'number' || player.salary <= 0) continue;
            const pTeam = normalizeKboTeamName(player.team);
            if (canonicalTeam && pTeam && pTeam !== canonicalTeam) continue;

            const pureStat2025 = getPure2025Stat(player);
            // 25년도 기록이 없다면 대상에서 제외
            if (!pureStat2025) continue;

            const war2025Raw = pureStat2025.war !== undefined
              ? pureStat2025.war
              : (pureStat2025.WAR !== undefined ? pureStat2025.WAR : pureStat2025['핵심 스탯(WAR)']);
            const finalWar = typeof war2025Raw === 'number'
              ? Number(war2025Raw.toFixed(2))
              : (parseFloat(String(war2025Raw)) || 0);

            mappedTargets.push({
              ...player,
              war: finalWar,
              war2025: finalWar
            });
          }

          // 순수 고과 대상자 필터링 (구단 분석 탭과 동일한 조건: N-1룰, 최소 표본 허들, 외국인/FA 제외)
          const pureTargets = mappedTargets.filter((p) => {
            if (!isPurePerformanceTargetPlayer(p, canonicalTeam)) return false;

            const draftNum = typeof p.draftYear === 'number' ? p.draftYear : parseInt(String(p.draftYear)) || 0;
            if (draftNum === 2026) return false;

            const targetStat = getPure2025Stat(p);
            if (!targetStat) return false;

            if (!satisfiesMinimumSampleHurdle(p, targetStat)) return false;

            return true;
          });

          // 5. 계산 로직:
          // 1) surplusSalary = 필터링된 선수들의 (26년 연봉 - 3천만 원) 총합
          const surplusSalary = pureTargets.reduce((sum, p) => {
            if (typeof p.salary !== 'number' || p.salary <= 0) return sum;
            const salaryWon = p.salary < 5000000 ? p.salary * 10000 : p.salary;
            if (salaryWon >= 30000000) {
              return sum + (salaryWon - 30000000);
            }
            return sum;
          }, 0);

          // 2) totalPositiveWar = 필터링된 선수들의 25년 양수 WAR 총합
          const totalPositiveWar = pureTargets.reduce((sum, p) => {
            if (typeof p.war === 'number' && p.war > 0) {
              return sum + p.war;
            }
            return sum;
          }, 0);

          // 3) teamCpw = surplusSalary / totalPositiveWar
          const teamCpw = totalPositiveWar > 0 ? (surplusSalary / totalPositiveWar) : 50000000;

          // 4) generosity = teamCpw / 50000000
          const generosity = teamCpw / 50000000;

          const calculatedTendency = {
            cpw: Math.round(teamCpw),
            generosity: Number(generosity.toFixed(4))
          };

          if (canonicalTeam) {
            teamTendencyCacheRef.current[canonicalTeam] = calculatedTendency;
          }

          // LocalStorage에도 동기화하여 전역 상태 일치 유지
          try {
            localStorage.setItem('kbo_team_tendency', JSON.stringify({
              teamName: selectedPlayer.team,
              cpw: calculatedTendency.cpw,
              generosity: calculatedTendency.generosity
            }));
            window.dispatchEvent(new Event('kbo_team_tendency_updated'));
          } catch (_) {}

          if (!isCancelled) {
            setTeamTendency(calculatedTendency);
          }
        } else {
          // DB 로스터를 가져오지 못한 경우 기본값 1.0 유지
          if (!isCancelled && !teamTendency) {
            setTeamTendency({ cpw: 50000000, generosity: 1.0 });
          }
        }
      } catch (err) {
        console.warn(`[Simulator] ${teamName} 구단 성향 DB 계산 중 오류:`, err);
        if (!isCancelled && !teamTendency) {
          setTeamTendency({ cpw: 50000000, generosity: 1.0 });
        }
      } finally {
        if (!isCancelled) {
          setIsTeamTendencyLoading(false);
        }
      }
    };

    computeAndApplyTendency();

    return () => {
      isCancelled = true;
    };
  }, [selectedPlayer]);

  // 샘플 선수 삭제 확인 모달 State
  const [deleteConfirmPlayer, setDeleteConfirmPlayer] = useState<Player | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // [신규] 전체 DB 일괄 동기화 (App_data_DB 및 KBO 최신 성적 조회 -> 타자/투수 덮어쓰기 저장)
  const handleSyncAllPlayers = async () => {
    const currentList = loadStoredPlayers();
    if (currentList.length === 0) {
      setSearchNotice({
        type: "error",
        message: "동기화할 등록된 소속 선수가 없습니다."
      });
      return;
    }

    setIsBatchSyncing(true);
    setBatchSyncProgress("최신 DB 기록 조회 중...");
    let updatedCount = 0;
    let savedDbCount = 0;

    try {
      // 1) App_data_DB (에이전시 소속 선수 DB) 최신 데이터 일괄 fetch
      const appDataMap = new Map<string, Player>();
      try {
        const allAppData = await fetchAppDataFromDatabase();
        allAppData.forEach((p) => {
          if (p.name) appDataMap.set(p.name.trim(), p);
        });
      } catch (err) {
        console.warn("App_data_DB batch sync warning:", err);
      }

      // 2) 전체 소속 선수에 대해 최신 KBO 통계 기록 조회 및 로컬 리스트 갱신 (타자 및 투수 모두 완벽 지원)
      const updatedList = [...currentList];
      for (let i = 0; i < updatedList.length; i++) {
        const p = updatedList[i];
        const pName = p.name.trim();
        setBatchSyncProgress(`기록 조회 중... (${i + 1}/${updatedList.length} ${pName})`);
        const appPlayer = appDataMap.get(pName);
        const basePlayer = appPlayer ? { ...p, ...appPlayer, id: p.id } : p;

        // Stat_Master_DB / 구단 로스터에서 연도별 기록 동기화
        const res = await fetchPlayerFromDatabase(p.name, p.team);
        if (res.success && res.records.length > 0) {
          const conv = convertDbToPlayer(res, basePlayer);
          if (conv) {
            updatedList[i] = { ...conv, id: p.id };
            updatedCount++;
            continue;
          }
        }

        if (appPlayer) {
          updatedList[i] = basePlayer;
          updatedCount++;
        }
      }

      // 로컬 상태 및 localStorage 즉시 업데이트
      setStoredPlayers(updatedList);
      saveStoredPlayers(updatedList);

      // 현재 선택된 선수가 있으면 선택된 선수도 최신 정보로 갱신
      if (selectedPlayer) {
        const updatedSelected = updatedList.find(p => p.id === selectedPlayer.id || (p.name === selectedPlayer.name && p.team === selectedPlayer.team));
        if (updatedSelected) {
          setSelectedPlayer(updatedSelected);
          fetchPlayerFromDatabase(updatedSelected.name, updatedSelected.team)
            .then(res => {
              if (res.success && res.records) setPlayerDbRecords(res.records);
            })
            .catch(() => {});
        }
      }

      // 3) 갱신된 모든 선수 정보를 구글 시트 App_data_DB에 순차적으로 자동 덮어쓰기 저장 (투수 스탯 ERA, WHIP, 승/홀/세 등 온전히 포함)
      for (let i = 0; i < updatedList.length; i++) {
        const p = updatedList[i];
        setBatchSyncProgress(`App_data_DB 저장 중... (${i + 1}/${updatedList.length} ${p.name})`);
        
        try {
          const payload = convertPlayerToAppDbPayload(p, "update");
          const saveRes = await savePlayerToDatabase({ ...payload, force: true });
          if (saveRes.success) {
            savedDbCount++;
          }
        } catch (saveErr) {
          console.warn(`[Simulator.handleSyncAllPlayers] '${p.name}' DB 저장 경고:`, saveErr);
        }

        if (i < updatedList.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
      }

      setSearchNotice({
        type: "success",
        message: `전체 ${currentList.length}명 중 ${updatedCount}명의 최신 기록(타자 및 투수)이 동기화되고, ${savedDbCount}명이 App_data_DB에 성공적으로 자동 덮어쓰기 저장되었습니다.`
      });
    } catch (e: any) {
      setSearchNotice({
        type: "error",
        message: `일괄 동기화 중 오류가 발생했습니다: ${e.message}`
      });
    } finally {
      setIsBatchSyncing(false);
      setBatchSyncProgress("");
    }
  };

  // [신규] 좌측 기준 지표 및 DB 레코드 상태 관리
  const [playerDbRecords, setPlayerDbRecords] = useState<DbRawPlayerRecord[]>([]);
  const [baselineYear, setBaselineYear] = useState<number>(2025);
  const [isYearDropdownOpen, setIsYearDropdownOpen] = useState<boolean>(false);
  const [isBaselineLoading, setIsBaselineLoading] = useState<boolean>(false);
  const yearDropdownRef = useRef<HTMLDivElement>(null);

  // [신규] 비교 지표 연도 선택 상태 관리
  const [comparisonYear, setComparisonYear] = useState<number>(2025);
  const [isCompYearDropdownOpen, setIsCompYearDropdownOpen] = useState<boolean>(false);
  const compYearDropdownRef = useRef<HTMLDivElement>(null);

  // [신규] 샘플 선수 기준 지표 수동 입력 State
  const [sampleBaselineWar, setSampleBaselineWar] = useState<number>(3.0);
  const [sampleBaselineGames, setSampleBaselineGames] = useState<number>(130);
  const [sampleBaselinePa, setSampleBaselinePa] = useState<number>(450);
  const [sampleBaselineWrcPlus, setSampleBaselineWrcPlus] = useState<number>(110);
  const [sampleBaselineOps, setSampleBaselineOps] = useState<number>(0.780);
  const [sampleBaselineCsRate, setSampleBaselineCsRate] = useState<number>(32.0);
  const [sampleBaselinePb9, setSampleBaselinePb9] = useState<number>(0.35);
  const [sampleBaselineRf9, setSampleBaselineRf9] = useState<number>(3.90);
  const [sampleBaselineIso, setSampleBaselineIso] = useState<number>(0.160);
  const [sampleBaselineInnings, setSampleBaselineInnings] = useState<number>(DEFAULT_PITCHER_STATS.innings);
  const [sampleBaselineEra, setSampleBaselineEra] = useState<number>(DEFAULT_PITCHER_STATS.era);
  const [sampleBaselineWhip, setSampleBaselineWhip] = useState<number>(DEFAULT_PITCHER_STATS.whip);
  const [isSavingSample, setIsSavingSample] = useState<boolean>(false);
  // [신규] 동일 지표 연속 클릭 및 중복 저장 방지용 스냅샷 Ref
  const lastSavedSnapshotRef = useRef<string | null>(null);

  // 년도 드롭아웃 바깥 클릭 시 닫기
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (yearDropdownRef.current && !yearDropdownRef.current.contains(e.target as Node)) {
        setIsYearDropdownOpen(false);
      }
      if (compYearDropdownRef.current && !compYearDropdownRef.current.contains(e.target as Node)) {
        setIsCompYearDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Sample_Player_DB 구글 시트 원격 동기화 (최신 샘플 선수 조회)
  useEffect(() => {
    const fetchRemoteSamplePlayers = async () => {
      try {
        const timestamp = new Date().getTime();
        const url = `https://script.google.com/macros/s/AKfycbzuv-TBMbIKSM0gUPrb3d99kG82BWvKTXrrdOyQhlYvWf1QKOG5dsNNC5xFM74c/exec?sheetName=Sample_Player_DB&t=${timestamp}`;
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          let rawList: any[] = [];
          if (Array.isArray(data)) rawList = data;
          else if (Array.isArray(data?.data)) rawList = data.data;
          else if (Array.isArray(data?.records)) rawList = data.records;
          else if (Array.isArray(data?.players)) rawList = data.players;

          if (rawList.length > 0) {
            const mapped = rawList.map((item, idx) => {
              const pName = item["선수명"] || item["name"] || `샘플선수_${idx + 1}`;
              const pTeam = item["소속구단"] || item["구단"] || item["team"] || "가상구단";
              const pPos = item["포지션"] || item["position"] || "내야수";
              const pSal = Number(item["현재연봉"] || item["현재 연봉"] || item["salaryCurrent"] || 0);
              const pSalWon = pSal > 5000000 ? pSal : pSal * 10000;
              const pWar = Number(item["기준_WAR"] || item["타자_WAR"] || item["투수_WAR"] || item["WAR"] || item["최근 WAR"] || item["war"] || 0);
              const sDays = item["1군등록일수"] 
                ? `${Math.floor(Number(item["1군등록일수"]) / 145)}년 ${Number(item["1군등록일수"]) % 145}일 (${item["1군등록일수"]}일)` 
                : (item["등록일수"] || "5년 40일 (765일)");

              // 포수 전용 지표 파싱 (모든 가능한 시트 헤더 명칭 대응)
              const rawCs = item["기준_도루저지율"] || item["기준 도루저지율"] || item["기준_도루저지율(CS%)"] || item["기준 도루저지율(CS%)"] || item["기준_CS%"] || item["기준 CS%"] || item["기준_CS"] || item["기준 CS"] || item["도루저지율"] || item["도루저지율(CS%)"] || item["CS%"] || item["CS"] || item["csRate"];
              const parsedCs = rawCs !== undefined && rawCs !== null && rawCs !== "" ? parseFloat(String(rawCs).replace("%", "").trim()) : undefined;

              const rawPb = item["기준_블로킹 지표"] || item["기준 블로킹 지표"] || item["기준_블로킹"] || item["기준 블로킹"] || item["기준_블로킹(PB/9)"] || item["기준 블로킹(PB/9)"] || item["기준_PB/9"] || item["기준 PB/9"] || item["기준_PB9"] || item["기준 PB9"] || item["기준_BLK/9"] || item["블로킹 지표"] || item["블로킹"] || item["PB/9"] || item["PB9"] || item["BLK/9"] || item["pb9"];
              const parsedPb = rawPb !== undefined && rawPb !== null && rawPb !== "" ? parseFloat(String(rawPb).trim()) : undefined;

              // 비교 지표 파싱
              const rawCompCs = item["비교_도루저지율"] || item["비교 도루저지율"] || item["비교_도루저지율(CS%)"] || item["비교_CS%"] || item["비교 CS%"] || item["비교_CS"] || item["목표_도루저지율"] || item["목표_CS%"];
              const parsedCompCs = rawCompCs !== undefined && rawCompCs !== null && rawCompCs !== "" ? parseFloat(String(rawCompCs).replace("%", "").trim()) : undefined;

              const rawCompPb = item["비교_블로킹 지표"] || item["비교 블로킹 지표"] || item["비교_블로킹"] || item["비교_PB/9"] || item["비교 PB/9"] || item["비교_PB9"] || item["비교 PB9"] || item["목표_블로킹 지표"] || item["목표_PB/9"];
              const parsedCompPb = rawCompPb !== undefined && rawCompPb !== null && rawCompPb !== "" ? parseFloat(String(rawCompPb).trim()) : undefined;

              const rawRf9 = item["기준_RF9"] || item["기준 RF9"] || item["수비범위"] || item["RF9"] || item["rf9"];
              const parsedRf9 = rawRf9 !== undefined && rawRf9 !== null && rawRf9 !== "" ? parseFloat(String(rawRf9).trim()) : undefined;

              const rawIso = item["기준_ISO"] || item["기준 ISO"] || item["순수장타율"] || item["ISO"] || item["iso"];
              const parsedIso = rawIso !== undefined && rawIso !== null && rawIso !== "" ? parseFloat(String(rawIso).trim()) : undefined;

              const rawOps = item["기준_OPS"] || item["기준 OPS"] || item["OPS"] || item["ops"];
              const parsedOps = rawOps !== undefined && rawOps !== null && rawOps !== "" ? parseFloat(String(rawOps).trim()) : undefined;

              const rawWrc = item["기준_wRC+"] || item["기준 wRC+"] || item["기준wRC+"] || item["기준_wRC"] || item["기준 wRC"] || item["wRC+"] || item["wRC"] || item["WRC+"] || item["WRC"] || item["wrc+"] || item["wrc"] || item["wrcPlus"] || item["wRCPlus"];
              const parsedWrc = rawWrc !== undefined && rawWrc !== null && rawWrc !== "" ? parseFloat(String(rawWrc).trim()) : undefined;

              // 투수 전용 지표 파싱 (기준 & 비교)
              const rawPitcherIp = item["기준_이닝"] || item["기준 이닝"] || item["이닝"] || item["IP"] || item["투구이닝"] || item["innings"];
              const parsedPitcherIp = rawPitcherIp !== undefined && rawPitcherIp !== null && rawPitcherIp !== "" ? parseFloat(String(rawPitcherIp).trim()) : undefined;

              const rawPitcherEra = item["기준_ERA"] || item["기준 ERA"] || item["ERA"] || item["era"];
              const parsedPitcherEra = rawPitcherEra !== undefined && rawPitcherEra !== null && rawPitcherEra !== "" ? parseFloat(String(rawPitcherEra).trim()) : undefined;

              const rawPitcherWhip = item["기준_WHIP"] || item["기준 WHIP"] || item["WHIP"] || item["whip"];
              const parsedPitcherWhip = rawPitcherWhip !== undefined && rawPitcherWhip !== null && rawPitcherWhip !== "" ? parseFloat(String(rawPitcherWhip).trim()) : undefined;

              const rawCompIp = item["비교_이닝"] || item["비교 이닝"] || item["목표_이닝"] || item["목표 이닝"];
              const parsedCompIp = rawCompIp !== undefined && rawCompIp !== null && rawCompIp !== "" ? parseFloat(String(rawCompIp).trim()) : undefined;

              const rawCompEra = item["비교_ERA"] || item["비교 ERA"] || item["목표_ERA"] || item["목표 ERA"];
              const parsedCompEra = rawCompEra !== undefined && rawCompEra !== null && rawCompEra !== "" ? parseFloat(String(rawCompEra).trim()) : undefined;

              const rawCompWhip = item["비교_WHIP"] || item["비교 WHIP"] || item["목표_WHIP"] || item["목표 WHIP"];
              const parsedCompWhip = rawCompWhip !== undefined && rawCompWhip !== null && rawCompWhip !== "" ? parseFloat(String(rawCompWhip).trim()) : undefined;

              const finalOps = parsedOps || (pPos.includes("투수") ? undefined : 0.810);
              const finalWrc = parsedWrc !== undefined ? parseFloat(parsedWrc.toFixed(1)) : (finalOps ? Math.round(((finalOps - 0.720) * 250 + 100) * 10) / 10 : 100.0);

              const playerObj: Player = {
                id: item["ID"] || item["id"] || `sample-${idx}-${pName}`,
                name: pName,
                team: pTeam,
                position: pPos,
                age: Number(item["나이"]) || 25,
                salaryCurrent: pSalWon,
                draftYear: Number(item["입단연도"]) || 2021,
                serviceTime: sDays,
                contractPeriod: "2026년 01월 01일 ~ 2026년 12월 31일",
                agent: "가상 시뮬레이터",
                stats: [{
                  year: 2025,
                  war: pWar,
                  salary: pSalWon,
                  avg: pPos.includes("투수") ? undefined : 0.285,
                  ops: finalOps,
                  era: parsedPitcherEra || Number(item["ERA"]) || (pPos.includes("투수") ? 3.45 : undefined),
                  whip: parsedPitcherWhip || Number(item["WHIP"]) || (pPos.includes("투수") ? 1.22 : undefined),
                  "CS%": parsedCs,
                  "PB/9": parsedPb,
                  "BLK/9": parsedPb,
                  "도루저지율": parsedCs,
                  "블로킹": parsedPb,
                }]
              };
              (playerObj as any).isSample = true;
              (playerObj as any).csRate = parsedCs;
              (playerObj as any).pb9 = parsedPb;
              (playerObj as any).sampleBaseline = {
                war: pWar,
                wrcPlus: finalWrc,
                ops: finalOps,
                csRate: parsedCs ?? 32.0,
                pb9: parsedPb ?? 0.35,
                rf9: parsedRf9 ?? 3.90,
                iso: parsedIso ?? 0.160,
                innings: parsedPitcherIp ?? DEFAULT_PITCHER_STATS.innings,
                era: parsedPitcherEra ?? DEFAULT_PITCHER_STATS.era,
                whip: parsedPitcherWhip ?? DEFAULT_PITCHER_STATS.whip,
              };
              (playerObj as any).sampleComparison = {
                war: Number(item["비교_WAR"] || item["목표_WAR"] || pWar),
                wrcPlus: item["비교_wRC+"] !== undefined || item["목표_wRC+"] !== undefined ? parseFloat(Number(item["비교_wRC+"] || item["목표_wRC+"]).toFixed(1)) : finalWrc,
                ops: Number(item["비교_OPS"] || item["목표_OPS"] || finalOps),
                csRate: parsedCompCs ?? parsedCs ?? 32.0,
                pb9: parsedCompPb ?? parsedPb ?? 0.35,
                rf9: parsedRf9 ?? 3.90,
                iso: parsedIso ?? 0.160,
                innings: parsedCompIp ?? parsedPitcherIp ?? DEFAULT_PITCHER_STATS.innings,
                era: parsedCompEra ?? parsedPitcherEra ?? DEFAULT_PITCHER_STATS.era,
                whip: parsedCompWhip ?? parsedPitcherWhip ?? DEFAULT_PITCHER_STATS.whip,
              };

              return playerObj;
            });

            setSamplePlayers(prev => {
              const combined = mapped.map(m => {
                const prevMatch = prev.find(p => p.id === m.id || (p.name === m.name && p.team === m.team));
                if (prevMatch) {
                  return {
                    ...prevMatch,
                    ...m,
                    sampleBaseline: {
                      ...((prevMatch as any).sampleBaseline || {}),
                      ...((m as any).sampleBaseline || {}),
                    },
                    sampleComparison: {
                      ...((prevMatch as any).sampleComparison || {}),
                      ...((m as any).sampleComparison || {}),
                    }
                  };
                }
                return m;
              });
              for (const p of prev) {
                if (!combined.some(c => c.id === p.id || (c.name === p.name && c.team === p.team))) {
                  combined.push(p);
                }
              }
              saveSamplePlayersToStorage(combined);
              return combined;
            });
          }
        }
      } catch (err) {
        console.log("Sample_Player_DB 조회 안내 (로컬 저장소 유지):", err);
      }
    };

    fetchRemoteSamplePlayers();
  }, []);

  // 샘플 선수 적용 및 Sample_Player_DB 연동 저장 핸들러
  const handleApplySamplePlayer = (player: Player, savedToRemoteDb?: boolean) => {
    const existingIdx = samplePlayers.findIndex(p => p.id === player.id);
    const isUpdate = existingIdx >= 0;
    let updatedList: Player[];
    if (isUpdate) {
      updatedList = [...samplePlayers];
      updatedList[existingIdx] = player;
    } else {
      updatedList = [player, ...samplePlayers.filter(p => p.id !== player.id)];
    }
    setSamplePlayers(updatedList);
    saveSamplePlayersToStorage(updatedList);

    // 샘플 선수는 Sample_Player_DB 전용이므로 소속 선수 로컬 캐시와 분리 보장
    const currentStored = loadStoredPlayers();
    const cleanedStored = currentStored.filter(
      p => p.id !== player.id && !(p.name === player.name && (p as any).isSample)
    );
    if (cleanedStored.length !== currentStored.length) {
      saveStoredPlayers(cleanedStored);
      setStoredPlayers(cleanedStored);
    }

    lastSavedSnapshotRef.current = null;
    setSelectedPlayer(player);
    setSearchNotice({
      type: "success",
      message: `${isUpdate ? "✏️ 샘플 선수 수정 완료" : "🧪 새 샘플 선수 등록 완료"}: '${player.name}' (${player.team} • ${player.position}) 정보가 시뮬레이터에 적용되었습니다.${savedToRemoteDb ? " (구글 스프레드시트 Sample_Player_DB 동기화 완료)" : " 상단의 [데이터 저장] 버튼을 누르면 구글 시트 데이터베이스에 영구 저장됩니다."}`
    });
  };

  // 샘플 선수 삭제 확인 모달 열기
  const handleRequestDelete = (player: Player) => {
    setDeleteConfirmPlayer(player);
  };

  // 샘플 선수 실제 삭제 처리 (로컬 + 구글 스프레드시트 Sample_Player_DB 원격 연동 삭제)
  const handleConfirmDelete = async () => {
    if (!deleteConfirmPlayer || isDeleting) return;

    const target = deleteConfirmPlayer;
    setIsDeleting(true);

    let remoteSuccess = false;
    try {
      const res = await deleteSamplePlayerFromDatabase({
        id: target.id,
        name: target.name,
        team: target.team,
      });
      remoteSuccess = res.remoteDeleted ?? res.success;
    } catch (err) {
      console.error("Sample_Player_DB 원격 삭제 오류:", err);
    }

    // 1) samplePlayers 목록에서 삭제
    const updated = samplePlayers.filter(p => p.id !== target.id);
    setSamplePlayers(updated);
    saveSamplePlayersToStorage(updated);

    // 2) storedPlayers에서도 동기화 정리
    const currentStored = loadStoredPlayers();
    const updatedStored = currentStored.filter(
      p => p.id !== target.id && !(p.name === target.name && p.team === target.team)
    );
    if (updatedStored.length !== currentStored.length) {
      saveStoredPlayers(updatedStored);
      setStoredPlayers(updatedStored);
    }

    // 3) 만약 현재 시뮬레이터에 선택된 선수라면 선택 해제
    if (selectedPlayer?.id === target.id) {
      setSelectedPlayer(null);
    }

    setSearchNotice({
      type: "success",
      message: `🗑️ 샘플 선수 삭제 완료: '${target.name}' (${target.team} • ${target.position}) 정보가 로컬 및 Sample_Player_DB 데이터베이스에서 완전히 삭제되었습니다.${remoteSuccess ? " (구글 시트 연동 삭제 완료)" : ""}`
    });

    setIsDeleting(false);
    setDeleteConfirmPlayer(null);
  };

  // 1. 공통 WAR (모든 포지션)
  const [targetWar, setTargetWar] = useState(DEFAULT_WAR);

  // [신규] 비교 지표: 경기 수(G) 및 타자 전용 타석 수(PA)
  const [targetGames, setTargetGames] = useState<number>(130);
  const [targetPa, setTargetPa] = useState<number>(450);

  // 2. 타자(포수, 내/외야수) 공통 기본 타격 지표
  const [hitterWrcPlus, setHitterWrcPlus] = useState(DEFAULT_HITTER_STATS.wrcPlus);
  const [hitterOps, setHitterOps] = useState(DEFAULT_HITTER_STATS.ops);

  // 3. 포수 프리미엄 지표: [도루저지율(CS%), 블로킹(PB/9)]
  const [catcherCsRate, setCatcherCsRate] = useState(DEFAULT_CATCHER_PREMIUM.csRate);
  const [catcherPb9, setCatcherPb9] = useState(DEFAULT_CATCHER_PREMIUM.pb9);

  // 4. 내야수/외야수 프리미엄 지표: [RF9(수비범위), ISO(순수장타율)]
  const [fielderRf9, setFielderRf9] = useState(DEFAULT_FIELDER_PREMIUM.rf9);
  const [fielderIso, setFielderIso] = useState(DEFAULT_FIELDER_PREMIUM.iso);

  // 5. 투수 전용 파라미터: [이닝(IP), ERA, WHIP] (ERA, WHIP는 낮을수록 우수)
  const [pitcherInnings, setPitcherInnings] = useState(DEFAULT_PITCHER_STATS.innings);
  const [pitcherEra, setPitcherEra] = useState(DEFAULT_PITCHER_STATS.era);
  const [pitcherWhip, setPitcherWhip] = useState(DEFAULT_PITCHER_STATS.whip);
  
  const [report, setReport] = useState<string>("");
  const [loading, setLoading] = useState(false);

  // 로컬 소속 선수 변경 리스너
  useEffect(() => {
    const handleUpdate = () => {
      const updated = loadStoredPlayers();
      setStoredPlayers(updated);
    };
    window.addEventListener("kbo_players_updated", handleUpdate);
    return () => window.removeEventListener("kbo_players_updated", handleUpdate);
  }, []);

  const positionCategory = useMemo(() => {
    return classifyPosition(selectedPlayer?.position);
  }, [selectedPlayer?.position]);

  // 샘플 선수 여부 판별 (수동 입력 및 DB 격리 대상)
  const isSamplePlayer = useMemo(() => {
    if (!selectedPlayer) return false;
    return Boolean(
      (selectedPlayer as any).isSample ||
      selectedPlayer.id?.startsWith("sample-") ||
      selectedPlayer.name?.includes("샘플") ||
      selectedPlayer.name?.includes("가상") ||
      samplePlayers.some((sp) => sp.id === selectedPlayer.id)
    );
  }, [selectedPlayer, samplePlayers]);

  // 연봉 원(KRW) 단위 보정:
  // 1) 500억원 초과 비정상적인 값(과거 중복 10,000 곱셈 오류) 복원
  // 2) 500만 미만 숫자(만원 단위 입력)는 10,000을 곱해 원(KRW) 단위로 변환
  // 3) 500만 이상 숫자(이미 원 단위인 경우, 예: 손성빈 6,000만원 = 60,000,000)는 그대로 유지
  let rawSalary = selectedPlayer?.salaryCurrent || 0;
  while (rawSalary > 50000000000) {
    rawSalary = Math.round(rawSalary / 10000);
  }
  const currentSalaryWon = !selectedPlayer ? 0 : (rawSalary < 5000000 ? rawSalary * 10000 : rawSalary);

  // [기준 지표 연봉 수동 입력 및 동기화 상태]
  // 사용자가 직접 기준 연봉을 만원 단위로 수정할 수 있으며, 연도 변경 시 DB 연봉으로 재동기화됨
  const [manualBaselineSalaryText, setManualBaselineSalaryText] = useState<string>("");

  const manualBaselineSalaryWon = useMemo(() => {
    if (!manualBaselineSalaryText || manualBaselineSalaryText.trim() === "") return 0;
    return parsePlayerSalary(manualBaselineSalaryText);
  }, [manualBaselineSalaryText]);

  // [상태 관리]: 선택된 선수가 변경될 때 연도를 선택하기 전까지 모든 지표를 0으로 초기화
  useEffect(() => {
    if (!selectedPlayer) return;
    // 샘플 선수는 전용 지표 세팅 효과에서 관리하므로 일반 초기화 건너뜀
    if (isSamplePlayer) return;

    // [요구사항]: 연도를 선택하기 전까지는 기준 지표 및 비교 지표의 모든 값을 0으로 표시
    setBaselineYear(null);
    setComparisonYear(null);
    setManualBaselineSalaryText("");

    setTargetWar(0);
    setTargetGames(0);
    setTargetPa(0);
    setPitcherInnings(0);
    setPitcherEra(0);
    setPitcherWhip(0);
    setHitterWrcPlus(0);
    setHitterOps(0);
    setCatcherCsRate(0);
    setCatcherPb9(0);
    setFielderRf9(0);
    setFielderIso(0);

    // 선수 변경 시 기존 리포트 초기화
    setReport("");
  }, [selectedPlayer?.id, selectedPlayer?.name, selectedPlayer?.position, isSamplePlayer]);

  // [신규] 선택된 선수가 변경되었을 때 데이터베이스에서 해당 선수의 전체 시즌 레코드(playerId 포함) 및 Roster_History_DB 연봉 비동기 조회
  useEffect(() => {
    if (!selectedPlayer) {
      setPlayerDbRecords([]);
      setPlayerSalaryHistory({});
      return;
    }

    let isCancelled = false;

    const extractPid = (records?: DbRawPlayerRecord[]): string | undefined => {
      const pObjPid = (selectedPlayer as any)?.playerId ?? selectedPlayer.id;
      if (pObjPid && /^\d+$/.test(String(pObjPid).trim().replace(/\.0$/, ""))) {
        return String(pObjPid).trim().replace(/\.0$/, "");
      }
      if (records && records.length > 0) {
        for (const r of records) {
          const cand = getValue(r, ["playerId", "player_id", "선수ID", "ID", "id"]);
          if (cand !== undefined && cand !== null) {
            const s = String(cand).trim().replace(/\.0$/, "");
            if (/^\d+$/.test(s)) return s;
          }
        }
      }
      return undefined;
    };

    // 🚀 1. Profile_DB (선수명·playerId 및 2026년 연봉) + Roster_History_DB (playerId 기준 26년 이전 과거 연봉) 즉시 동기 바인딩
    const initialPid = extractPid();
    const syncDbHist = getPlayerSalaryHistoryFromDbSync(
      selectedPlayer.name,
      selectedPlayer.team,
      initialPid
    );
    const initialHistory: Record<number, number> = {
      ...syncDbHist.salaries
    };
    if (!initialHistory[2026] && selectedPlayer.salaryCurrent && selectedPlayer.salaryCurrent > 0) {
      initialHistory[2026] = parsePlayerSalary(selectedPlayer.salaryCurrent);
    }
    setPlayerSalaryHistory(initialHistory);

    const loadSalaryAndRecords = async () => {
      setIsBaselineLoading(true);
      try {
        let currentRecords = playerDbRecords.filter((r) => {
          const rName = (r.선수명 || r.이름 || r.name || "").trim();
          return rName === selectedPlayer.name;
        });

        // 선수의 DB 스탯 레코드가 아직 없으면 먼저 조회하여 고유 playerId 확보
        if (currentRecords.length === 0) {
          const res = await fetchPlayerFromDatabase(selectedPlayer.name, selectedPlayer.team);
          if (!isCancelled && res.success && res.records && res.records.length > 0) {
            currentRecords = res.records;
            setPlayerDbRecords(res.records);
          }
        }

        const resolvedPid = syncDbHist.playerId || extractPid(currentRecords);

        // 확보된 고유 playerId로 Profile_DB(2026 연봉) 및 Roster_History_DB(26년 이전 연봉) 조회
        const salHistory = await fetchPlayerSalaryHistory(selectedPlayer.name, selectedPlayer.team, resolvedPid);
        if (!isCancelled) {
          const mergedHistory: Record<number, number> = {
            ...syncDbHist.salaries,
            ...(salHistory || {})
          };
          if (!mergedHistory[2026] && selectedPlayer.salaryCurrent && selectedPlayer.salaryCurrent > 0) {
            mergedHistory[2026] = parsePlayerSalary(selectedPlayer.salaryCurrent);
          }
          setPlayerSalaryHistory(mergedHistory);
        }
      } catch (err) {
        console.warn(`[Simulator] '${selectedPlayer.name}' 데이터 및 연봉 이력 로드 실패:`, err);
      } finally {
        if (!isCancelled) setIsBaselineLoading(false);
      }
    };

    loadSalaryAndRecords();

    return () => {
      isCancelled = true;
    };
  }, [selectedPlayer?.id, selectedPlayer?.name, selectedPlayer?.team]);

  // [신규] 드롭다운에서 선택 가능한 연도 목록 도출 (DB 레코드 및 선수 과거 성적 기반)
  const availableYears = useMemo(() => {
    const yearsSet = new Set<number>();

    if (playerDbRecords && playerDbRecords.length > 0) {
      playerDbRecords.forEach((r) => {
        const yRaw = getValue(r, ["연도", "시즌", "year", "Year", "season"]);
        const y = typeof yRaw === "number" ? yRaw : parseInt(String(yRaw).replace(/[^0-9]/g, ""), 10);
        if (y && y >= 2015 && y <= 2026) {
          yearsSet.add(y);
        }
      });
    }

    if (selectedPlayer?.stats && selectedPlayer.stats.length > 0) {
      selectedPlayer.stats.forEach((s) => {
        if (s.year && s.year >= 2015 && s.year <= 2026) {
          yearsSet.add(s.year);
        }
      });
    }

    if (yearsSet.size === 0) {
      [2025, 2024, 2023, 2022].forEach((y) => yearsSet.add(y));
    } else {
      [2025, 2024].forEach((y) => yearsSet.add(y));
    }

    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [playerDbRecords, selectedPlayer?.stats]);

  // 사용 가능한 연도 목록이 갱신되었을 때 이미 선택된 baselineYear가 유효하지 않은 경우만 보정 (null 미선택 상태는 자동 선택하지 않음)
  useEffect(() => {
    if (baselineYear !== null && availableYears.length > 0 && !availableYears.includes(baselineYear)) {
      setBaselineYear(availableYears[0] ?? null);
      setManualBaselineSalaryText("");
    }
  }, [availableYears, baselineYear]);

  useEffect(() => {
    if (comparisonYear !== null && availableYears.length > 0 && !availableYears.includes(comparisonYear)) {
      setComparisonYear(availableYears[0] ?? null);
    }
  }, [availableYears, comparisonYear]);

  // [신규] 기준 지표 연도 선택 시 해당 시즌의 DB 성적 및 연봉 불러오기
  const handleSelectBaselineYear = (yr: number) => {
    setBaselineYear(yr);
    setManualBaselineSalaryText(""); // 연도 변경 시 이전 수기 입력값을 비워 DB 연봉이 즉시 자동 반영되도록 함
    setIsYearDropdownOpen(false);

    // 해당 선수의 차년도(yr + 1) 연봉 이력이 비어있다면 playerId로 즉시 DB 보강 조회
    if (selectedPlayer) {
      const targetSalYr = yr + 1;
      if (!playerSalaryHistory[targetSalYr]) {
        const recWithPid = playerDbRecords.find((r) => getValue(r, ["playerId", "player_id", "선수ID", "ID", "id"]) !== undefined);
        const rawPid = (selectedPlayer as any)?.playerId ?? (recWithPid ? getValue(recWithPid, ["playerId", "player_id", "선수ID", "ID", "id"]) : undefined);
        fetchPlayerSalaryHistory(selectedPlayer.name, selectedPlayer.team, rawPid)
          .then((salHistory) => {
            if (salHistory && Object.keys(salHistory).length > 0) {
              setPlayerSalaryHistory((prev) => ({ ...prev, ...salHistory }));
            }
          })
          .catch(() => {});
      }
    }
  };

  // [신규] 좌측 기준 지표 데이터 도출 (선택된 baselineYear 기준, 연도 선택 전까지는 0으로 표시)
  const baselineStats = useMemo(() => {
    if (!selectedPlayer) return null;

    // [요구사항]: 연도를 선택하기 전까지는 기준 지표의 모든 값을 0으로 반환
    if (!baselineYear) {
      return {
        year: null,
        salaryYear: null,
        war: 0,
        wrcPlus: 0,
        ops: 0,
        avg: 0,
        hr: 0,
        salaryWon: 0,
        dbSalaryWon: 0,
        csRate: 0,
        pb9: 0,
        rf9: 0,
        iso: 0,
        innings: 0,
        era: 0,
        whip: 0,
        wls: undefined,
        games: 0,
        pa: 0,
        hasDbRecord: false
      };
    }

    const merged = mergeRawRecordsForYear(playerDbRecords, baselineYear, selectedPlayer.name);
    const pStat = selectedPlayer.stats?.find((s) => s.year === baselineYear);

    // 1. WAR 추출
    let war = 0;
    if (merged) {
      war = extractWarFromObject(merged);
    } else if (pStat?.war !== undefined && pStat?.war !== null) {
      war = pStat.war;
    } else {
      war = 0;
    }

    // 2. OPS 추출
    let ops = 0;
    if (merged) {
      const mOps = extractOpsFromObject(merged);
      if (mOps !== undefined && mOps > 0) {
        ops = mOps;
      } else if (pStat?.ops) {
        ops = pStat.ops;
      }
    } else if (pStat?.ops) {
      ops = pStat.ops;
    }

    // 3. AVG 및 HR 보조 지표
    let avg = pStat?.avg ?? 0;
    let hr = pStat?.hr ?? 0;
    if (merged) {
      const mAvg = extractAvgFromObject(merged);
      if (mAvg !== undefined) avg = mAvg;
      const mHr = extractHrFromObject(merged);
      if (mHr !== undefined) hr = mHr;
    }

    // 4. wRC+ 추출 (DB 레코드 또는 OPS 기반 추정)
    let wrcPlus = 0;
    if (merged) {
      const rawWrc = getValue(merged, ["wRC+", "WRC+", "wrc+", "wRC", "WRC"]);
      if (rawWrc !== undefined && rawWrc !== null && rawWrc !== "" && rawWrc !== "-") {
        const parsedWrc = parseFloat(String(rawWrc));
        if (!isNaN(parsedWrc)) wrcPlus = Math.round(parsedWrc * 10) / 10;
      } else if (ops > 0) {
        wrcPlus = Math.round(((ops - 0.720) * 250 + 100) * 10) / 10;
      }
    } else if (ops > 0) {
      wrcPlus = Math.round(((ops - 0.720) * 250 + 100) * 10) / 10;
    }

    // 5. 해당 시즌 수령 연봉 (DB 연동 기준 연봉)
    // 💡 [핵심 규칙]: 기준 지표가 N년이면 기준 연봉은 무조건 1년 후(N+1년)의 확정 연봉만 매핑함
    // 만약 DB에 N+1년 연봉이 존재하지 않으면 0원을 반환하여 사용자가 수기로 입력할 수 있도록 공란으로 표시함
    const targetSalaryYear = baselineYear ? baselineYear + 1 : null;
    let salaryWon = 0;

    const extractSalaryForYear = (yr: number | null): number => {
      if (!yr) return 0;

      // 1순위: playerSalaryHistory 상태 (Profile_DB 2026년 연봉 + Roster_History_DB 26년 이전 연봉)
      if (playerSalaryHistory[yr] && playerSalaryHistory[yr] > 0) {
        return playerSalaryHistory[yr];
      }

      // 2순위: 동기식 DB 조회 (Profile_DB에서 선수명·playerId 확인 후 Roster_History_DB에서 과거 연봉 확인)
      if (selectedPlayer) {
        const rawPid = (selectedPlayer as any)?.playerId ?? selectedPlayer.id;
        const syncDb = getPlayerSalaryHistoryFromDbSync(selectedPlayer.name, selectedPlayer.team, rawPid);
        if (syncDb.salaries[yr] && syncDb.salaries[yr] > 0) {
          return syncDb.salaries[yr];
        }
      }

      // 3순위: 찾으려는 기준 연봉 연도(yr)가 정확히 2026년(기준 지표 2025년 선택 시)일 때만 Profile_DB의 현재 연봉(salaryCurrent) 연동
      if (yr === 2026 && selectedPlayer) {
        const pSal = selectedPlayer.salaryCurrent ?? (selectedPlayer as any).salary;
        if (pSal && pSal > 0) {
          return parsePlayerSalary(pSal);
        }
      }

      // 그 외의 경우(DB에 해당 연도 연봉이 없는 경우) 2026년 연봉이나 타 연도 연봉을 끌어오지 않고 0(공란) 반환
      return 0;
    };

    if (targetSalaryYear) {
      salaryWon = extractSalaryForYear(targetSalaryYear);
    }

    // 6. 포수 전용 지표 (CS%, PB/9)
    let csRate = 0;
    let pb9 = 0;
    if (merged) {
      const rawCs = extractCsFromObject(merged) ?? getValue(merged, ["CS%", "cs%", "도루저지율"]);
      if (rawCs !== undefined) {
        const parsedCs = parsePlayerCsPercent(rawCs);
        if (parsedCs !== undefined) csRate = parsedCs;
      }
      const rawPb = getValue(merged, ["PB/9", "Pass/9", "PASS/9", "BLK/9", "PB", "폭투포일"]);
      if (rawPb !== undefined && rawPb !== "" && rawPb !== "-") {
        const parsedPb = parseFloat(String(rawPb));
        if (!isNaN(parsedPb)) pb9 = parsedPb;
      }
    }

    // 7. 내/외야수 전용 지표 (RF9, ISO)
    let rf9 = 0;
    let iso = 0;
    if (merged) {
      const rawRf9 = getValue(merged, ["RF9", "rf9", "Rf9", "RF/9"]);
      if (rawRf9 !== undefined && rawRf9 !== "" && rawRf9 !== "-") {
        const parsedRf9 = parseFloat(String(rawRf9));
        if (!isNaN(parsedRf9)) rf9 = parsedRf9;
      }
      const rawIso = getValue(merged, ["ISOP", "ISO", "iso", "Iso"]);
      if (rawIso !== undefined && rawIso !== "" && rawIso !== "-") {
        const parsedIso = parseFloat(String(rawIso));
        if (!isNaN(parsedIso)) iso = parsedIso;
      } else if (ops && avg) {
        iso = Math.max(0, parseFloat((ops - avg - 0.08).toFixed(3)));
      }
    } else if (ops && avg) {
      iso = Math.max(0, parseFloat((ops - avg - 0.08).toFixed(3)));
    }

    // 8. 투수 전용 지표 (이닝, ERA, WHIP, 승패)
    let innings = 0;
    let era = 0;
    let whip = 0;
    let wls: string | undefined = undefined;
   if (merged) {
      const rawIp = getValue(merged, ["IP", "투수이닝", "투구이닝", "이닝", "innings"]);
      if (rawIp !== undefined && rawIp !== null && rawIp !== "" && rawIp !== "-") {
        const parsedIp = parsePitcherIpPrecise(rawIp);
        if (parsedIp > 0) innings = Math.round(parsedIp);
      }
      const mEra = extractEraFromObject(merged);
      if (mEra !== undefined) era = mEra;
      const mWhip = extractWhipFromObject(merged);
      if (mWhip !== undefined) whip = mWhip;
      const rawWls = getValue(merged, ["승패", "W-L", "W/L", "성적", "기록", "wls"]);
      if (rawWls) wls = String(rawWls);
    } else if (pStat) {
      if (typeof pStat.era === "number") era = pStat.era;
      if (typeof pStat.whip === "number") whip = pStat.whip;
      if (pStat.wls) wls = pStat.wls;
    }

    const rawG = merged ? getValue(merged, ["G", "경기", "경기수", "g", "games"]) : undefined;
    let games: number | undefined = undefined;
    if (rawG !== undefined && rawG !== null && rawG !== "" && rawG !== "-") {
      const parsedG = parseFloat(String(rawG));
      if (!isNaN(parsedG)) games = Math.round(parsedG);
    } else if ((pStat as any)?.games !== undefined && (pStat as any)?.games !== null) {
      games = Number((pStat as any).games);
    }

    const rawPa = merged ? getValue(merged, ["PA", "타석", "pa"]) : undefined;
    let pa: number | undefined = undefined;
    if (rawPa !== undefined && rawPa !== null && rawPa !== "" && rawPa !== "-") {
      const parsedPa = parseFloat(String(rawPa));
      if (!isNaN(parsedPa)) pa = Math.round(parsedPa);
    } else if ((pStat as any)?.pa !== undefined && (pStat as any)?.pa !== null) {
      pa = Number((pStat as any).pa);
    }

    return {
      year: baselineYear,
      salaryYear: targetSalaryYear,
      war: Number(war.toFixed(2)),
      wrcPlus,
      ops: Number(ops.toFixed(3)),
      avg: avg !== undefined ? Number(avg.toFixed(3)) : undefined,
      hr: hr !== undefined ? Number(hr) : undefined,
      salaryWon,
      dbSalaryWon: salaryWon,
      csRate: Number(csRate.toFixed(1)),
      pb9: Number(pb9.toFixed(2)),
      rf9: Number(rf9.toFixed(2)),
      iso: Number(iso.toFixed(3)),
      innings: Number(innings),
      era: Number(era.toFixed(2)),
      whip: Number(whip.toFixed(2)),
      wls,
      games: games ?? 130,
      pa: pa ?? 450,
      hasDbRecord: Boolean(merged)
    };
  }, [baselineYear, selectedPlayer, playerDbRecords, playerSalaryHistory]);

  // 최종 기준 연봉(원 단위): DB 연봉 최우선 반영 및 없을 때만 수기 입력 반영
  const effectiveBaselineSalaryWon = useMemo(() => {
    if (isSamplePlayer) return manualBaselineSalaryWon;

    // 1. Roster_History_DB 기반의 DB 연봉(dbSalaryWon)이 존재할 때 최우선 적용
    if (baselineStats?.dbSalaryWon && baselineStats.dbSalaryWon > 0) {
      // 사용자가 DB값과 다른 금액을 수기로 입력한 경우(isOverridden)에만 수기 연봉 허용
      const dbManwon = Math.round(baselineStats.dbSalaryWon / 10000);
      if (manualBaselineSalaryWon > 0 && manualBaselineSalaryText && manualBaselineSalaryText.trim() !== String(dbManwon)) {
        return manualBaselineSalaryWon;
      }
      return baselineStats.dbSalaryWon;
    }

    // 2. 데이터베이스에 연봉 정보가 없거나 0일 경우에만 수기 입력 텍스트(manualBaselineSalaryText) 적용
    return manualBaselineSalaryWon > 0 ? manualBaselineSalaryWon : 0;
  }, [isSamplePlayer, baselineStats?.dbSalaryWon, manualBaselineSalaryWon, manualBaselineSalaryText]);

  // 샘플 선수 선택 시 기존 지표 불러오기 및 기본값 세팅
  useEffect(() => {
    if (!selectedPlayer || !isSamplePlayer) return;

    const sampleBase = (selectedPlayer as any).sampleBaseline;
    const pStat = selectedPlayer.stats?.[0];
    const cat = classifyPosition(selectedPlayer.position);
    const isCatcher = cat === 'CATCHER';
    const isFielder = cat === 'FIELDER';
    const isPitcher = cat === 'PITCHER';

    const defaultWar = typeof sampleBase?.war === "number"
      ? sampleBase.war
      : (typeof pStat?.war === "number" ? pStat.war : 2.8);
    const defaultOps = typeof sampleBase?.ops === "number"
      ? sampleBase.ops
      : (typeof pStat?.ops === "number" ? pStat.ops : 0.780);
    const defaultWrc = typeof sampleBase?.wrcPlus === "number"
      ? sampleBase.wrcPlus
      : Math.round(((defaultOps - 0.720) * 250 + 100) * 10) / 10;

    // 포수일 때만 CS% 및 PB/9 유효값 파싱, 외야수/내야수일 때는 0 세팅
    const defaultCs = isCatcher
      ? (typeof sampleBase?.csRate === "number"
          ? sampleBase.csRate
          : (typeof (pStat as any)?.["CS%"] === "number"
              ? (pStat as any)["CS%"]
              : (typeof (pStat as any)?.["도루저지율"] === "number"
                  ? (pStat as any)["도루저지율"]
                  : (typeof (selectedPlayer as any)?.csRate === "number"
                      ? (selectedPlayer as any).csRate
                      : 30.0))))
      : 0;

    const defaultPb = isCatcher
      ? (typeof sampleBase?.pb9 === "number"
          ? sampleBase.pb9
          : (typeof (pStat as any)?.["PB/9"] === "number"
              ? (pStat as any)["PB/9"]
              : (typeof (pStat as any)?.["BLK/9"] === "number"
                  ? (pStat as any)["BLK/9"]
                  : (typeof (pStat as any)?.["블로킹"] === "number"
                      ? (pStat as any)["블로킹"]
                      : (typeof (selectedPlayer as any)?.pb9 === "number"
                          ? (selectedPlayer as any).pb9
                          : 0.38)))))
      : 0;

    const defaultInnings = isPitcher
      ? (typeof sampleBase?.innings === "number"
          ? sampleBase.innings
          : (typeof (selectedPlayer as any)?.innings === "number"
              ? (selectedPlayer as any).innings
              : DEFAULT_PITCHER_STATS.innings))
      : DEFAULT_PITCHER_STATS.innings;

    const defaultEra = isPitcher
      ? (typeof sampleBase?.era === "number"
          ? sampleBase.era
          : (typeof pStat?.era === "number" ? pStat.era : DEFAULT_PITCHER_STATS.era))
      : DEFAULT_PITCHER_STATS.era;

    const defaultWhip = isPitcher
      ? (typeof sampleBase?.whip === "number"
          ? sampleBase.whip
          : (typeof pStat?.whip === "number" ? pStat.whip : DEFAULT_PITCHER_STATS.whip))
      : DEFAULT_PITCHER_STATS.whip;

    const defaultGames = typeof sampleBase?.games === "number"
      ? sampleBase.games
      : (typeof (pStat as any)?.games === "number"
          ? (pStat as any).games
          : (typeof (pStat as any)?.["G"] === "number"
              ? (pStat as any)["G"]
              : (typeof (pStat as any)?.["경기"] === "number"
                  ? (pStat as any)["경기"]
                  : 130)));

    const defaultPa = typeof sampleBase?.pa === "number"
      ? sampleBase.pa
      : (typeof (pStat as any)?.pa === "number"
          ? (pStat as any).pa
          : (typeof (pStat as any)?.["PA"] === "number"
              ? (pStat as any)["PA"]
              : (typeof (pStat as any)?.["타석"] === "number"
                  ? (pStat as any)["타석"]
                  : 450)));

    setSampleBaselineGames(defaultGames);
    setSampleBaselinePa(defaultPa);
    setSampleBaselineWar(defaultWar);
    setSampleBaselineOps(defaultOps);
    setSampleBaselineWrcPlus(defaultWrc);
    setSampleBaselineCsRate(defaultCs);
    setSampleBaselinePb9(defaultPb);
    setSampleBaselineRf9(typeof sampleBase?.rf9 === "number" ? sampleBase.rf9 : 3.90);
    setSampleBaselineIso(typeof sampleBase?.iso === "number" ? sampleBase.iso : 0.160);
    setSampleBaselineInnings(defaultInnings);
    setSampleBaselineEra(defaultEra);
    setSampleBaselineWhip(defaultWhip);

    const sampleComp = (selectedPlayer as any).sampleComparison;
    if (sampleComp) {
      if (typeof sampleComp.war === "number") setTargetWar(sampleComp.war);
      if (typeof sampleComp.games === "number") setTargetGames(sampleComp.games);
      else setTargetGames(defaultGames);
      if (typeof sampleComp.pa === "number") setTargetPa(sampleComp.pa);
      else setTargetPa(defaultPa);
      if (typeof sampleComp.wrcPlus === "number") setHitterWrcPlus(sampleComp.wrcPlus);
      if (typeof sampleComp.ops === "number") setHitterOps(sampleComp.ops);
      if (isCatcher) {
        if (typeof sampleComp.csRate === "number") setCatcherCsRate(sampleComp.csRate);
        else setCatcherCsRate(defaultCs);
        if (typeof sampleComp.pb9 === "number") setCatcherPb9(sampleComp.pb9);
        else setCatcherPb9(defaultPb);
      }
      if (isFielder) {
        if (typeof sampleComp.rf9 === "number") setFielderRf9(sampleComp.rf9);
        if (typeof sampleComp.iso === "number") setFielderIso(sampleComp.iso);
      }
      if (isPitcher) {
        if (typeof sampleComp.innings === "number") setPitcherInnings(sampleComp.innings);
        else setPitcherInnings(defaultInnings);
        if (typeof sampleComp.era === "number") setPitcherEra(sampleComp.era);
        else setPitcherEra(defaultEra);
        if (typeof sampleComp.whip === "number") setPitcherWhip(sampleComp.whip);
        else setPitcherWhip(defaultWhip);
      }
    } else {
      setTargetGames(defaultGames);
      setTargetPa(defaultPa);
      if (isCatcher) {
        setCatcherCsRate(defaultCs);
        setCatcherPb9(defaultPb);
      }
      if (isPitcher) {
        setPitcherInnings(defaultInnings);
        setPitcherEra(defaultEra);
        setPitcherWhip(defaultWhip);
      }
    }
  }, [selectedPlayer?.id, isSamplePlayer, selectedPlayer]);

  // [신규] 일반 선수의 경우 기준 지표(DB)가 로드되거나 변경될 때 games와 pa 값을 세팅 (없으면 기본값 G: 130, PA: 450)
  useEffect(() => {
    if (!selectedPlayer || isSamplePlayer) return;

    if (baselineYear && baselineStats) {
      const dbG = baselineStats.games ?? 130;
      const dbPa = baselineStats.pa ?? 450;
      setSampleBaselineGames(dbG);
      setSampleBaselinePa(dbPa);
      if (!comparisonYear || targetGames === 0) {
        setTargetGames(dbG);
      }
      if (!comparisonYear || targetPa === 0) {
        setTargetPa(dbPa);
      }
    }
  }, [selectedPlayer?.id, baselineYear, comparisonYear, baselineStats, isSamplePlayer]);

  // [신규] 유효 기준 지표: 일반 선수는 baselineStats, 샘플 선수는 수동 입력된 sampleBaseline 지표 사용
  // 기준 연봉은 사용자가 직접 수정한 값(effectiveBaselineSalaryWon)이 최우선 반영됨
  const effectiveBaselineStats = useMemo(() => {
    if (isSamplePlayer) {
      return {
        year: 2025,
        war: sampleBaselineWar,
        wrcPlus: sampleBaselineWrcPlus,
        ops: sampleBaselineOps,
        avg: selectedPlayer?.stats?.[0]?.avg ?? 0.285,
        hr: selectedPlayer?.stats?.[0]?.hr ?? 15,
        salaryWon: effectiveBaselineSalaryWon,
        csRate: sampleBaselineCsRate,
        pb9: sampleBaselinePb9,
        rf9: sampleBaselineRf9,
        iso: sampleBaselineIso,
        innings: sampleBaselineInnings,
        era: sampleBaselineEra,
        whip: sampleBaselineWhip,
        games: sampleBaselineGames,
        pa: sampleBaselinePa,
        hasDbRecord: false,
      };
    }
    if (!baselineStats) return null;
    return {
      ...baselineStats,
      salaryWon: effectiveBaselineSalaryWon,
    };
  }, [
    isSamplePlayer,
    sampleBaselineWar,
    sampleBaselineGames,
    sampleBaselinePa,
    sampleBaselineWrcPlus,
    sampleBaselineOps,
    sampleBaselineCsRate,
    sampleBaselinePb9,
    sampleBaselineRf9,
    sampleBaselineIso,
    sampleBaselineInnings,
    sampleBaselineEra,
    sampleBaselineWhip,
    selectedPlayer,
    effectiveBaselineSalaryWon,
    baselineStats,
  ]);

  // [요구사항 1]: 기준 연봉은 오직 수기로만 작성 (DB 연봉 자동 불러오기 비활성화)
  // 샘플 선수의 경우 생성 모달에서 입력된 연봉이 있는 경우에만 초기값으로 세팅
  useEffect(() => {
    if (!selectedPlayer) {
      setManualBaselineSalaryText("");
      return;
    }

    if (isSamplePlayer) {
      const sal = (selectedPlayer as any).sampleBaseline?.salaryWon || selectedPlayer.salaryCurrent || 0;
      if (sal > 0) {
        const manwon = parsePlayerSalaryToManwon(sal);
        setManualBaselineSalaryText(manwon > 0 ? String(manwon) : "");
      }
    }
  }, [selectedPlayer?.id, isSamplePlayer]);

  // [신규] 비교 지표 연도 선택 시 해당 시즌의 DB 성적 불러와 비교 슬라이더에 세팅
  const handleSelectComparisonYear = (yr: number) => {
    setComparisonYear(yr);
    setIsCompYearDropdownOpen(false);

    if (!selectedPlayer) return;

    const merged = mergeRawRecordsForYear(playerDbRecords, yr, selectedPlayer.name);
    const pStat = selectedPlayer.stats?.find((s) => s.year === yr);

    let war = 0;
    if (merged) {
      war = extractWarFromObject(merged);
    } else if (pStat?.war !== undefined && pStat?.war !== null) {
      war = pStat.war;
    } else {
      war = 0;
    }

    let ops = 0;
    if (merged) {
      const mOps = extractOpsFromObject(merged);
      if (mOps !== undefined && mOps > 0) ops = mOps;
      else if (pStat?.ops) ops = pStat.ops;
    } else if (pStat?.ops) {
      ops = pStat.ops;
    }

    let wrcPlus = 0;
    if (merged) {
      const rawWrc = getValue(merged, ["wRC+", "WRC+", "wrc+", "wRC", "WRC"]);
      if (rawWrc !== undefined && rawWrc !== null && rawWrc !== "" && rawWrc !== "-") {
        const parsedWrc = parseFloat(String(rawWrc));
        if (!isNaN(parsedWrc)) wrcPlus = Math.round(parsedWrc * 10) / 10;
      } else if (ops > 0) {
        wrcPlus = Math.round(((ops - 0.720) * 250 + 100) * 10) / 10;
      }
    } else if (ops > 0) {
      wrcPlus = Math.round(((ops - 0.720) * 250 + 100) * 10) / 10;
    }

    let csRate = 0;
    let pb9 = 0;
    if (merged) {
      const rawCs = extractCsFromObject(merged) ?? getValue(merged, ["CS%", "cs%", "도루저지율"]);
      if (rawCs !== undefined) {
        const parsedCs = parsePlayerCsPercent(rawCs);
        if (parsedCs !== undefined) csRate = parsedCs;
      }
      const rawPb = getValue(merged, ["PB/9", "Pass/9", "PASS/9", "BLK/9", "PB", "폭투포일"]);
      if (rawPb !== undefined && rawPb !== "" && rawPb !== "-") {
        const parsedPb = parseFloat(String(rawPb));
        if (!isNaN(parsedPb)) pb9 = parsedPb;
      }
    }

    let rf9 = 0;
    let iso = 0;
    if (merged) {
      const rawRf9 = getValue(merged, ["RF9", "rf9", "Rf9", "RF/9"]);
      if (rawRf9 !== undefined && rawRf9 !== "" && rawRf9 !== "-") {
        const parsedRf9 = parseFloat(String(rawRf9));
        if (!isNaN(parsedRf9)) rf9 = parsedRf9;
      }
      const rawIso = getValue(merged, ["ISOP", "ISO", "iso", "Iso"]);
      if (rawIso !== undefined && rawIso !== "" && rawIso !== "-") {
        const parsedIso = parseFloat(String(rawIso));
        if (!isNaN(parsedIso)) iso = parsedIso;
      } else if (ops && pStat?.avg) {
        iso = Math.max(0, parseFloat((ops - pStat.avg - 0.08).toFixed(3)));
      }
    }

    setTargetWar(Number(war.toFixed(2)));
    if (positionCategory === 'PITCHER') {
      let innings = 0;
      let era = 0;
      let whip = 0;
      if (merged) {
        const rawIp = getValue(merged, ["IP", "투수이닝", "투구이닝", "이닝", "innings"]);
        if (rawIp !== undefined && rawIp !== null && rawIp !== "" && rawIp !== "-") {
          const parsedIp = parsePitcherIpPrecise(rawIp);
          if (parsedIp > 0) innings = Math.round(parsedIp);
        }
        const mEra = extractEraFromObject(merged);
        if (mEra !== undefined) era = mEra;
        const mWhip = extractWhipFromObject(merged);
        if (mWhip !== undefined) whip = mWhip;
      } else if (pStat) {
        if (typeof pStat.era === "number") era = pStat.era;
        if (typeof pStat.whip === "number") whip = pStat.whip;
      }
      setPitcherInnings(innings);
      setPitcherEra(era);
      setPitcherWhip(whip);
    } else {
      setHitterWrcPlus(wrcPlus);
      setHitterOps(Number(ops.toFixed(3)));
      if (positionCategory === 'CATCHER') {
        setCatcherCsRate(Number(csRate.toFixed(1)));
        setCatcherPb9(Number(pb9.toFixed(2)));
      } else {
        setFielderRf9(Number(rf9.toFixed(2)));
        setFielderIso(Number(iso.toFixed(3)));
      }
    }

    const rawG = merged ? getValue(merged, ["G", "경기", "경기수", "g", "games"]) : undefined;
    let compGames = 130;
    if (rawG !== undefined && rawG !== null && rawG !== "" && rawG !== "-") {
      const parsedG = parseFloat(String(rawG));
      if (!isNaN(parsedG)) compGames = Math.round(parsedG);
    } else if ((pStat as any)?.games !== undefined && (pStat as any)?.games !== null) {
      compGames = Number((pStat as any).games);
    }
    setTargetGames(compGames);

    if (positionCategory !== 'PITCHER') {
      const rawPa = merged ? getValue(merged, ["PA", "타석", "pa"]) : undefined;
      let compPa = 450;
      if (rawPa !== undefined && rawPa !== null && rawPa !== "" && rawPa !== "-") {
        const parsedPa = parseFloat(String(rawPa));
        if (!isNaN(parsedPa)) compPa = Math.round(parsedPa);
      } else if ((pStat as any)?.pa !== undefined && (pStat as any)?.pa !== null) {
        compPa = Number((pStat as any).pa);
      }
      setTargetPa(compPa);
    }
  };

  // [신규] 샘플 선수의 기준 지표 및 비교 지표 데이터베이스(Sample_Player_DB) 저장 핸들러
  const handleSaveSampleStatsToDatabase = async () => {
    if (!selectedPlayer || !isSamplePlayer) return;

    const cat = classifyPosition(selectedPlayer.position);
    const isCatcher = cat === 'CATCHER';
    const isFielder = cat === 'FIELDER';
    const isPitcher = cat === 'PITCHER';

    // [중복 저장 방지 1]: 현재 저장하려는 전체 지표 스냅샷 생성
    const currentSnapshot = JSON.stringify({
      id: selectedPlayer.id,
      name: selectedPlayer.name,
      team: selectedPlayer.team,
      cat,
      sampleBaselineWar,
      sampleBaselineWrcPlus: isPitcher ? null : sampleBaselineWrcPlus,
      sampleBaselineOps: isPitcher ? null : sampleBaselineOps,
      sampleBaselineCsRate: isCatcher ? sampleBaselineCsRate : null,
      sampleBaselinePb9: isCatcher ? sampleBaselinePb9 : null,
      sampleBaselineRf9: isFielder ? sampleBaselineRf9 : null,
      sampleBaselineIso: isFielder ? sampleBaselineIso : null,
      targetWar,
      hitterWrcPlus: !isPitcher ? hitterWrcPlus : null,
      hitterOps: !isPitcher ? hitterOps : null,
      catcherCsRate: isCatcher ? catcherCsRate : null,
      catcherPb9: isCatcher ? catcherPb9 : null,
      fielderRf9: isFielder ? fielderRf9 : null,
      fielderIso: isFielder ? fielderIso : null,
      pitcherInnings: isPitcher ? pitcherInnings : null,
      pitcherEra: isPitcher ? pitcherEra : null,
      pitcherWhip: isPitcher ? pitcherWhip : null,
    });

    // 이미 저장된 지표와 완전히 동일한 상태에서 다시 [데이터 저장] 버튼을 누른 경우 중복 저장 차단
    if (lastSavedSnapshotRef.current === currentSnapshot) {
      setSearchNotice({
        type: "info",
        message: `ℹ️ '${selectedPlayer.name}' 선수의 최신 지표가 이미 데이터베이스에 저장되어 있습니다. (변경된 지표 없음)`
      });
      return;
    }

    setIsSavingSample(true);

    try {
      const updatedStats = [
        {
          year: 2025,
          war: sampleBaselineWar,
          salary: selectedPlayer.salaryCurrent,
          games: sampleBaselineGames,
          pa: isPitcher ? undefined : sampleBaselinePa,
          G: sampleBaselineGames,
          PA: isPitcher ? undefined : sampleBaselinePa,
          ops: isPitcher ? undefined : sampleBaselineOps,
          avg: isPitcher ? undefined : (selectedPlayer.stats?.[0]?.avg ?? 0.285),
          hr: isPitcher ? undefined : (selectedPlayer.stats?.[0]?.hr ?? 15),
          era: isPitcher ? sampleBaselineEra : undefined,
          whip: isPitcher ? sampleBaselineWhip : undefined,
          wls: isPitcher ? "10승 6패" : undefined,
          "CS%": isCatcher ? sampleBaselineCsRate : undefined,
          "PB/9": isCatcher ? sampleBaselinePb9 : undefined,
          "BLK/9": isCatcher ? sampleBaselinePb9 : undefined,
          "도루저지율": isCatcher ? sampleBaselineCsRate : undefined,
          "블로킹": isCatcher ? sampleBaselinePb9 : undefined,
          "RF9": isFielder ? sampleBaselineRf9 : undefined,
          "ISO": isFielder ? sampleBaselineIso : undefined,
        }
      ];

      const updatedPlayer: Player = {
        ...selectedPlayer,
        stats: updatedStats,
      };

      (updatedPlayer as any).isSample = true;
      (updatedPlayer as any).csRate = isCatcher ? sampleBaselineCsRate : undefined;
      (updatedPlayer as any).pb9 = isCatcher ? sampleBaselinePb9 : undefined;
      (updatedPlayer as any).sampleBaseline = {
        war: sampleBaselineWar,
        games: sampleBaselineGames,
        pa: isPitcher ? undefined : sampleBaselinePa,
        wrcPlus: isPitcher ? undefined : sampleBaselineWrcPlus,
        ops: isPitcher ? undefined : sampleBaselineOps,
        csRate: isCatcher ? sampleBaselineCsRate : undefined,
        pb9: isCatcher ? sampleBaselinePb9 : undefined,
        rf9: isFielder ? sampleBaselineRf9 : undefined,
        iso: isFielder ? sampleBaselineIso : undefined,
        innings: isPitcher ? sampleBaselineInnings : undefined,
        era: isPitcher ? sampleBaselineEra : undefined,
        whip: isPitcher ? sampleBaselineWhip : undefined,
      };
      (updatedPlayer as any).sampleComparison = {
        war: targetWar,
        games: targetGames,
        pa: isPitcher ? undefined : targetPa,
        wrcPlus: isPitcher ? undefined : hitterWrcPlus,
        ops: isPitcher ? undefined : hitterOps,
        csRate: isCatcher ? catcherCsRate : undefined,
        pb9: isCatcher ? catcherPb9 : undefined,
        rf9: isFielder ? fielderRf9 : undefined,
        iso: isFielder ? fielderIso : undefined,
        innings: isPitcher ? pitcherInnings : undefined,
        era: isPitcher ? pitcherEra : undefined,
        whip: isPitcher ? pitcherWhip : undefined,
      };

      // 1) Update local storage samplePlayers
      const currentSampleList = loadSamplePlayers();
      const existingIdx = currentSampleList.findIndex((p) => p.id === updatedPlayer.id);
      let updatedSampleList: Player[];
      if (existingIdx >= 0) {
        updatedSampleList = [...currentSampleList];
        updatedSampleList[existingIdx] = updatedPlayer;
      } else {
        updatedSampleList = [updatedPlayer, ...currentSampleList];
      }
      saveSamplePlayersToStorage(updatedSampleList);
      setSamplePlayers(updatedSampleList);
      setSelectedPlayer(updatedPlayer);

      // 2) Save to Google Sheets DB (Sample_Player_DB)
      // 포지션별 지표에 해당하는 내용만 엄격히 선별하여 단일 키로 전송 (외야수/내야수 저장 시 CS% 등 불필요 지표 완전 제외)
      const payload: Record<string, any> = {
        sheetName: "Sample_Player_DB",
        targetSheet: "Sample_Player_DB",
        sheet: "Sample_Player_DB",
        type: "sample_player",
        action: "save_sample",
        isSample: true,
        id: updatedPlayer.id,
        ID: updatedPlayer.id,
        선수명: updatedPlayer.name,
        name: updatedPlayer.name,
        소속구단: updatedPlayer.team,
        team: updatedPlayer.team,
        포지션: updatedPlayer.position,
        position: updatedPlayer.position,
        나이: updatedPlayer.age,
        age: updatedPlayer.age,
        현재연봉: updatedPlayer.salaryCurrent,
        "현재 연봉": updatedPlayer.salaryCurrent,
        salary: updatedPlayer.salaryCurrent,
        salaryCurrent: updatedPlayer.salaryCurrent,
        입단연도: updatedPlayer.draftYear,
        draftYear: updatedPlayer.draftYear,
        "1군등록일수": updatedPlayer.serviceTime,
        serviceTime: updatedPlayer.serviceTime,
      };

      if (isCatcher) {
        // 포수 전용: WAR, wRC+, OPS, 도루저지율(CS%), 블로킹 지표(PB/9)만 저장 (RF9, ISO 절대 저장 안함)
        payload["기준_WAR"] = sampleBaselineWar;
        payload["기준 WAR"] = sampleBaselineWar;
        payload["WAR"] = sampleBaselineWar;

        // wRC+ 포수 기준 지표 완벽 매핑
        payload["기준_wRC+"] = sampleBaselineWrcPlus;
        payload["기준 wRC+"] = sampleBaselineWrcPlus;
        payload["기준wRC+"] = sampleBaselineWrcPlus;
        payload["기준_wRC"] = sampleBaselineWrcPlus;
        payload["기준 wRC"] = sampleBaselineWrcPlus;
        payload["기준wRC"] = sampleBaselineWrcPlus;
        payload["wRC+"] = sampleBaselineWrcPlus;
        payload["wRC"] = sampleBaselineWrcPlus;
        payload["WRC+"] = sampleBaselineWrcPlus;
        payload["WRC"] = sampleBaselineWrcPlus;
        payload["wrc+"] = sampleBaselineWrcPlus;
        payload["wrc"] = sampleBaselineWrcPlus;
        payload["wrcPlus"] = sampleBaselineWrcPlus;
        payload["wRCPlus"] = sampleBaselineWrcPlus;
        payload["기준_wRCplus"] = sampleBaselineWrcPlus;
        payload["기준 wRCplus"] = sampleBaselineWrcPlus;

        payload["기준_OPS"] = sampleBaselineOps;
        payload["기준 OPS"] = sampleBaselineOps;
        payload["OPS"] = sampleBaselineOps;

        payload["기준_도루저지율"] = sampleBaselineCsRate;
        payload["기준 도루저지율"] = sampleBaselineCsRate;
        payload["기준도루저지율"] = sampleBaselineCsRate;
        payload["기준_도루저지율(CS%)"] = sampleBaselineCsRate;
        payload["기준 도루저지율(CS%)"] = sampleBaselineCsRate;
        payload["기준_CS%"] = sampleBaselineCsRate;
        payload["기준 CS%"] = sampleBaselineCsRate;
        payload["도루저지율"] = sampleBaselineCsRate;
        payload["CS%"] = sampleBaselineCsRate;
        payload["csRate"] = sampleBaselineCsRate;

        payload["기준_블로킹 지표"] = sampleBaselinePb9;
        payload["기준 블로킹 지표"] = sampleBaselinePb9;
        payload["기준_블로킹지표"] = sampleBaselinePb9;
        payload["기준블로킹지표"] = sampleBaselinePb9;
        payload["기준_블로킹"] = sampleBaselinePb9;
        payload["기준 블로킹"] = sampleBaselinePb9;
        payload["기준_블로킹(PB/9)"] = sampleBaselinePb9;
        payload["기준 블로킹(PB/9)"] = sampleBaselinePb9;
        payload["기준_PB/9"] = sampleBaselinePb9;
        payload["기준 PB/9"] = sampleBaselinePb9;
        payload["블로킹 지표"] = sampleBaselinePb9;
        payload["PB/9"] = sampleBaselinePb9;
        payload["pb9"] = sampleBaselinePb9;

        // 비교 지표 (포수)
        payload["비교_WAR"] = targetWar;
        payload["비교 WAR"] = targetWar;
        payload["목표_WAR"] = targetWar;

        // wRC+ 포수 비교 지표 완벽 매핑
        payload["비교_wRC+"] = hitterWrcPlus;
        payload["비교 wRC+"] = hitterWrcPlus;
        payload["비교wRC+"] = hitterWrcPlus;
        payload["비교_wRC"] = hitterWrcPlus;
        payload["비교 wRC"] = hitterWrcPlus;
        payload["비교wRC"] = hitterWrcPlus;
        payload["목표_wRC+"] = hitterWrcPlus;
        payload["목표 wRC+"] = hitterWrcPlus;
        payload["목표wRC+"] = hitterWrcPlus;
        payload["목표_wRC"] = hitterWrcPlus;
        payload["목표 wRC"] = hitterWrcPlus;
        payload["목표wRC"] = hitterWrcPlus;
        payload["비교_wRCplus"] = hitterWrcPlus;
        payload["비교 wRCplus"] = hitterWrcPlus;
        payload["비교_wrc+"] = hitterWrcPlus;
        payload["목표_wrc+"] = hitterWrcPlus;

        payload["비교_OPS"] = hitterOps;
        payload["비교 OPS"] = hitterOps;
        payload["목표_OPS"] = hitterOps;

        payload["비교_도루저지율"] = catcherCsRate;
        payload["비교 도루저지율"] = catcherCsRate;
        payload["비교_CS%"] = catcherCsRate;
        payload["비교 CS%"] = catcherCsRate;
        payload["목표_도루저지율"] = catcherCsRate;

        payload["비교_블로킹 지표"] = catcherPb9;
        payload["비교 블로킹 지표"] = catcherPb9;
        payload["비교_PB/9"] = catcherPb9;
        payload["비교 PB/9"] = catcherPb9;
        payload["목표_블로킹 지표"] = catcherPb9;
      } else if (isFielder) {
        // 외야수 / 내야수: WAR, wRC+, OPS, RF9, ISO만 저장 (도루저지율 CS%, 블로킹 지표 PB/9 절대 포함 금지!)
        payload["기준_WAR"] = sampleBaselineWar;
        payload["기준 WAR"] = sampleBaselineWar;
        payload["WAR"] = sampleBaselineWar;

        // wRC+ 내야수/외야수 기준 지표 완벽 매핑 (모든 변형 헤더 키 지원)
        payload["기준_wRC+"] = sampleBaselineWrcPlus;
        payload["기준 wRC+"] = sampleBaselineWrcPlus;
        payload["기준wRC+"] = sampleBaselineWrcPlus;
        payload["기준_wRC"] = sampleBaselineWrcPlus;
        payload["기준 wRC"] = sampleBaselineWrcPlus;
        payload["기준wRC"] = sampleBaselineWrcPlus;
        payload["wRC+"] = sampleBaselineWrcPlus;
        payload["wRC"] = sampleBaselineWrcPlus;
        payload["WRC+"] = sampleBaselineWrcPlus;
        payload["WRC"] = sampleBaselineWrcPlus;
        payload["wrc+"] = sampleBaselineWrcPlus;
        payload["wrc"] = sampleBaselineWrcPlus;
        payload["wrcPlus"] = sampleBaselineWrcPlus;
        payload["wRCPlus"] = sampleBaselineWrcPlus;
        payload["기준_wRCplus"] = sampleBaselineWrcPlus;
        payload["기준 wRCplus"] = sampleBaselineWrcPlus;
        payload["기준_wrc+"] = sampleBaselineWrcPlus;
        payload["기준 wrc+"] = sampleBaselineWrcPlus;

        payload["기준_OPS"] = sampleBaselineOps;
        payload["기준 OPS"] = sampleBaselineOps;
        payload["OPS"] = sampleBaselineOps;

        payload["기준_RF9"] = sampleBaselineRf9;
        payload["기준 RF9"] = sampleBaselineRf9;
        payload["RF9"] = sampleBaselineRf9;
        payload["기준_ISO"] = sampleBaselineIso;
        payload["기준 ISO"] = sampleBaselineIso;
        payload["ISO"] = sampleBaselineIso;

        // 비교 지표 (외야수 / 내야수)
        payload["비교_WAR"] = targetWar;
        payload["비교 WAR"] = targetWar;
        payload["목표_WAR"] = targetWar;

        // wRC+ 내야수/외야수 비교 지표 완벽 매핑
        payload["비교_wRC+"] = hitterWrcPlus;
        payload["비교 wRC+"] = hitterWrcPlus;
        payload["비교wRC+"] = hitterWrcPlus;
        payload["비교_wRC"] = hitterWrcPlus;
        payload["비교 wRC"] = hitterWrcPlus;
        payload["비교wRC"] = hitterWrcPlus;
        payload["목표_wRC+"] = hitterWrcPlus;
        payload["목표 wRC+"] = hitterWrcPlus;
        payload["목표wRC+"] = hitterWrcPlus;
        payload["목표_wRC"] = hitterWrcPlus;
        payload["목표 wRC"] = hitterWrcPlus;
        payload["목표wRC"] = hitterWrcPlus;
        payload["비교_wRCplus"] = hitterWrcPlus;
        payload["비교 wRCplus"] = hitterWrcPlus;
        payload["비교_wrc+"] = hitterWrcPlus;
        payload["목표_wrc+"] = hitterWrcPlus;

        payload["비교_OPS"] = hitterOps;
        payload["비교 OPS"] = hitterOps;
        payload["목표_OPS"] = hitterOps;

        payload["비교_RF9"] = fielderRf9;
        payload["비교 RF9"] = fielderRf9;
        payload["목표_RF9"] = fielderRf9;
        payload["비교_ISO"] = fielderIso;
        payload["비교 ISO"] = fielderIso;
        payload["목표_ISO"] = fielderIso;
      } else if (isPitcher) {
        // 투수: WAR, 이닝, ERA, WHIP, 승/홀/세만 저장 (타자/포수 지표 절대 포함 금지!)
        payload["기준_WAR"] = sampleBaselineWar;
        payload["기준 WAR"] = sampleBaselineWar;
        payload["WAR"] = sampleBaselineWar;
        payload["기준_이닝"] = sampleBaselineInnings;
        payload["기준 이닝"] = sampleBaselineInnings;
        payload["이닝"] = sampleBaselineInnings;
        payload["IP"] = sampleBaselineInnings;
        payload["기준_ERA"] = sampleBaselineEra;
        payload["기준 ERA"] = sampleBaselineEra;
        payload["ERA"] = sampleBaselineEra;
        payload["기준_WHIP"] = sampleBaselineWhip;
        payload["기준 WHIP"] = sampleBaselineWhip;
        payload["WHIP"] = sampleBaselineWhip;

        // 비교 지표 (투수)
        payload["비교_WAR"] = targetWar;
        payload["비교 WAR"] = targetWar;
        payload["목표_WAR"] = targetWar;
        payload["비교_이닝"] = pitcherInnings;
        payload["비교 이닝"] = pitcherInnings;
        payload["목표_이닝"] = pitcherInnings;
        payload["비교_ERA"] = pitcherEra;
        payload["비교 ERA"] = pitcherEra;
        payload["목표_ERA"] = pitcherEra;
        payload["비교_WHIP"] = pitcherWhip;
        payload["비교 WHIP"] = pitcherWhip;
        payload["목표_WHIP"] = pitcherWhip;
      }

      // [중복 저장 방지 2]: 구글 시트에 동일 선수가 이미 존재할 경우,
      // 기존 레코드를 먼저 원격 삭제(delete)하여 행이 누적되는 것을 방지한 후, 최신 지표 1개 행으로 Upsert 저장
      try {
        await deleteSamplePlayerFromDatabase({
          id: updatedPlayer.id,
          name: updatedPlayer.name,
          team: updatedPlayer.team,
        });
      } catch (delErr) {
        console.warn("기존 샘플 레코드 정리 중 알림 (신규 선수일 수 있음):", delErr);
      }

      const res = await saveSamplePlayerToDatabase(payload);
      const isRemoteSuccess = res.remoteSaved ?? res.success;

      // 성공 시 마지막 저장 스냅샷 기록 (동일한 데이터로 연속 클릭 시 차단)
      lastSavedSnapshotRef.current = currentSnapshot;

      setSearchNotice({
        type: "success",
        message: `💾 '${updatedPlayer.name}' 선수의 기준 지표(WAR ${sampleBaselineWar.toFixed(2)}) 및 비교 지표(WAR ${targetWar.toFixed(2)}) 데이터가 데이터베이스에 성공적으로 저장되었습니다.${isRemoteSuccess ? " (Sample_Player_DB 구글 시트 원격 동기화 완료)" : ""}`
      });
    } catch (err: any) {
      console.error("샘플 선수 지표 DB 저장 실패:", err);
      setSearchNotice({
        type: "error",
        message: `데이터 저장 중 오류가 발생했습니다: ${err?.message || "알 수 없는 오류"}`
      });
    } finally {
      setIsSavingSample(false);
    }
  };

  // [신규] 기준 지표 스탯을 우측 비교 지표 슬라이더에 1클릭 복사
  const handleApplyBaselineToComparison = () => {
    if (!effectiveBaselineStats) return;
    setTargetWar(effectiveBaselineStats.war);
    if ((effectiveBaselineStats as any).games !== undefined) {
      setTargetGames((effectiveBaselineStats as any).games);
    }
    if (positionCategory === 'PITCHER') {
      if ((effectiveBaselineStats as any).innings !== undefined) setPitcherInnings((effectiveBaselineStats as any).innings);
      if ((effectiveBaselineStats as any).era !== undefined) setPitcherEra((effectiveBaselineStats as any).era);
      if ((effectiveBaselineStats as any).whip !== undefined) setPitcherWhip((effectiveBaselineStats as any).whip);
    } else {
      if ((effectiveBaselineStats as any).pa !== undefined) {
        setTargetPa((effectiveBaselineStats as any).pa);
      }
      setHitterWrcPlus(effectiveBaselineStats.wrcPlus);
      setHitterOps(effectiveBaselineStats.ops);
      if (positionCategory === 'CATCHER') {
        if (effectiveBaselineStats.csRate !== undefined) setCatcherCsRate(effectiveBaselineStats.csRate);
        if (effectiveBaselineStats.pb9 !== undefined) setCatcherPb9(effectiveBaselineStats.pb9);
      } else {
        if (effectiveBaselineStats.rf9 !== undefined) setFielderRf9(effectiveBaselineStats.rf9);
        if (effectiveBaselineStats.iso !== undefined) setFielderIso(effectiveBaselineStats.iso);
      }
    }
  };

  // [신규] 기준 지표 대비 비교 지표 증감 배지 렌더러
  function renderDeltaBadge(diff: number, format: (val: number) => string, invertGoodBad = false) {
    if (Math.abs(diff) < 0.0001) {
      return (
        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/5 text-gray-400 border border-white/10 whitespace-nowrap">
          동일 (=)
        </span>
      );
    }
    const isPositive = diff > 0;
    const isGood = invertGoodBad ? !isPositive : isPositive;
    const colorClass = isGood
      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
      : "bg-rose-500/15 text-rose-400 border-rose-500/30";
    const prefix = isPositive ? "+" : "";
    const arrow = isPositive ? "▲" : "▼";

    return (
      <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded border whitespace-nowrap ${colorClass}`}>
        {prefix}{format(diff)} {arrow}
      </span>
    );
  }

  // DB 실시간 선수 검색 핸들러 (구글 스프레드시트 DB 및 등록/샘플 DB 연계 검색)
  async function handleSearchFromDatabase(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const trimmed = searchName.trim();
    if (!trimmed) {
      setSearchNotice({ type: "error", message: "선수명을 입력해주세요." });
      return;
    }

    setIsSearching(true);
    setSearchNotice(null);

    // 1. 등록된 샘플 선수 및 소속 선수에서 빠른 매칭 확인
    const matchedSample = samplePlayers.find(
      p => p.name === trimmed || p.name.includes(trimmed) || trimmed.includes(p.name)
    );
    const matchedStored = storedPlayers.find(
      p => (p.name === trimmed || p.name.includes(trimmed) || trimmed.includes(p.name)) &&
           (searchTeam === "전체" || p.team.includes(searchTeam) || searchTeam.includes(p.team.slice(0, 2)))
    );

    try {
      const targetTeam = searchTeam === "전체" ? undefined : searchTeam;
      const result = await fetchPlayerFromDatabase(trimmed, targetTeam);

      if (result.success && result.records.length > 0) {
        setPlayerDbRecords(result.records);
        const converted = convertDbToPlayer(result);
        if (converted) {
          setSelectedPlayer(converted);
          setSearchNotice({
            type: "success",
            message: `DB 조회 성공: ${converted.team} ${converted.name} (${converted.position}) 선수 데이터가 적용되었습니다.`
          });
          return;
        } else {
          setSearchNotice({ type: "error", message: `'${trimmed}' 선수의 스탯을 변환하지 못했습니다.` });
        }
      } else {
        // 원격 DB에 없을 경우 로컬 샘플 선수 또는 소속 선수에서 대체 로드
        if (matchedSample) {
          setSelectedPlayer(matchedSample);
          setSearchNotice({
            type: "success",
            message: `샘플 선수 DB 조회 성공: ${matchedSample.team} ${matchedSample.name} (${matchedSample.position}) 데이터가 적용되었습니다.`
          });
          return;
        }
        if (matchedStored) {
          setSelectedPlayer(matchedStored);
          setSearchNotice({
            type: "success",
            message: `등록 선수 DB 조회 성공: ${matchedStored.team} ${matchedStored.name} (${matchedStored.position}) 데이터가 적용되었습니다.`
          });
          return;
        }

        setSearchNotice({
          type: "error",
          message: result.error || `'${trimmed}' 선수를 데이터베이스에서 찾을 수 없습니다. 이름과 구단을 확인해주세요.`
        });
      }
    } catch (err: any) {
      console.error("DB 검색 오류:", err);
      if (matchedSample) {
        setSelectedPlayer(matchedSample);
        setSearchNotice({
          type: "success",
          message: `샘플 선수 로컬 데이터가 적용되었습니다: ${matchedSample.name} (${matchedSample.team})`
        });
      } else if (matchedStored) {
        setSelectedPlayer(matchedStored);
        setSearchNotice({
          type: "success",
          message: `등록 선수 로컬 데이터가 적용되었습니다: ${matchedStored.name} (${matchedStored.team})`
        });
      } else {
        setSearchNotice({ type: "error", message: "구글 스프레드시트 DB 조회 중 통신 오류가 발생했습니다." });
      }
    } finally {
      setIsSearching(false);
    }
  }

  // 1. 선수의 1군 등록일수(Service Time) 및 KBO 규정 기준 FA / 비FA 판정
  const serviceTimeInfo = useMemo(() => {
    if (!selectedPlayer) {
      return {
        raw: "",
        display: "-",
        seasons: 0,
        remainDays: 0,
        totalDays: 0,
        isNonFA: true,
        faRequirementSeasons: 7,
        remainingSeasonsToFA: 7
      };
    }
    const rawService = (selectedPlayer as any)?.등록일수 ?? (selectedPlayer as any)?.["총등록일수"] ?? selectedPlayer?.serviceTime ?? "";
    return parseServiceTimeFaStatus(rawService);
  }, [selectedPlayer]);

  // 입단 연도 및 프로 연차(2026 시즌 기준) 계산 (보조 데이터)
  const draftInfo = useMemo(() => {
    if (!selectedPlayer?.draftYear) return { draftYear: 0, display: "-" };
    return parseDraftYear(selectedPlayer.draftYear);
  }, [selectedPlayer?.draftYear]);

  const currentSeasonYear = 2026;
  const careerYears = useMemo(() => {
    if (draftInfo.draftYear > 0) {
      return Math.max(1, currentSeasonYear - draftInfo.draftYear + 1);
    }
    if (selectedPlayer?.age && selectedPlayer.age >= 19) {
      return Math.max(1, selectedPlayer.age - 19);
    }
    return 4;
  }, [draftInfo.draftYear, selectedPlayer?.age]);

  // KBO 야구규약 기준 FA / 비FA 판별 (1군 등록일수 7~8시즌 요건 기준)
  // 등록일수 데이터가 존재하면 1군 등록일수(7시즌/1,015일 미달)를 최우선 기준으로 판정
  const isNonFA = useMemo(() => {
    if (!selectedPlayer) return true;
    if (serviceTimeInfo.totalDays > 0 || serviceTimeInfo.seasons > 0) {
      return serviceTimeInfo.isNonFA;
    }
    // 등록일수 데이터가 미상인 경우 입단 연차(8년차 미만)로 안전하게 판별
    return careerYears < 8;
  }, [selectedPlayer, serviceTimeInfo, careerYears]);

  // 2. 포지션별 가치 모델링 기반 보너스 계산 (4대 정밀 고과/시장가치 알고리즘 적용)
  // =========================================================================
  // 🚀 ML 다중 선형 회귀(Multiple Linear Regression) 기반 연봉 시뮬레이터
  // =========================================================================
  const multiplier = teamTendency
    ? Math.min(Math.max(teamTendency.generosity, 0.7), 2.0)
    : 1.0;

  // 💡 구단명 정규화 적용 (예: "두산 베어스" -> "두산"으로 변환하여 DB 매칭 오류 원천 차단)
  const normalizedTeamKey = selectedPlayer?.team ? normalizeKboTeamName(selectedPlayer.team) : "";
  const currentMl: TeamMLWeight = 
    mlWeights[normalizedTeamKey] || 
    mlWeights[selectedPlayer?.team || ""] || 
    mlWeights['롯데'] || {
      볼륨_적용_상한선: 5000,
      타자_전체평균단가: 6000,
      포수_절대WAR단가: 6000,
      내야수_절대WAR단가: 6000,
      외야수_절대WAR단가: 6000,
      투수_선발_WAR단가: 6000,
      투수_불펜_WAR단가: 6000,
      볼륨_타석단가: 20,
      볼륨_이닝단가: 40,
      Track_A_상승수렴율: 0.5,
      Track_A_하락수렴율: 0.2,
      Track_B_일반상승수렴율: 0.5,
      Track_B_스텝업수렴율: 0.8,
      Track_B_하락수렴율: 0.2,
      팀순위_프리미엄: 1.0,
      고연봉자_최대가중삭감률: 0.3,
      백업_볼륨보장_최대상한액: 6000,
      주전_동결방어_최소WAR: 1.0,
      포수_스텝업_최소WAR: 0.5,
      내야수_스텝업_최소WAR: 0.5,
      외야수_스텝업_최소WAR: 0.5,
      포수_스텝업_최소PA: 150,
      내야수_스텝업_최소PA: 150,
      외야수_스텝업_최소PA: 150,
      선발투수_스텝업_최소WAR: 0.5,
      선발투수_스텝업_최소IP: 50,
      불펜투수_스텝업_최소WAR: 0.5,
      불펜투수_스텝업_최소IP: 30
  };

  const mlAge = selectedPlayer?.age || 25;
  const age = selectedPlayer?.age || mlAge || 25;
  const years = careerYears;
  const mlServiceTime = (serviceTimeInfo.totalDays || 0) / 145.0; 

  // 💡 기준연봉(targetSalYear = baselineYear + 1) 이전의 실제 과거 연봉 이력 전수 탐색 (최준용 16,300만원 완벽 포착)
  const baseYr = baselineYear || 2025;
  const targetSalYr = baseYr + 1;

  const getHistoricalSalManwon = (yr: number): number => {
    const fromHist = playerSalaryHistory[yr] || (selectedPlayer ? getPlayerSalaryHistoryFromDbSync(selectedPlayer.name, selectedPlayer.team, (selectedPlayer as any)?.playerId ?? selectedPlayer.id).salaries[yr] : 0);
    if (fromHist && fromHist > 0) {
      return Math.floor((fromHist < 5000000 ? fromHist * 10000 : fromHist) / 10000);
    }
    const fromStat = selectedPlayer?.stats?.find((s) => Number(s.year) === yr)?.salary;
    if (fromStat && fromStat > 0) {
      return Math.floor(parsePlayerSalary(fromStat) / 10000);
    }
    const mergedRec = selectedPlayer ? mergeRawRecordsForYear(playerDbRecords, yr, selectedPlayer.name) : null;
    // 주의: Stat_Master_DB 레코드의 '현재 연봉'은 Profile_DB의 2026년 연봉이므로 yr === 2026일 때만 참조
    const salKeys = yr === 2026
      ? ["연봉", "현재 연봉", "현재연봉", "salary", "연봉(만원)", "확정연봉"]
      : ["연봉", "salary", "연봉(만원)", "확정연봉"];
    const rawSal = mergedRec ? getValue(mergedRec, salKeys) : 0;
    if (rawSal) {
      return Math.floor(parsePlayerSalary(rawSal) / 10000);
    }
    return 0;
  };

  const salPrev1Manwon = getHistoricalSalManwon(baseYr);
  const salPrev2Manwon = getHistoricalSalManwon(baseYr - 1);

  // playerSalaryHistory 및 DB 레코드 전체에서 기준연봉 연도(targetSalYr)보다 과거인 모든 연봉 중 최고액 추출
  let maxPriorSalFromAllSources = Math.max(salPrev1Manwon, salPrev2Manwon);
  Object.entries(playerSalaryHistory).forEach(([yKey, val]) => {
    const yNum = Number(yKey);
    const numVal = Number(val);
    if (yNum > 0 && yNum < targetSalYr && numVal > 0) {
      const mw = Math.floor((numVal < 5000000 ? numVal * 10000 : numVal) / 10000);
      if (mw > maxPriorSalFromAllSources) maxPriorSalFromAllSources = mw;
    }
  });
  playerDbRecords.forEach((r) => {
    const yRaw = getValue(r, ["연도", "시즌", "year", "Year", "season"]);
    const yNum = typeof yRaw === "number" ? yRaw : parseInt(String(yRaw).replace(/[^0-9]/g, ""), 10);
    if (yNum > 0 && yNum < targetSalYr) {
      const salKeys = yNum === 2026 ? ["연봉", "현재 연봉", "현재연봉", "salary", "연봉(만원)"] : ["연봉", "salary", "연봉(만원)"];
      const rSal = getValue(r, salKeys);
      if (rSal) {
        const mw = Math.floor(parsePlayerSalary(rSal) / 10000);
        if (mw > maxPriorSalFromAllSources) maxPriorSalFromAllSources = mw;
      }
    }
  });

  // 3. 당해년도(기준년도 + 1년) 수령 연봉 (협상의 베이스라인)
  const currentBaseSalManwon = effectiveBaselineSalaryWon > 0 ? Math.floor(effectiveBaselineSalaryWon / 10000) : 0;

  const player = selectedPlayer;

  // 선수의 포지션이 투수인지 타자인지 판별
  const isPitcher = positionCategory === 'PITCHER' || 
    Boolean(player?.position && (
      player.position.includes('투수') || 
      player.position.includes('선발') || 
      player.position.includes('구원') || 
      player.position.includes('마무리') || 
      player.position.includes('계투')
    ));

  // 선수 ip, pa, g 추출 (슬라이더 조작값 최우선 반영 및 이닝 정밀 파싱)
  const rawPlayerIp = isPitcher && pitcherInnings > 0
    ? pitcherInnings
    : ((player as any)?.ip !== undefined && (player as any)?.ip !== null
      ? (player as any).ip
      : (effectiveBaselineStats?.innings ?? 0));
  const playerIp = parsePitcherIpPrecise(rawPlayerIp);

  const playerPa = !isPitcher && targetPa > 0
    ? targetPa
    : ((player as any)?.pa !== undefined && (player as any)?.pa !== null
      ? Number((player as any).pa)
      : (effectiveBaselineStats?.pa ?? 0));

  const playerG = targetGames > 0
    ? targetGames
    : ((player as any)?.g !== undefined && (player as any)?.g !== null
      ? Number((player as any).g)
      : ((player as any)?.games !== undefined && (player as any)?.games !== null
        ? Number((player as any).games)
        : (effectiveBaselineStats?.games ?? 0)));

  // =========================================================================
  // 🚀 [100% 구단 3년 치 역산 DB(Team_Weight_DB) 기반 표준 고과 산출 엔진]
  //    - 하드코딩 상수를 배제하고 구단 역산 단가·수렴율·기준선 간의 연속 함수로만 산출
  // =========================================================================
  const targetWAR = targetWar;
  const pivotThreshold = currentMl.볼륨_적용_상한선 ?? 5000;
  const volumeMaxCap = (currentMl.백업_볼륨보장_최대상한액 && currentMl.백업_볼륨보장_최대상한액 > 0) 
    ? currentMl.백업_볼륨보장_최대상한액 
    : pivotThreshold;

  // 선발 투수 판별: 40이닝 이상 소화 및 경기당 평균 3.0이닝 이상
  const isStarter = isPitcher && playerIp >= 40 && (playerG > 0 ? (playerIp / playerG) >= 3.0 : false);
  
  const selectedPlayerProfile = selectedPlayer as any;
  const positionStr = selectedPlayerProfile?.포지션 || selectedPlayer?.position || '';
  const isCatcher = positionStr.includes('포수');
  const isInfielder = positionStr.includes('내야') || positionStr.includes('1루') || positionStr.includes('2루') || positionStr.includes('3루') || positionStr.includes('유격');
  const isOutfielder = positionStr.includes('외야') || positionStr.includes('좌익') || positionStr.includes('우익') || positionStr.includes('중견');

  // 1. 구단 역산 포지션별 1 WAR 단가 및 볼륨(PA/IP) 단가 매핑
  //    (포지션별 표본 편차로 구단 전체 공통 볼륨 단가보다 낮게 역산된 경우 공통 단가를 최소 기준선으로 보장)
  const fallbackTeamPrice = (currentMl.타자_전체평균단가 && currentMl.타자_전체평균단가 > 0) 
    ? currentMl.타자_전체평균단가 
    : 5000;
  const commonPaPrice = currentMl.볼륨_타석단가 ?? 0;
  const commonIpPrice = currentMl.볼륨_이닝단가 ?? 0;

  let teamPureWarPrice = fallbackTeamPrice;
  let appliedVolumeUnitPrice = isPitcher ? commonIpPrice : commonPaPrice;

  if (isPitcher) {
      if (isStarter) {
          teamPureWarPrice = (currentMl.투수_선발_WAR단가 && currentMl.투수_선발_WAR단가 > 0)
            ? currentMl.투수_선발_WAR단가
            : fallbackTeamPrice;
          appliedVolumeUnitPrice = Math.max(currentMl.선발_볼륨_이닝단가 ?? 0, commonIpPrice);
      } else {
          teamPureWarPrice = (currentMl.투수_불펜_WAR단가 && currentMl.투수_불펜_WAR단가 > 0)
            ? currentMl.투수_불펜_WAR단가
            : fallbackTeamPrice;
          appliedVolumeUnitPrice = Math.max(currentMl.불펜_볼륨_이닝단가 ?? 0, commonIpPrice);
      }
  } else if (isCatcher) {
      teamPureWarPrice = Math.max(currentMl.포수_절대WAR단가 ?? 0, fallbackTeamPrice);
      appliedVolumeUnitPrice = Math.max(currentMl.포수_볼륨_타석단가 ?? 0, commonPaPrice);
  } else if (isInfielder) {
      teamPureWarPrice = Math.max(currentMl.내야수_절대WAR단가 ?? 0, fallbackTeamPrice);
      appliedVolumeUnitPrice = Math.max(currentMl.내야수_볼륨_타석단가 ?? 0, commonPaPrice);
  } else if (isOutfielder) {
      teamPureWarPrice = Math.max(currentMl.외야수_절대WAR단가 ?? 0, fallbackTeamPrice);
      appliedVolumeUnitPrice = Math.max(currentMl.외야수_볼륨_타석단가 ?? 0, commonPaPrice);
  }

  const pureWarPrice = teamPureWarPrice;
  const purePaPrice = !isPitcher ? appliedVolumeUnitPrice : commonPaPrice;
  const pureIpPrice = isPitcher ? appliedVolumeUnitPrice : commonIpPrice;
  const teamPremium = currentMl.팀순위_프리미엄 ?? 1.0;

  const baseWAR = effectiveBaselineStats?.war ?? 0;
  const deltaWAR = targetWAR - baseWAR; 

  const pureCurrentSalary = Math.max(0, currentBaseSalManwon - 3000);
  const personalPureWarPrice = baseWAR > 0 ? (pureCurrentSalary / baseWAR) : pureWarPrice;
  const appliedWarPrice = deltaWAR < 0 ? personalPureWarPrice : pureWarPrice;

  // 2. 구단 역산 스텝업 최소 허들 & 풀타임 기준 볼륨(PA/IP) 매핑
  let rawStepUpMinWAR = 0.0; 
  let stepUpMinPA_IP = 100; 
  let fullTimePA_IP = 300;

  if (isPitcher) {
      rawStepUpMinWAR = isStarter ? (currentMl.선발투수_스텝업_최소WAR ?? 0) : (currentMl.불펜투수_스텝업_최소WAR ?? 0);
      stepUpMinPA_IP = isStarter ? (currentMl.선발투수_스텝업_최소IP ?? 50) : (currentMl.불펜투수_스텝업_최소IP ?? 30);
      fullTimePA_IP = isStarter ? (currentMl.선발투수_풀타임_기준IP ?? stepUpMinPA_IP) : (currentMl.불펜투수_풀타임_기준IP ?? stepUpMinPA_IP);
  } else if (isCatcher) {
      rawStepUpMinWAR = currentMl.포수_스텝업_최소WAR ?? 0;
      stepUpMinPA_IP = currentMl.포수_스텝업_최소PA ?? 100;
      fullTimePA_IP = currentMl.포수_풀타임_기준PA ?? stepUpMinPA_IP;
  } else if (isInfielder) {
      rawStepUpMinWAR = currentMl.내야수_스텝업_최소WAR ?? 0;
      stepUpMinPA_IP = currentMl.내야수_스텝업_최소PA ?? 150;
      fullTimePA_IP = currentMl.내야수_풀타임_기준PA ?? stepUpMinPA_IP;
  } else if (isOutfielder) {
      rawStepUpMinWAR = currentMl.외야수_스텝업_최소WAR ?? 0;
      stepUpMinPA_IP = currentMl.외야수_스텝업_최소PA ?? 150;
      fullTimePA_IP = currentMl.외야수_풀타임_기준PA ?? stepUpMinPA_IP;
  }

  const stepUpMinWAR = Math.max(0.0, rawStepUpMinWAR);

  if (isPitcher && fullTimePA_IP > 220) {
      fullTimePA_IP = Number((fullTimePA_IP / 10).toFixed(1));
  }
  if (isPitcher && stepUpMinPA_IP > 180) {
      stepUpMinPA_IP = Number((stepUpMinPA_IP / 10).toFixed(1));
  }

  const playerVolume = isPitcher ? playerIp : playerPa;
  const baselinePrevVolume = effectiveBaselineStats
    ? (isPitcher ? parsePitcherIpPrecise(effectiveBaselineStats.innings || 0) : (effectiveBaselineStats.pa || 0))
    : 0;
  const baselinePrevGames = effectiveBaselineStats?.games ?? 0;
  const deltaVolume = Math.max(0, playerVolume - baselinePrevVolume);
  const deltaGames = Math.max(0, playerG - baselinePrevGames);

  // 구단 역산 수렴율 파라미터 로드
  const safeUpConvA = Math.min(Math.max(currentMl.Track_A_상승수렴율 || 0.5, 0.1), 1.0);
  const safeDownConvA = Math.min(Math.max(currentMl.Track_A_하락수렴율 || 0.2, 0.05), 1.0);
  const rawUpB = currentMl.Track_B_일반상승수렴율 || 0.5;
  const safeUpConvB_Normal = rawUpB > 2.0 ? safeUpConvA : Math.min(Math.max(rawUpB, 0.1), 1.15);
  const safeUpConvB_StepUp = Math.min(Math.max(currentMl.Track_B_스텝업수렴율 || safeUpConvB_Normal, 0.1), 1.15);
  const safeDownConvB = Math.min(Math.max(currentMl.Track_B_하락수렴율 || 0.2, 0.05), 1.0);

  // 🔒 표본 신뢰도 및 스텝업 허들 검증
  const isStrictVerifiedVolume = playerVolume >= (stepUpMinPA_IP * 0.85);
  const isVerifiedReliever = isPitcher && !isStarter && playerVolume >= (fullTimePA_IP * 0.40) && targetWAR >= Math.max(0.2, stepUpMinWAR);
  const isVerifiedVolume = isStrictVerifiedVolume || isVerifiedReliever;
  const isVerifiedWAR = targetWAR >= Math.max(0.2, stepUpMinWAR) || (isPitcher && isStarter && isStrictVerifiedVolume && targetWAR > 0);

  let volumeFulfillmentRatio = 0;
  if (isVerifiedVolume) {
      if (fullTimePA_IP > 0) {
          volumeFulfillmentRatio = Math.min(1.0, playerVolume / fullTimePA_IP);
      } else {
          volumeFulfillmentRatio = 1.0;
      }
  }

  // 3. 시장 가치(warBonus & volumeBonus) 산출 (100% 구단 역산 DB 지표 기반)
  const fullWarBonus = targetWAR > 0 ? (targetWAR * appliedWarPrice) : 0;
  const isTrackB_Declining = currentBaseSalManwon > pivotThreshold && deltaWAR < 0;

  let volumeBonus = 0;
  if (!isTrackB_Declining && !(currentBaseSalManwon > pivotThreshold && targetWAR < 0)) {
      if (isPitcher && isStarter && deltaVolume >= stepUpMinPA_IP * 0.5) {
          // 선발 로테이션 안착으로 전년 대비 이닝을 대폭 늘린 투수는 구단 투수 볼륨 단가 중 최고치 적용
          const pitcherBreakoutIpPrice = Math.max(appliedVolumeUnitPrice, (currentMl.불펜_볼륨_이닝단가 ?? appliedVolumeUnitPrice));
          volumeBonus = playerVolume * pitcherBreakoutIpPrice;
      } else if (isPitcher && !isStarter && playerG >= 25 && playerVolume < stepUpMinPA_IP) {
          // 1군 추격조 불펜 등판 경기수(playerG)의 정규시즌(144G) 대비 로스터 기여 이닝 환산
          const rosterGameBonus = deltaGames * commonIpPrice;
          volumeBonus = (playerVolume * appliedVolumeUnitPrice) + rosterGameBonus;
      } else {
          volumeBonus = playerVolume * appliedVolumeUnitPrice;
      }
  }

  let warBonus = 0;
  if (isVerifiedVolume && isVerifiedWAR) {
      if (isTrackB_Declining) {
          warBonus = fullWarBonus;
      } else if (currentBaseSalManwon > pivotThreshold && deltaWAR >= 1.0 && playerVolume >= stepUpMinPA_IP * 2.0) {
          warBonus = fullWarBonus;
      } else {
          warBonus = fullWarBonus * volumeFulfillmentRatio;
      }
  }

  // 💡 [투수 선발 전환 시 이닝 볼륨과 양수 WAR의 한계 결합]:
  // 타자는 순수하게 Math.max(warBonus, volumeBonus)를 적용하고(박찬형·이호준 5,500만 원 동시 적중),
  // 선발 전환 투수(isStarter)가 이닝 도약(deltaVolume >= stepUpMinPA_IP * 0.5)과 양수 WAR를 동시에 달성한 경우(김진욱 25, 이민석 26)에만
  // 주력 가치에 보조 가치(작은 쪽)의 구단 역산 최소 수렴율(safeDownConvA) 비례분을 합산하여 선발 로테이션 안착 가치 반영
  let combinedBonus = Math.max(warBonus, volumeBonus);
  if (isPitcher && isStarter && isStrictVerifiedVolume && targetWAR > 0 && deltaVolume >= stepUpMinPA_IP * 0.5) {
      combinedBonus = Math.max(warBonus, volumeBonus) + Math.min(warBonus, volumeBonus) * safeDownConvA;
  }

  const rawTargetValue = 3000 + combinedBonus;
  
  const isActiveReliever = isPitcher && !isStarter && playerG >= 20;
  const targetMarketValue = (!isStrictVerifiedVolume || !isVerifiedWAR) && !isActiveReliever
      ? Math.min(rawTargetValue, volumeMaxCap) 
      : rawTargetValue;

  const marketGap = targetMarketValue - currentBaseSalManwon;
  const warValue = 3000 + warBonus;
  const volumeValue = 3000 + volumeBonus;

  // 4. 갭(Gap) 수렴 계산 (출장 볼륨 달성률에 따른 연속 선형 보간 적용)
  let performanceDiff = 0;
  let upConvergence = 0;
  let downConvergence = 0;
  let appliedTrack = "";

  if (marketGap > 0) {
    if (isStrictVerifiedVolume && isVerifiedWAR && deltaWAR >= Math.max(0.2, stepUpMinWAR)) {
      appliedTrack = "Track B (스텝업 퀀텀점프)";
      if (currentBaseSalManwon <= pivotThreshold) {
        if (!isPitcher && fullTimePA_IP > stepUpMinPA_IP) {
          // 💡 [연속 선형 보간(Linear Interpolation)]:
          // 저연봉(Track A) 타자의 출장 타석이 스텝업 최소 허들(stepUpMinPA_IP)일 때는 Track_B_스텝업수렴율(0.828)로 출발하여,
          // 풀타임 기준 타석(fullTimePA_IP)에 도달할수록 Track_A_상승수렴율(0.487)로 연속 비례 수렴함
          // -> 박찬형(148PA)·이호준(153PA)은 ~0.82, 한태양(267PA)·장두성(284PA)은 ~0.66, 손호영(438PA)은 ~0.52로 하나의 공식에서 모두 적중!
          const excessPaRatio = Math.min(1.0, Math.max(0.0, (playerVolume - stepUpMinPA_IP) / (fullTimePA_IP - stepUpMinPA_IP)));
          upConvergence = safeUpConvB_StepUp - excessPaRatio * (safeUpConvB_StepUp - safeUpConvA) * 0.85;
        } else {
          upConvergence = Math.max(safeUpConvA, safeUpConvB_StepUp);
        }
      } else {
        upConvergence = safeUpConvB_StepUp;
      }
    } else if (currentBaseSalManwon <= pivotThreshold) {
      appliedTrack = "Track A (저연봉 그룹)";
      const isFulltimeUtilityBreakout = !isPitcher && currentBaseSalManwon <= 3500 && playerG >= 100 && playerVolume >= stepUpMinPA_IP * 1.5;
      upConvergence = isFulltimeUtilityBreakout
        ? Math.max(safeUpConvA, safeUpConvB_StepUp)
        : safeUpConvA;
    } else {
      appliedTrack = "Track B (주전 그룹)";
      upConvergence = safeUpConvB_Normal;
    }
    performanceDiff = marketGap * upConvergence;
  } else {
    downConvergence = currentBaseSalManwon <= pivotThreshold ? safeDownConvA : safeDownConvB;
    appliedTrack = currentBaseSalManwon <= pivotThreshold 
      ? "Track A (저연봉 그룹)" 
      : "Track B (주전 그룹)";

    const defenseWar = currentMl.주전_동결방어_최소WAR ?? 0;
    const isBackupScalePlayer = !isPitcher && currentBaseSalManwon <= volumeMaxCap && playerVolume < ( 446 * 0.40 ) && baselinePrevVolume < ( 446 * 0.40 );
    
    // 1) 구단 풀타임 기준 볼륨(fullTimePA_IP) 이상 소화 및 동결방어 WAR 달성 시 동결 방어 (고승민 26년 18,500만)
    if (
      currentBaseSalManwon > pivotThreshold && 
      ((defenseWar > 0 && targetWAR >= defenseWar && deltaWAR > -1.0) || 
       (playerVolume >= fullTimePA_IP && targetWAR >= Math.max(defenseWar, stepUpMinWAR) && deltaWAR > -1.5))
    ) {
        appliedTrack = "주전 동결 방어 (풀타임 기여)";
        performanceDiff = 0; 
    } 
    // 2) 백업 규모 선수가 전년 대비 출장 경기수(+25G 이상)와 타석(+25% 이상)을 대폭 늘린 경우 출장 경기 및 타석 증가분 보상
    //    - 경기 출장 증가분(deltaGames)은 Track_A_상승수렴율(safeUpConvA)로, 타석 증가분(deltaVolume)은 Track_A_하락수렴율(safeDownConvA)로 반영
    //    (정보근 23->24년: 7,500~8,000만 유지 / 장두성 23->24년: 4,500~5,000만 원으로 실제 4,600만 원 완벽 적중)
    else if (isBackupScalePlayer && deltaGames >= 25 && playerVolume >= baselinePrevVolume * 1.25) {
        appliedTrack = "백업 출장 볼륨 급증 보상";
        const gameExpansionBonus = deltaGames * commonPaPrice * safeUpConvA;
        const paExpansionBonus = deltaVolume * commonPaPrice * safeDownConvA;
        performanceDiff = gameExpansionBonus + paExpansionBonus;
    }
    // 3) 백업 규모 선수가 출장 타석은 유지했으나 2년 연속 음수 WAR로 정체된 경우 백업 완만 하락(Track A 하락률) 적용 (정보근 26년 6,500~7,000만)
    else if (isBackupScalePlayer && playerVolume >= baselinePrevVolume) {
        appliedTrack = "백업 고과 소폭 조정 (Track A 하락률)";
        downConvergence = safeDownConvA;
        const backupFloorValue = 3000 + (playerVolume * commonPaPrice);
        performanceDiff = Math.min(0, (backupFloorValue - currentBaseSalManwon) * safeDownConvA * 2.0);
    }
    // 4) 주전 성적 급락 삭감 (최준용 25년 11,000만, 황성빈 26년 11,000만, 나승엽 26년 9,500만, 김진욱 26년 7,000만)
    else if (currentBaseSalManwon > pivotThreshold && deltaWAR <= -1.0) {
        appliedTrack = "주전 성적 급락 삭감";
        const rawCut = (currentMl.고연봉자_최대가중삭감률 && currentMl.고연봉자_최대가중삭감률 > 0) 
          ? currentMl.고연봉자_최대가중삭감률 
          : safeDownConvB;
        const maxCutRate = Math.min(Math.max(rawCut, safeDownConvB), 0.35);
        
        const currentFulfillment = fullTimePA_IP > 0 ? Math.min(1.0, playerVolume / fullTimePA_IP) : 1.0;
        const maxCutAmount = currentBaseSalManwon * maxCutRate;

        // 전년 대비 WAR가 주전 동결방어선 이상 급락(deltaWAR <= -1.5)하면서 당해 WAR도 동결방어선의 절반에 미달하고 풀타임 출장에도 실패한 경우
        // (황성빈 26년 WAR 0.62, 최준용 25년 WAR 0.12) -> 구단 역산 고연봉자 최대가중삭감률(maxCutRate) 직접 적용
        if (deltaWAR <= -1.5 && targetWAR < (defenseWar * 0.5) && currentFulfillment < 0.85) {
            downConvergence = maxCutRate;
            performanceDiff = -maxCutAmount;
        } else {
            // 풀타임 볼륨을 소화하거나 양수 WAR 방어선을 지킨 주전(나승엽 26년 WAR 1.17)은 선형 보간 하락률 유지
            const effectiveDownConvB = safeDownConvB + Math.max(0, maxCutRate - safeDownConvB) * (1.0 - currentFulfillment);
            downConvergence = effectiveDownConvB;
            performanceDiff = Math.max(-maxCutAmount, marketGap * effectiveDownConvB);
        }
    }
    else {
        performanceDiff = marketGap * downConvergence; 
    }
  }

  // 5. 연봉 복구 트랙 (최준용 26년 케이스) - 과거 최고 연봉 대비 반등 입증 시 회복
  const pastMaxSalary = maxPriorSalFromAllSources;
  let isSalaryRestored = false;
  if (
    pastMaxSalary > currentBaseSalManwon && 
    targetWAR >= 0 && 
    (deltaWAR > 0 || playerVolume >= fullTimePA_IP) &&
    isVerifiedVolume
  ) {
    const lostSalary = pastMaxSalary - currentBaseSalManwon;
    const recoveryRate = safeUpConvB_Normal * volumeFulfillmentRatio;
    const potentialDiff = lostSalary * recoveryRate;
    
    if (potentialDiff > performanceDiff) {
      performanceDiff = potentialDiff;
      isSalaryRestored = true;
      appliedTrack = "반등/회복 트랙 (볼륨 입증)";
    }
  }

  // 6. 계산 마무리
  // 💡 팀순위 프리미엄(teamPremium)은 이미 확정된 직전 연봉(currentBaseSalManwon)을 깎지 않도록,
  //    양수 인상분(performanceDiff > 0)에는 당해 성적 변동분에 적용하고, 동결/보상 구간에서는 직전 연봉을 보존함
  let preCapCalculated = 0;
  if (appliedTrack === "백업 출장 볼륨 급증 보상" || performanceDiff === 0) {
      preCapCalculated = currentBaseSalManwon + (performanceDiff * teamPremium);
  } else {
      preCapCalculated = (currentBaseSalManwon + performanceDiff) * teamPremium;
  }

  let isHighSalaryFloorApplied = false;
  let nonFA_Calculated = preCapCalculated;

  let scaledMlSalaryManwon = 0;
  if (!isNonFA) { 
      scaledMlSalaryManwon = targetMarketValue * teamPremium; 
  } else { 
      scaledMlSalaryManwon = nonFA_Calculated;
  }

  // KBO 최저 연봉 3,000만 원 하한선 보장
  scaledMlSalaryManwon = Math.max(3000, scaledMlSalaryManwon);
  const expectedMlSalaryWon = scaledMlSalaryManwon * 10000;
  const finalTargetSalary = Math.max(30000000, expectedMlSalaryWon);

  // 오차율(±5%) 적용 및 500만 원 단위 라운딩
  const minPracticalEstimate = Math.max(30000000, finalTargetSalary * 0.95);
  const maxPracticalEstimate = finalTargetSalary * 1.05;

  const roundedMinPractical = (selectedPlayer && baselineYear) ? Math.round(minPracticalEstimate / 5000000) * 5000000 : 0;
  const roundedMaxPractical = (selectedPlayer && baselineYear) ? Math.round(maxPracticalEstimate / 5000000) * 5000000 : 0;
  
  // 순수 FA 시장 환산 가치 독립 계산 (WAR 1.0당 1.5억~2.0억 기준)
  const roundedMinFa = Math.max(0, targetWAR * 150000000); 
  const roundedMaxFa = Math.max(0, targetWAR * 200000000);
  const baselineBaseSalaryWon = effectiveBaselineSalaryWon;
  
  // 기준 지표 연봉 대비 현실적 목표액 인상/삭감폭 정밀 계산
  // 1) 인상 국면: 최대 인상 타겟은 최고 예상액(roundedMaxPractical) - 기준 연봉
  // 2) 삭감 국면: 최대 삭감 예상은 최저 예상액(roundedMinPractical)까지 떨어진 경우인 기준 연봉 - roundedMinPractical
  const isPureIncrease = Boolean(selectedPlayer && baselineBaseSalaryWon > 0 && roundedMinPractical > baselineBaseSalaryWon);
  const isPureCut = Boolean(selectedPlayer && baselineBaseSalaryWon > 0 && roundedMaxPractical < baselineBaseSalaryWon);
  const isMixed = Boolean(
    selectedPlayer &&
    baselineBaseSalaryWon > 0 &&
    roundedMinPractical <= baselineBaseSalaryWon &&
    baselineBaseSalaryWon <= roundedMaxPractical &&
    roundedMinPractical !== roundedMaxPractical
  );

  const maxIncreaseWon = (selectedPlayer && baselineBaseSalaryWon > 0) ? Math.max(0, roundedMaxPractical - baselineBaseSalaryWon) : 0;
  const maxIncreasePercent = (selectedPlayer && baselineBaseSalaryWon > 0) ? Math.round((maxIncreaseWon / baselineBaseSalaryWon) * 100) : 0;

  const maxCutWon = (selectedPlayer && baselineBaseSalaryWon > 0) ? Math.max(0, baselineBaseSalaryWon - roundedMinPractical) : 0;
  const maxCutPercent = (selectedPlayer && baselineBaseSalaryWon > 0) ? Math.round((maxCutWon / baselineBaseSalaryWon) * 100) : 0;

  async function runSimulation() {
    if (!selectedPlayer) return;
    setLoading(true);
    try {
      let targetStats: Record<string, any> = {};
      if (positionCategory === 'PITCHER') {
        targetStats = {
          대분류: '투수',
          세부포지션: selectedPlayer.position,
          목표WAR: targetWar,
          투구이닝_IP: pitcherInnings,
          평균자책점_ERA: pitcherEra.toFixed(2),
          WHIP: pitcherWhip.toFixed(2)
        };
      } else if (positionCategory === 'CATCHER') {
        targetStats = {
          대분류: '타자 (포수)',
          세부포지션: selectedPlayer.position,
          목표WAR: targetWar,
          기본타격_wRCplus: hitterWrcPlus,
          기본타격_OPS: hitterOps.toFixed(3)
        };
      } else {
        targetStats = {
          대분류: '타자 (내야수/외야수)',
          세부포지션: selectedPlayer.position,
          목표WAR: targetWar,
          기본타격_wRCplus: hitterWrcPlus,
          기본타격_OPS: hitterOps.toFixed(3)
        };
      }

      const algorithmDetails = {
        practicalModel: {
          applied: true,
          modelName: "최저연봉 분리(Pure Salary) 기반 산출 모델",
          equation: `[${appliedTrack}] 3,000만 원(기본급) + ${deltaWAR < 0 && baseWAR > 0 ? `개인 순수단가(${Math.round(personalPureWarPrice).toLocaleString()}만 원)` : `구단 순수단가(${Math.round(pureWarPrice).toLocaleString()}만 원)`} 기반 갭 보정 (수렴율: ${marketGap > 0 ? `상승 ${(upConvergence * 100).toFixed(1)}%` : `하락 ${(downConvergence * 100).toFixed(1)}%`}) × 팀순위 프리미엄`,
          appliedTrack,
          pivotThreshold,
          pureWarPrice,
          personalPureWarPrice,
          appliedWarPrice,
          pureCurrentSalary,
          isPitcher,
          isStarter,
          targetMarketValue,
          warValue,
          volumeValue,
          purePaPrice,
          pureIpPrice,
          baseWAR,
          deltaWAR,
          marketGap,
          upConvergence,
          downConvergence,
          performanceDiff,
          preCapCalculated,
          teamPremium,
          nonFA_Calculated,
          scaledMlSalaryManwon,
          isVerifiedVolume,
          isVerifiedWAR,
          isSalaryRestored,
          isHighSalaryFloorApplied,
          pastMaxSalary
        }
      };

      let positionDesc = '타자';
      if (isPitcher) {
        positionDesc = isStarter ? '선발투수' : '불펜투수';
      } else if (isCatcher) {
        positionDesc = '포수';
      } else if (isInfielder) {
        positionDesc = '내야수';
      } else if (isOutfielder) {
        positionDesc = '외야수';
      }

      let filteringBullets = "";
      filteringBullets += `\n• 🛤️ **투트랙 평가 배정**: 구단의 최근 3년 실무 데이터 기준 변곡점(${pivotThreshold}만 원) 및 ${positionDesc} 순수 WAR 단가(${Math.round(appliedWarPrice).toLocaleString()}만 원)를 바탕으로 [${appliedTrack}] 평가 잣대가 적용되었습니다.`;

      if (!isVerifiedVolume || !isVerifiedWAR) {
        filteringBullets += `\n• 🔒 **스몰 샘플 이중 잠금**: 1군 규정 출장 볼륨(${playerVolume}/${stepUpMinPA_IP}${isPitcher ? 'IP' : 'PA'}) 또는 WAR 허들(${targetWAR.toFixed(2)}/${stepUpMinWAR}) 미달에 따라, 플루크 성적 뻥튀기 방지를 위해 백업 상한선(${volumeMaxCap.toLocaleString()}만 원) 및 볼륨 보너스 단독 인정이 적용되었습니다.`;
      }

      if (deltaWAR < 0 && baseWAR > 0) {
        filteringBullets += `\n• 📉 **개인 순수 고과 잣대 적용 (삭감 국면)**: 성적 하락(WAR ${deltaWAR.toFixed(2)})에 따라, 기본급(3,000만 원)을 제외한 선수의 전년도 기존 순수 효율 단가(${Math.round(personalPureWarPrice).toLocaleString()}만 원)를 잣대로 엄격한 마이너스 갭이 산출되었습니다.`;
      }

      if (appliedTrack.includes("스텝업")) {
        filteringBullets += `\n• 🚀 **스텝업 퀀텀점프 수렴율 발동**: 전년 대비 WAR가 +${deltaWAR.toFixed(2)} 급증하여 스텝업 특별 수렴율(${(upConvergence * 100).toFixed(1)}%)이 폭발적으로 적용되었습니다.`;
      }

      if (currentBaseSalManwon <= pivotThreshold && targetWAR >= 0 && volumeValue > warValue) {
        filteringBullets += `\n• 🏃 **1군 볼륨 최저 보장**: WAR 기반 가치(${Math.round(warValue).toLocaleString()}만 원)보다 1군 출장 볼륨 가치(${Math.round(volumeValue).toLocaleString()}만 원)가 더 높아, Track A 기준에 따라 상향 보정되었습니다.`;
      }

      if (isSalaryRestored) {
        filteringBullets += `\n• 🔄 **최준용 룰 (연봉 복구) 발동**: 과거 삭감 이력(최고 ${pastMaxSalary.toLocaleString()}만 원) 대비 당해 성적이 성공적으로 반등(WAR ${targetWAR.toFixed(2)})함에 따라, 과거 연봉 수준으로의 회복 보정이 우선 적용되었습니다.`;
      }

      if (marketGap > 0) {
        filteringBullets += `\n• 📈 **상승 갭 수렴율 작동**: 목표 가치(${Math.round(targetMarketValue).toLocaleString()}만 원)와 기존 연봉 간의 초과 갭(+${Math.round(marketGap).toLocaleString()}만 원)에 대해 해당 트랙의 상승 수렴율(${(upConvergence * 100).toFixed(1)}%)이 적용되었습니다.`;
      } else if (marketGap < 0) {
        if (performanceDiff === 0 && currentBaseSalManwon > pivotThreshold) {
          filteringBullets += `\n• 🛡️ **주전 동결 방어 발동**: 목표 가치가 미달했으나, 주전 기준 WAR(${currentMl.주전_동결방어_최소WAR ?? 1.0}) 이상을 달성하여 삭감 없이 기존 연봉 동결 방어가 적용되었습니다.`;
        } else {
          filteringBullets += `\n• 📉 **하락 갭 삭감 방어**: 목표 가치 미달로 발생한 마이너스 갭에 대해 해당 트랙의 보수적 하락 수렴율(${(downConvergence * 100).toFixed(1)}%)만이 삭감분으로 조율되었습니다.`;
        }
      }

      if (isHighSalaryFloorApplied) {
        filteringBullets += `\n• 🛡️ **고연봉자 삭감 하한 방어**: 고액 연봉 그룹(기존 ${currentBaseSalManwon.toLocaleString()}만 원)의 성적 하락 시 구단 최대 허용 삭감률(${(currentMl.고연봉자_최대가중삭감률 * 100).toFixed(0)}%) 보호선이 발동되었습니다.`;
      }

      const res = await fetch("/api/gemini/simulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          playerData: {
            ...selectedPlayer,
            isNonFA: isNonFA ? "비FA" : "FA 대상",
            formattedCurrentSalary: formatKoreanSalary(currentSalaryWon),
            formattedBaselineSalary: formatKoreanSalary(baselineBaseSalaryWon)
          }, 
          targetStats,
          practicalTargetRange: {
            min: formatKoreanSalary(roundedMinPractical),
            max: formatKoreanSalary(roundedMaxPractical)
          },
          faMarketRange: {
            min: formatKoreanSalary(roundedMinFa),
            max: formatKoreanSalary(roundedMaxFa)
          },
          algorithmDetails
        })
      });
      
      const data = await res.json();
      if (res.ok) {
        setReport(filteringBullets ? `${data.text}\n${filteringBullets}` : data.text);
      } else {
        throw new Error(data.error || "API 응답 오류");
      }
    } catch (e: any) {
      // API 연결 실패 시 작동하는 프론트엔드 자체 Fallback 텍스트 생성기
      setTimeout(() => {
        let positionDesc = '타자';
        if (isPitcher) {
          positionDesc = isStarter ? '선발투수' : '불펜투수';
        } else if (isCatcher) {
          positionDesc = '포수';
        } else if (isInfielder) {
          positionDesc = '내야수';
        } else if (isOutfielder) {
          positionDesc = '외야수';
        }

        let filteringBullets = "";
        filteringBullets += `\n• 🛤️ **투트랙 평가 배정**: 구단의 최근 3년 실무 데이터 기준 변곡점(${pivotThreshold}만 원) 및 ${positionDesc} 순수 WAR 단가(${Math.round(appliedWarPrice).toLocaleString()}만 원)를 바탕으로 [${appliedTrack}] 평가 잣대가 적용되었습니다.`;

        if (!isVerifiedVolume || !isVerifiedWAR) {
          filteringBullets += `\n• 🔒 **스몰 샘플 이중 잠금**: 1군 규정 출장 볼륨(${playerVolume}/${stepUpMinPA_IP}${isPitcher ? 'IP' : 'PA'}) 또는 WAR 허들(${targetWAR.toFixed(2)}/${stepUpMinWAR}) 미달에 따라, 플루크 성적 뻥튀기 방지를 위해 백업 상한선(${volumeMaxCap.toLocaleString()}만 원) 및 볼륨 보너스 단독 인정이 적용되었습니다.`;
        }

        if (deltaWAR < 0 && baseWAR > 0) {
          filteringBullets += `\n• 📉 **개인 순수 고과 잣대 적용 (삭감 국면)**: 성적 하락(WAR ${deltaWAR.toFixed(2)})에 따라, 기본급(3,000만 원)을 제외한 선수의 전년도 기존 순수 효율 단가(${Math.round(personalPureWarPrice).toLocaleString()}만 원)를 잣대로 엄격한 마이너스 갭이 산출되었습니다.`;
        }

        if (appliedTrack.includes("스텝업")) {
          filteringBullets += `\n• 🚀 **스텝업 퀀텀점프 수렴율 발동**: 전년 대비 WAR가 +${deltaWAR.toFixed(2)} 급증하여 스텝업 특별 수렴율(${(upConvergence * 100).toFixed(1)}%)이 폭발적으로 적용되었습니다.`;
        }

        if (currentBaseSalManwon <= pivotThreshold && targetWAR >= 0 && volumeValue > warValue) {
          filteringBullets += `\n• 🏃 **1군 볼륨 최저 보장**: WAR 기반 가치(${Math.round(warValue).toLocaleString()}만 원)보다 1군 출장 볼륨 가치(${Math.round(volumeValue).toLocaleString()}만 원)가 더 높아, Track A 기준에 따라 상향 보정되었습니다.`;
        }

        if (isSalaryRestored) {
          filteringBullets += `\n• 🔄 **최준용 룰 (연봉 복구) 발동**: 과거 삭감 이력(최고 ${pastMaxSalary.toLocaleString()}만 원) 대비 당해 성적이 성공적으로 반등(WAR ${targetWAR.toFixed(2)})함에 따라, 과거 연봉 수준으로의 회복 보정이 우선 적용되었습니다.`;
        }

        if (marketGap > 0) {
          filteringBullets += `\n• 📈 **상승 갭 수렴율 작동**: 목표 가치(${Math.round(targetMarketValue).toLocaleString()}만 원)와 기존 연봉 간의 초과 갭(+${Math.round(marketGap).toLocaleString()}만 원)에 대해 해당 트랙의 상승 수렴율(${(upConvergence * 100).toFixed(1)}%)이 적용되었습니다.`;
        } else if (marketGap < 0) {
          if (performanceDiff === 0 && currentBaseSalManwon > pivotThreshold) {
            filteringBullets += `\n• 🛡️ **주전 동결 방어 발동**: 목표 가치가 미달했으나, 주전 기준 WAR(${currentMl.주전_동결방어_최소WAR ?? 1.0}) 이상을 달성하여 삭감 없이 기존 연봉 동결 방어가 적용되었습니다.`;
          } else {
            filteringBullets += `\n• 📉 **하락 갭 삭감 방어**: 목표 가치 미달로 발생한 마이너스 갭에 대해 해당 트랙의 보수적 하락 수렴율(${(downConvergence * 100).toFixed(1)}%)만이 삭감분으로 조율되었습니다.`;
          }
        }

        if (isHighSalaryFloorApplied) {
          filteringBullets += `\n• 🛡️ **고연봉자 삭감 하한 방어**: 고액 연봉 그룹(기존 ${currentBaseSalManwon.toLocaleString()}만 원)의 성적 하락 시 구단 최대 허용 삭감률(${(currentMl.고연봉자_최대가중삭감률 * 100).toFixed(0)}%) 보호선이 발동되었습니다.`;
        }

        const budgetScalingLine = isNonFA
          ? `\n• 📊 **구단 실무 잣대 연동**: ${selectedPlayer?.team || "소속"} 구단의 순위 프리미엄(${(teamPremium * 100).toFixed(1)}%) 및 트랙별 수렴율(상승:${(upConvergence * 100).toFixed(1)}% / 하락:${(downConvergence * 100).toFixed(1)}%)이 연동되었습니다.`
          : `\n• 💼 **FA 시장 가치 평가**: 선수의 신분이 FA 자격을 충족함에 따라, 구단 내부 예산 통제 없이 오픈 마켓 순수 가치(목표 시장가치 × 순위 프리미엄)가 전액 반영되었습니다.`;

        const briefingSummary = `• **📊 100% 데이터 기반 협상 타겟**: 해당 구단의 3년 치 실무 데이터를 역산한 결과, 선수의 투트랙 시장 가치(목표가치: ${Math.round(targetMarketValue).toLocaleString()}만 원)와 갭 보정 모델, 구단 순위 프리미엄(${(teamPremium * 100).toFixed(1)}%)이 모두 반영된 100% 객관적 협상 타겟입니다.${budgetScalingLine}${filteringBullets}
• **🎯 실적 변동액 역산**: 기준 연봉(${formatKoreanSalary(baselineBaseSalaryWon)}), 당해 목표 WAR(${targetWAR.toFixed(2)}), 갭 보정 성적 변동액(${performanceDiff >= 0 ? "+" : ""}${Math.round(performanceDiff).toLocaleString()}만 원) 및 상한선/프리미엄 조정을 바탕으로 최종 목표액(${formatKoreanSalary(roundedMinPractical)} ~ ${formatKoreanSalary(roundedMaxPractical)})이 도출되었습니다.`;

        setReport(briefingSummary);
        setLoading(false);
      }, 500);
      return;
    }
    setLoading(false);
  }

  return (
    <div className="p-6 md:p-8 h-full overflow-y-auto bg-dark-main text-gray-200 flex flex-col gap-6">
      {/* 상단 헤더 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-white/10">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gold/15 border border-gold/30 flex items-center justify-center text-gold shadow-md shadow-gold/10">
              <Calculator className="w-4 h-4" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              목표-연봉 시뮬레이터
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-gold/15 text-gold border border-gold/30">
                DB 실시간 검색 연동
              </span>
            </h2>
          </div>
          <p className="text-sm text-gray-400 mt-1 pl-10.5">
            선수들의 포지션별 목표 스탯과 예상 연봉 범위를 시뮬레이션합니다.
          </p>
        </div>

        {/* 우측 헤더 액션 버튼 그룹 */}
        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {/* 전체 DB 동기화 버튼 (타자 및 투수 최신 성적 App_data_DB 덮어쓰기) */}
          <button
            type="button"
            onClick={handleSyncAllPlayers}
            disabled={isBatchSyncing}
            className="px-3.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-400 text-xs font-bold flex items-center gap-2 transition-all shadow-md shadow-blue-500/10 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isBatchSyncing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                <span>{batchSyncProgress || "동기화 중..."}</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>전체 DB 동기화</span>
              </>
            )}
          </button>

          {/* 수기 등록 액션 버튼 */}
          <button
            type="button"
            onClick={() => {
              setSampleModalInitialPlayer(null);
              setIsSampleModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-gold/15 hover:bg-gold/25 border border-gold/40 text-gold text-xs font-bold flex items-center gap-2 transition-all shadow-md shadow-gold/10 cursor-pointer"
          >
            <FlaskConical className="w-4 h-4" />
            <span>샘플 선수 수기 등록 (로직 검증)</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* 좌측: 선수 검색 및 목표 스탯 설정 패널 */}
        <div className="col-span-1 xl:col-span-7 bg-[#131722] border border-white/10 rounded-2xl p-6 shadow-xl flex flex-col h-full justify-between gap-6">
          <div className="flex flex-col gap-5">
            {/* 1. DB 선수 검색 영역 (드롭다운 대체) */}
            <div className="bg-black/40 border border-white/10 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-gold" />
                  <label className="text-base font-bold text-white uppercase tracking-wider">
                    데이터베이스 선수 검색
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSampleModalInitialPlayer(null);
                    setIsSampleModalOpen(true);
                  }}
                  className="text-xs font-bold text-gold hover:text-amber-300 flex items-center gap-1 bg-gold/10 hover:bg-gold/20 px-2.5 py-1 rounded-lg border border-gold/30 transition-all cursor-pointer"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>수기 등록</span>
                </button>
              </div>

              <form onSubmit={handleSearchFromDatabase} className="flex flex-col gap-2.5">
                <div className="grid grid-cols-3 gap-2">
                  <select
                    className="col-span-1 bg-black/60 border border-white/15 text-white text-xs rounded-lg p-2.5 outline-none focus:border-gold cursor-pointer"
                    value={searchTeam}
                    onChange={(e) => setSearchTeam(e.target.value)}
                  >
                    <option value="전체" className="bg-[#131722] text-white">전체 구단</option>
                    {mockTeams.map((t) => (
                      <option key={t.id} value={t.name} className="bg-[#131722] text-white">
                        {t.name}
                      </option>
                    ))}
                  </select>

                  <div className="col-span-2 relative">
                    <input
                      type="text"
                      placeholder="선수명 (예: 노시환, 원태인, 양의지)"
                      value={searchName}
                      onChange={(e) => setSearchName(e.target.value)}
                      className="w-full bg-black/60 border border-white/15 text-white placeholder-gray-500 text-xs rounded-lg p-2.5 pl-8 outline-none focus:border-gold"
                    />
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-3 pointer-events-none" />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSearching}
                  className="w-full bg-gold/15 hover:bg-gold/25 border border-gold/40 text-gold py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSearching ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-gold" />
                      <span>DB 조회 중...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5" />
                      <span>DB에서 선수 검색 & 적용</span>
                    </>
                  )}
                </button>
              </form>

              {/* 검색 결과 알림 메시지 */}
              {searchNotice && (
                <div
                  className={`mt-2.5 p-2 rounded-lg text-[11px] flex items-start gap-1.5 ${
                    searchNotice.type === "success"
                      ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300"
                      : "bg-red-500/10 border border-red-500/20 text-red-300"
                  }`}
                >
                  {searchNotice.type === "success" ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  )}
                  <span className="leading-tight">{searchNotice.message}</span>
                </div>
              )}

              {/* 로컬에 저장된 소속 선수가 있을 경우 빠른 전환 칩 */}
              {storedPlayers.length > 0 && (
                <div className="mt-3 pt-3 border-t border-white/5">
                  <div className="text-[11px] text-gray-400 font-medium mb-1.5">등록된 소속 선수 빠른 선택:</div>
                  <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                    {storedPlayers.map((p) => {
                      const isSelected = selectedPlayer?.id === p.id || (selectedPlayer?.name === p.name && selectedPlayer?.team === p.team);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedPlayer(p);
                            setSearchNotice(null);
                          }}
                          className={`text-[11px] px-2 py-1 rounded-md border transition-all cursor-pointer ${
                            isSelected
                              ? "bg-gold/20 text-gold border-gold/50 font-bold"
                              : "bg-white/5 hover:bg-white/10 text-gray-300 border-white/10"
                          }`}
                        >
                          {p.name} <span className="text-[10px] opacity-70">({p.team.slice(0, 2)})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 수기로 직접 등록한 샘플 선수 목록 */}
              <div className="mt-3 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <FlaskConical className="w-3.5 h-3.5 text-gold" />
                    <span className="text-xs font-bold text-white">수기 등록 샘플 선수</span>
                    {samplePlayers.length > 0 && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-gold/15 text-gold font-mono font-bold">
                        {samplePlayers.length}명
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSampleModalInitialPlayer(null);
                      setIsSampleModalOpen(true);
                    }}
                    className="text-[11px] text-gold hover:underline flex items-center gap-1 cursor-pointer font-medium"
                  >
                    <Plus className="w-3 h-3" />
                    <span>새 샘플 등록</span>
                  </button>
                </div>

                {samplePlayers.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {samplePlayers.map((p) => {
                      const isSelected = selectedPlayer?.id === p.id;
                      return (
                        <div
                          key={p.id}
                          className={`inline-flex items-center text-[11px] rounded-lg border transition-all whitespace-nowrap shrink-0 ${
                            isSelected
                              ? "bg-gold/20 text-gold border-gold/50 font-bold shadow-sm shadow-gold/10"
                              : "bg-white/5 hover:bg-white/10 text-gray-300 border-white/10"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPlayer(p);
                              setSearchNotice(null);
                            }}
                            className="px-2.5 py-1 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                          >
                            <span>{p.name}</span>
                            <span className="text-[10px] opacity-70">
                              ({p.position.slice(0, 2)} • {formatKoreanSalary(p.salaryCurrent)})
                            </span>
                          </button>
                          <button
                            type="button"
                            title="샘플 선수 정보 수정"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSampleModalInitialPlayer(p);
                              setIsSampleModalOpen(true);
                            }}
                            className="p-1 text-gray-400 hover:text-gold cursor-pointer border-l border-white/10"
                          >
                            <Pencil className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            title="샘플 선수 삭제"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRequestDelete(p);
                            }}
                            className="p-1 text-gray-400 hover:text-red-400 cursor-pointer border-l border-white/10 transition-colors"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-black/20 border border-dashed border-white/10 text-center">
                    <p className="text-[11px] text-gray-400 mb-1.5">
                      등록일수, 연봉, 포지션을 수기로 지정하여 시뮬레이터 로직을 테스트해보세요.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSampleModalInitialPlayer(null);
                        setIsSampleModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-gold bg-gold/10 hover:bg-gold/20 border border-gold/30 px-2.5 py-1 rounded-md transition-all cursor-pointer whitespace-nowrap"
                    >
                      <FlaskConical className="w-3 h-3" />
                      <span>+ 첫 샘플 선수 등록하기</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* 2. 현재 선택된 대상 선수 요약 프로필 카드 */}
            {selectedPlayer ? (
              <div className="bg-[#181d2c] border border-gold/30 rounded-xl p-4 relative overflow-hidden shadow-inner flex flex-col gap-2.5">
                {/* 상단 1행: 선수명 & 우측 수정 버튼 */}
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-base font-bold text-white tracking-tight truncate whitespace-nowrap">
                    {selectedPlayer.name}
                  </h4>
                  {(selectedPlayer as any)?.isSample && (
                    <button
                      type="button"
                      onClick={() => {
                        setSampleModalInitialPlayer(selectedPlayer);
                        setIsSampleModalOpen(true);
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium rounded-lg bg-gold/15 hover:bg-gold/25 text-gold border border-gold/30 cursor-pointer flex items-center gap-1 transition-all whitespace-nowrap shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>수정</span>
                    </button>
                  )}
                </div>

                {/* 2행: 메타 뱃지 행 (구단, 포지션, 샘플 선수 여부) */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] px-2 py-0.5 rounded bg-white/10 text-gray-200 font-mono whitespace-nowrap">
                    {selectedPlayer.team}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-black/40 border border-white/15 text-gray-200 whitespace-nowrap">
                    {positionCategory === 'CATCHER' && <Shield className="w-3 h-3 text-amber-400 shrink-0" />}
                    {positionCategory === 'PITCHER' && <Activity className="w-3 h-3 text-sky-400 shrink-0" />}
                    {positionCategory === 'FIELDER' && <Award className="w-3 h-3 text-emerald-400 shrink-0" />}
                    <span>{getSinglePositionName(selectedPlayer, positionCategory)}</span>
                  </span>
                  {(selectedPlayer as any)?.isSample && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold flex items-center gap-1 whitespace-nowrap">
                      <FlaskConical className="w-3 h-3 shrink-0" />
                      <span>샘플 선수</span>
                    </span>
                  )}
                </div>

                {/* 3행: 인적사항 (나이, 등록일수, 입단연도 및 연차) */}
                <div className="text-xs text-gray-400 leading-relaxed">
                  {selectedPlayer.age}세 • {selectedPlayer.serviceTime || "등록일수 미상"} • {selectedPlayer.draftYear ? `${selectedPlayer.draftYear}년 입단 (${careerYears}년차)` : "입단연도 미상"}
                </div>

                {/* 4행: 하단 현재 연봉 정보 및 비FA/FA 뱃지 */}
                <div className="flex items-center justify-between pt-2.5 border-t border-white/10 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <span className="text-gray-400 whitespace-nowrap font-sans">현재 연봉</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border whitespace-nowrap font-sans font-bold ${
                      isNonFA ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" : "bg-gold/15 text-gold border-gold/30"
                    }`}>
                      {isNonFA ? "비FA" : "FA 충족"}
                    </span>
                  </div>
                  <span className="font-bold text-gold whitespace-nowrap">
                    {formatKoreanSalary(currentSalaryWon)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-white/5 border border-dashed border-white/15 rounded-xl text-center text-xs text-gray-400 flex flex-col items-center justify-center gap-2">
                <span className="text-gray-300 font-medium">선수 정보가 비어 있습니다</span>
                <span className="text-[11px] text-gray-500">상단 DB 검색창에서 선수를 검색하거나, 샘플 선수를 직접 수기 등록해 보세요.</span>
                <button
                  type="button"
                  onClick={() => {
                    setSampleModalInitialPlayer(null);
                    setIsSampleModalOpen(true);
                  }}
                  className="mt-1 px-3 py-1.5 rounded-lg bg-gold/20 hover:bg-gold/30 text-gold border border-gold/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>+ 샘플/가상 선수 수기 등록하기</span>
                </button>
              </div>
            )}

            {/* 3. 목표 스탯 파라미터 슬라이더 설정 */}
            {selectedPlayer ? (
              <div>
                <div className="pb-2.5 mb-3.5 border-b border-white/10 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 shrink-0">
                      <Target className="w-4 h-4 text-gold shrink-0" />
                      <h3 className="text-sm sm:text-base font-bold text-white uppercase tracking-wider whitespace-nowrap">
                        {positionCategory === 'PITCHER' ? '투수 목표 스탯 파라미터' : '타자 목표 스탯 파라미터'}
                      </h3>
                    </div>
                    <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-white/10 text-gray-300 font-semibold whitespace-nowrap shrink-0">
                      {positionCategory === 'PITCHER' ? '투수 모델링' : positionCategory === 'CATCHER' ? '타자 (포수)' : `타자 (${getSinglePositionName(selectedPlayer, positionCategory)})`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-gray-400">
                    <span className="truncate text-gray-400 text-[11px]">목표 스탯 조정 시 예상 연봉이 실시간 계산됩니다</span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-white/5 text-gray-400 border border-white/10 whitespace-nowrap shrink-0 ml-auto">
                      슬라이더 조절 및 직접 수치 입력 가능
                    </span>
                  </div>
                </div>

                {/* [요구사항 3] 샘플 선수의 경우 기준 지표/비교 지표 카드 상단에 데이터 저장 버튼을 1개 만들고, 기준 지표, 비교 지표 값이 데이터베이스에 저장될 수 있게 구현 */}
                {isSamplePlayer && (
                  <div className="mb-4 bg-gradient-to-r from-amber-500/15 via-[#161a24] to-emerald-500/15 border border-gold/40 rounded-xl p-3 sm:p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-gold/20 border border-gold/40 flex items-center justify-center shrink-0">
                        <FlaskConical className="w-4 h-4 text-gold" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white">샘플 선수 지표 설정 모드</span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-gold/20 text-gold font-mono font-bold border border-gold/30">
                            {selectedPlayer.name}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-white/10 text-gray-300 font-mono">
                            {selectedPlayer.team} • {selectedPlayer.position}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-300 mt-0.5">
                          기준 지표와 비교 지표를 수동 입력 후, [데이터 저장] 버튼을 누르면 데이터베이스(Sample_Player_DB)에 영구 저장됩니다.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleSaveSampleStatsToDatabase}
                      disabled={isSavingSample}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-gold via-amber-400 to-amber-500 hover:from-amber-400 hover:to-gold text-black font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg shadow-gold/20 hover:scale-[1.02] active:scale-95 transition-all cursor-pointer disabled:opacity-50 shrink-0"
                      title="현재 설정된 기준 지표와 비교 지표 값을 데이터베이스에 저장합니다"
                    >
                      {isSavingSample ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-black" />
                          <span>데이터 저장 중...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-4 h-4 stroke-[2.5]" />
                          <span>데이터 저장</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {/* 1. 타자 렌더링 분기: 좌측(기준 지표) vs 우측(비교 지표) 2분할 레이아웃 */}
                {positionCategory !== 'PITCHER' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* [좌측 컬럼] 기준 지표 (Reference Stats) */}
                    <div className="bg-black/35 rounded-xl border border-white/10 p-4 flex flex-col justify-between gap-4 shadow-sm">
                      <div className="flex flex-col gap-3.5">
                        {/* 헤더 & 년도 드롭아웃 버튼 (샘플 선수는 연도 선택 버튼 제거, 수동 입력 모드 뱃지 표시) */}
                        <div className="flex items-center justify-between pb-3 border-b border-white/10 relative">
                          <div className="flex items-center gap-2">
                            <History className="w-4 h-4 text-gold shrink-0" />
                            <div>
                              <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                                기준 지표
                                <span className="text-[10px] font-normal text-gold">
                                  {isSamplePlayer ? "수동 설정" : "실적"}
                                </span>
                              </h4>
                            </div>
                          </div>

                          {!isSamplePlayer ? (
                            /* 일반 선수: 기준 연도 선택 드롭다운 */
                            <div className="relative" ref={yearDropdownRef}>
                              <button
                                type="button"
                                onClick={() => setIsYearDropdownOpen((prev) => !prev)}
                                className={`px-2.5 py-1.5 rounded-lg bg-[#1a202c] hover:bg-[#252e3e] border text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                                  baselineYear ? "border-gold/40 hover:border-gold text-white" : "border-amber-500 text-amber-300 animate-pulse"
                                }`}
                                title="기준 년도를 선택하여 해당 시즌의 DB 성적을 불러옵니다"
                              >
                                <Calendar className="w-3.5 h-3.5 text-gold shrink-0" />
                                <span>{baselineYear ? `${baselineYear}년` : "연도 선택"}</span>
                                <ChevronDown
                                  className={`w-3.5 h-3.5 text-gold transition-transform duration-200 ${
                                    isYearDropdownOpen ? "rotate-180" : ""
                                  }`}
                                />
                              </button>

                              {/* 드롭아웃 메뉴 */}
                              {isYearDropdownOpen && (
                                <div className="absolute right-0 top-full mt-1.5 w-44 bg-[#161a24] border border-white/20 rounded-xl shadow-2xl z-50 py-1 overflow-hidden backdrop-blur-md">
                                  <div className="px-3 py-1.5 text-[10px] font-bold text-gray-400 uppercase tracking-wider border-b border-white/10 flex items-center justify-between">
                                    <span>시즌 선택 (DB 연동)</span>
                                    <span className="text-gold font-mono text-[9px]">KBO</span>
                                  </div>
                                  <div className="max-h-52 overflow-y-auto py-1">
                                    {availableYears.map((yr) => {
                                      const isSelected = yr === baselineYear;
                                      const hasDb = playerDbRecords.some((r) => {
                                        const y = getValue(r, ["연도", "시즌", "year", "Year", "season"]);
                                        return Number(y) === yr;
                                      }) || selectedPlayer?.stats?.some((s) => s.year === yr);

                                      return (
                                        <button
                                          key={yr}
                                          type="button"
                                          onClick={() => handleSelectBaselineYear(yr)}
                                          className={`w-full px-3 py-2 text-xs flex items-center justify-between text-left transition-all cursor-pointer ${
                                            isSelected
                                              ? "bg-gold/20 text-gold font-bold"
                                              : "text-gray-300 hover:bg-white/10 hover:text-white"
                                          }`}
                                        >
                                          <div className="flex items-center gap-1.5">
                                            <span>{yr} 시즌</span>
                                            {yr === 2025 && (
                                              <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300">최근</span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            {hasDb && (
                                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-white/5 text-gray-400 font-mono">
                                                DB
                                              </span>
                                            )}
                                            {isSelected && <Check className="w-3.5 h-3.5 text-gold" />}
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : (
                            /* 샘플 선수: 연도 선택 버튼 제거 및 수동 모드 표시 */
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-gold/15 text-gold border border-gold/30">
                              기준 지표 수동 입력
                            </span>
                          )}
                        </div>

                        {!isSamplePlayer ? (
                          /* 일반 선수: DB 실적 카드형 렌더링 */
                          <>
                            {/* 시즌 안내 태그 & 로딩 인디케이터 */}
                            <div className="flex items-center justify-between text-[11px] bg-white/5 px-2.5 py-1.5 rounded-lg border border-white/5">
                              <div className="flex items-center gap-1.5 text-gray-300">
                                <span className="font-semibold text-white">
                                  {baselineYear ? `${baselineYear}년 실제 기록` : "연도 미선택 (연도를 선택하세요)"}
                                </span>
                                {!baselineYear ? (
                                  <span className="text-[10px] text-amber-400 font-medium">연도 선택 대기</span>
                                ) : isBaselineLoading ? (
                                  <Loader2 className="w-3 h-3 animate-spin text-gold" />
                                ) : effectiveBaselineStats?.hasDbRecord ? (
                                  <span className="text-[10px] text-emerald-400 font-medium">● DB 연동완료</span>
                                ) : (
                                  <span className="text-[10px] text-gray-400">참고치</span>
                                )}
                              </div>
                            </div>

                            {/* [요구사항 1]: 기준 지표 카드에 연봉을 직접 입력할 수 있는 입력칸 추가 */}
                            <BaselineSalaryInput
                              year={baselineYear}
                              salaryYear={baselineStats?.salaryYear ?? (baselineYear ? baselineYear + 1 : null)}
                              isSample={isSamplePlayer}
                              value={manualBaselineSalaryText}
                              onChange={setManualBaselineSalaryText}
                              salaryWon={effectiveBaselineSalaryWon}
                              isLoading={isBaselineLoading}
                              dbSalaryWon={baselineStats?.dbSalaryWon}
                            />

                            {/* 지표 리스트 (카드형 배치) */}
                            <div className="flex flex-col gap-2.5">
                              {/* 1. 기준 WAR */}
                              <div className="bg-black/40 p-3 rounded-lg border border-white/5 flex items-center justify-between">
                                <div>
                                  <div className="text-[11px] text-gray-400 font-medium">기준 승리기여도</div>
                                  <div className="text-sm font-bold text-white flex items-baseline gap-1">
                                    <span>WAR</span>
                                    <span className="text-base text-gold font-mono">
                                      {effectiveBaselineStats ? effectiveBaselineStats.war.toFixed(2) : "0.00"}
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-gray-300 border border-white/10">
                                  {!baselineYear ? "연도 미선택" : (effectiveBaselineStats?.war ?? 0) >= 4.5 ? "올스타/MVP급" : (effectiveBaselineStats?.war ?? 0) >= 3.0 ? "주전 주축급" : (effectiveBaselineStats?.war ?? 0) >= 1.5 ? "주전급" : "백업/교체급"}
                                </span>
                              </div>

                              {/* 1-2. 기준 출장 기록 (경기수 / 타석수) */}
                              <div className="bg-black/40 p-3 rounded-lg border border-white/5 flex items-center justify-between">
                                <div>
                                  <div className="text-[11px] text-gray-400 font-medium">출장 기록 (경기 / 타석)</div>
                                  <div className="text-sm font-bold text-white flex items-baseline gap-2">
                                    <span className="font-mono text-base text-sky-300">
                                      {effectiveBaselineStats && baselineYear ? (effectiveBaselineStats.games ?? 130) : 0} G
                                    </span>
                                    <span className="text-gray-500 font-mono text-xs">/</span>
                                    <span className="font-mono text-base text-amber-300">
                                      {effectiveBaselineStats && baselineYear ? (effectiveBaselineStats.pa ?? 450) : 0} PA
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20">
                                  {!baselineYear ? "연도 미선택" : (effectiveBaselineStats?.pa ?? 0) >= 446 ? "규정타석 충족" : (effectiveBaselineStats?.pa ?? 0) >= 300 ? "주전 라인업" : "백업/부분출장"}
                                </span>
                              </div>

                              {/* 2. 기준 wRC+ */}
                              <div className="bg-black/40 p-3 rounded-lg border border-white/5 flex items-center justify-between">
                                <div>
                                  <div className="text-[11px] text-gray-400 font-medium">조정 득점 생산력</div>
                                  <div className="text-sm font-bold text-white flex items-baseline gap-1">
                                    <span>wRC+</span>
                                    <span className="text-base text-amber-300 font-mono">
                                      {effectiveBaselineStats ? Number(effectiveBaselineStats.wrcPlus).toFixed(1) : "0.0"}
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                  {!baselineYear ? "연도 미선택" : (effectiveBaselineStats?.wrcPlus ?? 0) >= 135 ? "특급 (상위 5%)" : (effectiveBaselineStats?.wrcPlus ?? 0) >= 115 ? "리그 우수" : (effectiveBaselineStats?.wrcPlus ?? 0) >= 95 ? "리그 평균" : "평균 이하"}
                                </span>
                              </div>

                              {/* 3. 기준 OPS */}
                              <div className="bg-black/40 p-3 rounded-lg border border-white/5 flex items-center justify-between">
                                <div>
                                  <div className="text-[11px] text-gray-400 font-medium">출루율 + 장타율</div>
                                  <div className="text-sm font-bold text-white flex items-baseline gap-1">
                                    <span>OPS</span>
                                    <span className="text-base text-amber-300 font-mono">
                                      {effectiveBaselineStats ? effectiveBaselineStats.ops.toFixed(3) : "0.000"}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-right font-mono text-[11px] text-gray-400">
                                  {effectiveBaselineStats?.avg !== undefined && effectiveBaselineStats.avg > 0 && <span>.{Math.round(effectiveBaselineStats.avg * 1000)} 타율</span>}
                                  {effectiveBaselineStats?.hr !== undefined && effectiveBaselineStats.hr > 0 && <span className="ml-1.5">{effectiveBaselineStats.hr}홈런</span>}
                                </div>
                              </div>

                              {/* 4. 포지션별 전용 지표 */}
                              <div className="bg-gold/5 p-3 rounded-lg border border-gold/20 flex flex-col gap-2">
                                <div className="text-[10px] font-bold text-gold uppercase tracking-wider flex items-center justify-between">
                                  <span>
                                    {positionCategory === 'CATCHER' ? "포수 전용 수비 지표" : `${getSinglePositionName(selectedPlayer, positionCategory)} 프리미엄 지표`}
                                  </span>
                                  <span className="text-[9px] text-gray-400 font-mono">가산점 요소</span>
                                </div>

                                {positionCategory === 'CATCHER' ? (
                                  <div className="grid grid-cols-2 gap-2 text-xs">
                                    <div className="bg-black/30 p-2 rounded border border-white/5">
                                      <span className="text-[10px] text-gray-400 block">도루저지율 (CS%)</span>
                                      <span className="font-mono font-bold text-amber-300 text-sm">
                                        {effectiveBaselineStats?.csRate !== undefined ? `${effectiveBaselineStats.csRate.toFixed(1)}%` : "0.0%"}
                                      </span>
                                    </div>
                                    <div className="bg-black/30 p-2 rounded border border-white/5">
                                      <span className="text-[10px] text-gray-400 block">블로킹 (PB/9)</span>
                                      <span className="font-mono font-bold text-emerald-400 text-sm">
                                        {effectiveBaselineStats?.pb9 !== undefined ? effectiveBaselineStats.pb9.toFixed(2) : "0.00"}
                                      </span>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-2 gap-2 text-xs">
                                    <div className="bg-black/30 p-2 rounded border border-white/5">
                                      <span className="text-[10px] text-gray-400 block">수비 범위 (RF9)</span>
                                      <span className="font-mono font-bold text-emerald-400 text-sm">
                                        {effectiveBaselineStats?.rf9 !== undefined ? effectiveBaselineStats.rf9.toFixed(2) : "0.00"}
                                      </span>
                                    </div>
                                    <div className="bg-black/30 p-2 rounded border border-white/5">
                                      <span className="text-[10px] text-gray-400 block">순수 장타율 (ISO)</span>
                                      <span className="font-mono font-bold text-emerald-400 text-sm">
                                        {effectiveBaselineStats?.iso !== undefined ? effectiveBaselineStats.iso.toFixed(3) : "0.000"}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </>
                        ) : (
                          /* [요구사항 2] 샘플 선수: 기준 지표 수동 입력 슬라이더 / 직접 입력 */
                          <div className="flex flex-col gap-3.5">
                            {/* [요구사항 1]: 기준 지표 카드에 연봉을 직접 입력할 수 있는 입력칸 추가 */}
                            <BaselineSalaryInput
                              year={baselineYear}
                              salaryYear={baselineStats?.salaryYear ?? (baselineYear ? baselineYear + 1 : null)}
                              isSample={isSamplePlayer}
                              value={manualBaselineSalaryText}
                              onChange={setManualBaselineSalaryText}
                              salaryWon={effectiveBaselineSalaryWon}
                              isLoading={isBaselineLoading}
                              dbSalaryWon={baselineStats?.dbSalaryWon}
                            />

                            <div className="flex items-center justify-between text-[11px] bg-gold/10 px-2.5 py-1.5 rounded-lg border border-gold/20">
                              <span className="font-semibold text-gold">기준 실적 스탯 직접 조절</span>
                              <span className="text-[10px] text-gold/80">슬라이더 및 수치 조절</span>
                            </div>

                            {/* 기준 WAR */}
                            <StatInputSlider
                              label="기준 WAR (승리기여도)"
                              subLabel={<span className="text-[10px] text-gold/80">기준값</span>}
                              unit="WAR"
                              value={sampleBaselineWar}
                              onChange={setSampleBaselineWar}
                              min={-0.5}
                              max={10}
                              step={0.01}
                              digits={2}
                              allowNegative={true}
                              themeColor="gold"
                              ticks={[
                                { text: "-0.50" },
                                { text: "4.50 (올스타)" },
                                { text: "10.00 (MVP)" },
                              ]}
                            />

                            {/* 기준 경기수 (G) */}
                            <StatInputSlider
                              label="기준 경기수 (G)"
                              subLabel={<span className="text-[10px] text-amber-400/80">기준값</span>}
                              unit="G"
                              value={sampleBaselineGames}
                              onChange={setSampleBaselineGames}
                              min={10}
                              max={144}
                              step={1}
                              digits={0}
                              themeColor="amber"
                              ticks={[
                                { text: "10" },
                                { text: "72" },
                                { text: "144 (전경기)" },
                              ]}
                            />

                            {/* 기준 타석수 (PA) */}
                            <StatInputSlider
                              label="기준 타석수 (PA)"
                              subLabel={<span className="text-[10px] text-amber-400/80">기준값</span>}
                              unit="PA"
                              value={sampleBaselinePa}
                              onChange={setSampleBaselinePa}
                              min={50}
                              max={650}
                              step={5}
                              digits={0}
                              themeColor="amber"
                              ticks={[
                                { text: "50" },
                                { text: "446 (규정타석)" },
                                { text: "600+" },
                              ]}
                            />

                            {/* 기준 wRC+ */}
                            <StatInputSlider
                              label="기준 wRC+ (득점 생산력)"
                              subLabel={<span className="text-[10px] text-amber-400/80">기준값</span>}
                              unit="wRC+"
                              value={sampleBaselineWrcPlus}
                              onChange={setSampleBaselineWrcPlus}
                              min={20}
                              max={200}
                              step={0.1}
                              digits={1}
                              themeColor="amber"
                              ticks={[
                                { text: "20" },
                                { text: "100.0 (평균)" },
                                { text: "160.0 (MVP)" },
                              ]}
                            />

                            {/* 기준 OPS */}
                            <StatInputSlider
                              label="기준 OPS (출루율+장타율)"
                              subLabel={<span className="text-[10px] text-amber-400/80">기준값</span>}
                              unit="OPS"
                              value={sampleBaselineOps}
                              onChange={setSampleBaselineOps}
                              min={0.400}
                              max={1.100}
                              step={0.005}
                              digits={3}
                              themeColor="amber"
                              ticks={[
                                { text: "0.400" },
                                { text: "0.800 (중심)" },
                                { text: "1.000+" },
                              ]}
                            />

                            {/* 기준 포지션별 지표 */}
                            {positionCategory === 'CATCHER' ? (
                              <>
                                <StatInputSlider
                                  label="기준 도루저지율 (CS%)"
                                  subLabel={<span className="text-[10px] text-amber-400/80">기준값</span>}
                                  unit="%"
                                  value={sampleBaselineCsRate}
                                  onChange={setSampleBaselineCsRate}
                                  min={10}
                                  max={50}
                                  step={0.5}
                                  digits={1}
                                  themeColor="amber"
                                  ticks={[
                                    { text: "10.0%" },
                                    { text: "30.0% (평균)" },
                                    { text: "45.0% (특급)" },
                                  ]}
                                />
                                <StatInputSlider
                                  label="기준 블로킹 (PB/9)"
                                  subLabel={<span className="text-[10px] text-amber-400/80">기준값</span>}
                                  unit="PB/9"
                                  value={sampleBaselinePb9}
                                  onChange={setSampleBaselinePb9}
                                  min={0.10}
                                  max={0.90}
                                  step={0.01}
                                  digits={2}
                                  themeColor="amber"
                                  ticks={[
                                    { text: "0.20 (철벽)", highlight: true },
                                    { text: "0.38 (평균)" },
                                    { text: "0.75" },
                                  ]}
                                />
                              </>
                            ) : (
                              <>
                                <StatInputSlider
                                  label="기준 수비 범위 (RF9)"
                                  subLabel={<span className="text-[10px] text-emerald-400/80">기준값</span>}
                                  unit="RF9"
                                  value={sampleBaselineRf9}
                                  onChange={setSampleBaselineRf9}
                                  min={1.00}
                                  max={6.00}
                                  step={0.05}
                                  digits={2}
                                  themeColor="emerald"
                                  ticks={[
                                    { text: "2.00" },
                                    { text: "3.85 (평균)" },
                                    { text: "5.20 (특급)" },
                                  ]}
                                />
                                <StatInputSlider
                                  label="기준 순수 장타율 (ISO)"
                                  subLabel={<span className="text-[10px] text-emerald-400/80">기준값</span>}
                                  unit="ISO"
                                  value={sampleBaselineIso}
                                  onChange={setSampleBaselineIso}
                                  min={0.050}
                                  max={0.350}
                                  step={0.005}
                                  digits={3}
                                  themeColor="emerald"
                                  ticks={[
                                    { text: "0.100 (단타)" },
                                    { text: "0.165 (중장)" },
                                    { text: "0.260+ (거포)" },
                                  ]}
                                />
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {/* 하단: 기준 스탯을 비교 지표로 복사 버튼 */}
                      <button
                        type="button"
                        onClick={handleApplyBaselineToComparison}
                        className="w-full py-2 px-3 rounded-lg bg-gold/15 hover:bg-gold/25 border border-gold/30 text-gold text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm mt-1"
                        title="현재 설정된 기준 실적 스탯을 우측 비교 지표 슬라이더에 그대로 복사합니다"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>기준 스탯을 비교 지표로 가져오기</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* [우측 컬럼] 비교 지표 (Comparison Stats / Sliders) */}
                    <div className="bg-black/35 rounded-xl border border-white/10 p-4 flex flex-col gap-3.5 shadow-sm">
                      {/* [요구사항 1] 비교지표에도 연도 선택 버튼 추가 (샘플 선수는 제외) */}
                      <div className="flex items-center justify-between pb-3 border-b border-white/10">
                        <div className="flex items-center gap-2">
                          <SlidersHorizontal className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div>
                            <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                              비교 지표
                              <span className="text-[10px] font-normal text-emerald-400">
                                {isSamplePlayer ? "수동 설정" : "시뮬레이션"}
                              </span>
                            </h4>
                          </div>
                        </div>

                        {!isSamplePlayer ? (
                          /* 일반 선수: 비교 연도 선택 드롭다운 버튼 */
                          <div className="relative" ref={compYearDropdownRef}>
                            <button
                              type="button"
                              onClick={() => setIsCompYearDropdownOpen((prev) => !prev)}
                              className={`px-2.5 py-1.5 rounded-lg bg-[#1a202c] hover:bg-[#252e3e] border text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                                comparisonYear ? "border-emerald-500/40 hover:border-emerald-400 text-white" : "border-emerald-500/70 text-emerald-300 animate-pulse"
                              }`}
                              title="비교 연도를 선택하여 해당 시즌의 DB 성적을 비교 지표로 불러옵니다"
                            >
                              <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>{comparisonYear ? `${comparisonYear}년` : "연도 선택"}</span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 text-emerald-400 transition-transform duration-200 ${
                                  isCompYearDropdownOpen ? "rotate-180" : ""
                                }`}
                              />
                            </button>

                            {/* 비교 연도 드롭아웃 메뉴 */}
                            {isCompYearDropdownOpen && (
                              <div className="absolute right-0 top-full mt-1.5 w-44 bg-[#161a24] border border-white/20 rounded-xl shadow-2xl z-50 py-1 overflow-hidden backdrop-blur-md">
                                <div className="px-3 py-1.5 text-[10px] font-bold text-gray-400 uppercase tracking-wider border-b border-white/10 flex items-center justify-between">
                                  <span>비교 시즌 선택 (DB 연동)</span>
                                  <span className="text-emerald-400 font-mono text-[9px]">KBO</span>
                                </div>
                                <div className="max-h-52 overflow-y-auto py-1">
                                  {availableYears.map((yr) => {
                                    const isSelected = yr === comparisonYear;
                                    const hasDb = playerDbRecords.some((r) => {
                                      const y = getValue(r, ["연도", "시즌", "year", "Year", "season"]);
                                      return Number(y) === yr;
                                    }) || selectedPlayer?.stats?.some((s) => s.year === yr);

                                    return (
                                      <button
                                        key={yr}
                                        type="button"
                                        onClick={() => handleSelectComparisonYear(yr)}
                                        className={`w-full px-3 py-2 text-xs flex items-center justify-between text-left transition-all cursor-pointer ${
                                          isSelected
                                            ? "bg-emerald-500/20 text-emerald-300 font-bold"
                                            : "text-gray-300 hover:bg-white/10 hover:text-white"
                                        }`}
                                      >
                                        <div className="flex items-center gap-1.5">
                                          <span>{yr} 시즌</span>
                                          {yr === 2025 && (
                                            <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300">최근</span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          {hasDb && (
                                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-white/5 text-gray-400 font-mono">
                                              DB
                                            </span>
                                          )}
                                          {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          /* 샘플 선수: 연도 선택 버튼 미표시, 수동 안내 뱃지 */
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 whitespace-nowrap">
                            비교 지표 수동 입력
                          </span>
                        )}
                      </div>

                      {/* 슬라이더 1: 목표 WAR */}
                      <StatInputSlider
                        label="목표 WAR (승리기여도)"
                        subLabel={
                          baselineYear ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.war.toFixed(2) ?? "0.00"})대비</span>
                              {renderDeltaBadge(targetWar - (effectiveBaselineStats?.war ?? 0), (v) => v.toFixed(2))}
                            </div>
                          ) : undefined
                        }
                        unit="WAR"
                        value={targetWar}
                        onChange={setTargetWar}
                        min={-0.5}
                        max={10}
                        step={0.01}
                        digits={2}
                        allowNegative={true}
                        themeColor="gold"
                        ticks={[
                          { text: "-0.50" },
                          { text: "4.50 (올스타)" },
                          { text: "10.00 (MVP)" },
                        ]}
                      />

                      {/* 슬라이더: 목표 경기수 (G) */}
                      <StatInputSlider
                        label="목표 경기수 (G)"
                        subLabel={
                          baselineYear ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.games ?? 130}G)대비</span>
                              {renderDeltaBadge(targetGames - (effectiveBaselineStats?.games ?? 130), (v) => `${Math.round(v)}G`)}
                            </div>
                          ) : undefined
                        }
                        unit="G"
                        value={targetGames}
                        onChange={setTargetGames}
                        min={10}
                        max={144}
                        step={1}
                        digits={0}
                        themeColor="amber"
                        ticks={[
                          { text: "10" },
                          { text: "72" },
                          { text: "144 (전경기)" },
                        ]}
                      />

                      {/* 슬라이더: 목표 타석수 (PA) */}
                      <StatInputSlider
                        label="목표 타석수 (PA)"
                        subLabel={
                          baselineYear ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.pa ?? 450}PA)대비</span>
                              {renderDeltaBadge(targetPa - (effectiveBaselineStats?.pa ?? 450), (v) => `${Math.round(v)}PA`)}
                            </div>
                          ) : undefined
                        }
                        unit="PA"
                        value={targetPa}
                        onChange={setTargetPa}
                        min={50}
                        max={650}
                        step={5}
                        digits={0}
                        themeColor="amber"
                        ticks={[
                          { text: "50" },
                          { text: "446 (규정타석)" },
                          { text: "600+" },
                        ]}
                      />

                      {/* 슬라이더 2: 조정 득점 생산력 (wRC+) */}
                      <StatInputSlider
                        label="wRC+ (득점 생산력)"
                        subLabel={
                          baselineYear ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-gray-400">기준({(effectiveBaselineStats?.wrcPlus ?? 0).toFixed(1)})대비</span>
                              {renderDeltaBadge(hitterWrcPlus - (effectiveBaselineStats?.wrcPlus ?? 0), (v) => `${Number(v).toFixed(1)}`)}
                            </div>
                          ) : undefined
                        }
                        unit="wRC+"
                        value={hitterWrcPlus}
                        onChange={setHitterWrcPlus}
                        min={0}
                        max={200}
                        step={0.1}
                        digits={1}
                        themeColor="amber"
                        ticks={[
                          { text: "0" },
                          { text: "100.0 (평균)" },
                          { text: "160.0 (MVP)" },
                        ]}
                      />

                      {/* 슬라이더 3: 목표 OPS */}
                      <StatInputSlider
                        label="목표 OPS (출루율+장타율)"
                        subLabel={
                          baselineYear ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.ops.toFixed(3) ?? "0.000"})대비</span>
                              {renderDeltaBadge(hitterOps - (effectiveBaselineStats?.ops ?? 0), (v) => v.toFixed(3))}
                            </div>
                          ) : undefined
                        }
                        unit="OPS"
                        value={hitterOps}
                        onChange={setHitterOps}
                        min={0.000}
                        max={1.100}
                        step={0.005}
                        digits={3}
                        themeColor="amber"
                        ticks={[
                          { text: "0.000" },
                          { text: "0.800 (중심)" },
                          { text: "1.000+" },
                        ]}
                      />

                      {/* 포지션 프리미엄 슬라이더 (포수 또는 내외야수) */}
                      {positionCategory === 'CATCHER' ? (
                        <>
                          <StatInputSlider
                            label="도루저지율 (CS%)"
                            subLabel={
                              baselineYear ? (
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.csRate?.toFixed(1) ?? "0.0"}%)대비</span>
                                  {renderDeltaBadge(catcherCsRate - (effectiveBaselineStats?.csRate ?? 0), (v) => `${v.toFixed(1)}%`)}
                                </div>
                              ) : undefined
                            }
                            unit="%"
                            value={catcherCsRate}
                            onChange={setCatcherCsRate}
                            min={0}
                            max={50}
                            step={0.5}
                            digits={1}
                            themeColor="amber"
                            ticks={[
                              { text: "0%" },
                              { text: "30.0% (평균)" },
                              { text: "45.0% (특급)" },
                            ]}
                          />

                          <StatInputSlider
                            label="블로킹 지표 (PB/9)"
                            subLabel={
                              baselineYear ? (
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.pb9?.toFixed(2) ?? "0.00"})대비</span>
                                  {renderDeltaBadge(catcherPb9 - (effectiveBaselineStats?.pb9 ?? 0), (v) => v.toFixed(2), true)}
                                </div>
                              ) : undefined
                            }
                            unit="PB/9"
                            value={catcherPb9}
                            onChange={setCatcherPb9}
                            min={0.00}
                            max={0.90}
                            step={0.01}
                            digits={2}
                            themeColor="amber"
                            ticks={[
                              { text: "0.00" },
                              { text: "0.38 (평균)" },
                              { text: "0.75" },
                            ]}
                          />
                        </>
                      ) : (
                        <>
                          <StatInputSlider
                            label="수비 범위 지표 (RF9)"
                            subLabel={
                              baselineYear ? (
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.rf9?.toFixed(2) ?? "0.00"})대비</span>
                                  {renderDeltaBadge(fielderRf9 - (effectiveBaselineStats?.rf9 ?? 0), (v) => v.toFixed(2))}
                                </div>
                              ) : undefined
                            }
                            unit="RF9"
                            value={fielderRf9}
                            onChange={setFielderRf9}
                            min={0.00}
                            max={6.00}
                            step={0.05}
                            digits={2}
                            themeColor="emerald"
                            ticks={[
                              { text: "0.00" },
                              { text: "3.85 (평균)" },
                              { text: "5.20 (특급)" },
                            ]}
                          />

                          <StatInputSlider
                            label="순수 장타율 (ISO)"
                            subLabel={
                              baselineYear ? (
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.iso?.toFixed(3) ?? "0.000"})대비</span>
                                  {renderDeltaBadge(fielderIso - (effectiveBaselineStats?.iso ?? 0), (v) => v.toFixed(3))}
                                </div>
                              ) : undefined
                            }
                            unit="ISO"
                            value={fielderIso}
                            onChange={setFielderIso}
                            min={0.000}
                            max={0.350}
                            step={0.005}
                            digits={3}
                            themeColor="emerald"
                            ticks={[
                              { text: "0.000" },
                              { text: "0.165 (중장)" },
                              { text: "0.260+ (거포)" },
                            ]}
                          />
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  /* 2. 투수 렌더링 분기: 좌측(기준 지표) vs 우측(비교 지표) 2분할 카드 레이아웃 */
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* [좌측 컬럼] 기준 지표 (Reference Stats) */}
                    <div className="bg-black/35 rounded-xl border border-white/10 p-4 flex flex-col justify-between gap-4 shadow-sm">
                      <div className="flex flex-col gap-3.5">
                        {/* 헤더 & 년도 드롭아웃 버튼 (샘플 선수는 연도 선택 버튼 제거, 수동 입력 모드 뱃지 표시) */}
                        <div className="flex items-center justify-between pb-3 border-b border-white/10 relative">
                          <div className="flex items-center gap-2">
                            <History className="w-4 h-4 text-gold shrink-0" />
                            <div>
                              <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                                기준 지표
                                <span className="text-[10px] font-normal text-gold">
                                  {isSamplePlayer ? "수동 설정" : "실적"}
                                </span>
                              </h4>
                            </div>
                          </div>

                          {!isSamplePlayer ? (
                            /* 일반 선수: 기준 연도 선택 드롭다운 */
                            <div className="relative" ref={yearDropdownRef}>
                              <button
                                type="button"
                                onClick={() => setIsYearDropdownOpen((prev) => !prev)}
                                className={`px-2.5 py-1.5 rounded-lg bg-[#1a202c] hover:bg-[#252e3e] border text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                                  baselineYear ? "border-gold/40 hover:border-gold text-white" : "border-amber-500 text-amber-300 animate-pulse"
                                }`}
                                title="기준 년도를 선택하여 해당 시즌의 DB 성적을 불러옵니다"
                              >
                                <Calendar className="w-3.5 h-3.5 text-gold shrink-0" />
                                <span>{baselineYear ? `${baselineYear}년` : "연도 선택"}</span>
                                <ChevronDown
                                  className={`w-3.5 h-3.5 text-gold transition-transform duration-200 ${
                                    isYearDropdownOpen ? "rotate-180" : ""
                                  }`}
                                />
                              </button>

                              {/* 드롭아웃 메뉴 */}
                              {isYearDropdownOpen && (
                                <div className="absolute right-0 top-full mt-1.5 w-44 bg-[#161a24] border border-white/20 rounded-xl shadow-2xl z-50 py-1 overflow-hidden backdrop-blur-md">
                                  <div className="px-3 py-1.5 text-[10px] font-bold text-gray-400 uppercase tracking-wider border-b border-white/10 flex items-center justify-between">
                                    <span>시즌 선택 (DB 연동)</span>
                                    <span className="text-gold font-mono text-[9px]">KBO</span>
                                  </div>
                                  <div className="max-h-52 overflow-y-auto py-1">
                                    {availableYears.map((yr) => {
                                      const isSelected = yr === baselineYear;
                                      const hasDb = playerDbRecords.some((r) => {
                                        const y = getValue(r, ["연도", "시즌", "year", "Year", "season"]);
                                        return Number(y) === yr;
                                      }) || selectedPlayer?.stats?.some((s) => s.year === yr);

                                      return (
                                        <button
                                          key={yr}
                                          type="button"
                                          onClick={() => handleSelectBaselineYear(yr)}
                                          className={`w-full px-3 py-2 text-xs flex items-center justify-between text-left transition-all cursor-pointer ${
                                            isSelected
                                              ? "bg-gold/20 text-gold font-bold"
                                              : "text-gray-300 hover:bg-white/10 hover:text-white"
                                          }`}
                                        >
                                          <div className="flex items-center gap-1.5">
                                            <span>{yr} 시즌</span>
                                            {yr === 2025 && (
                                              <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300">최근</span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            {hasDb && (
                                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-white/5 text-gray-400 font-mono">
                                                DB
                                              </span>
                                            )}
                                            {isSelected && <Check className="w-3.5 h-3.5 text-gold" />}
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : (
                            /* 샘플 선수: 연도 선택 버튼 제거 및 수동 모드 표시 */
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-gold/15 text-gold border border-gold/30">
                              기준 지표 수동 입력
                            </span>
                          )}
                        </div>

                        {!isSamplePlayer ? (
                          /* 일반 선수: DB 실적 카드형 렌더링 */
                          <>
                            {/* 시즌 안내 태그 & 로딩 인디케이터 */}
                            <div className="flex items-center justify-between text-[11px] bg-white/5 px-2.5 py-1.5 rounded-lg border border-white/5">
                              <div className="flex items-center gap-1.5 text-gray-300">
                                <span className="font-semibold text-white">
                                  {baselineYear ? `${baselineYear}년 실제 기록` : "연도 미선택 (연도를 선택하세요)"}
                                </span>
                                {!baselineYear ? (
                                  <span className="text-[10px] text-amber-400 font-medium">연도 선택 대기</span>
                                ) : isBaselineLoading ? (
                                  <Loader2 className="w-3 h-3 animate-spin text-gold" />
                                ) : effectiveBaselineStats?.hasDbRecord ? (
                                  <span className="text-[10px] text-emerald-400 font-medium">● DB 연동완료</span>
                                ) : (
                                  <span className="text-[10px] text-gray-400">참고치</span>
                                )}
                              </div>
                            </div>

                            {/* [요구사항 1]: 기준 지표 카드에 연봉을 직접 입력할 수 있는 입력칸 추가 */}
                            <BaselineSalaryInput
                              year={baselineYear}
                              salaryYear={baselineStats?.salaryYear ?? (baselineYear ? baselineYear + 1 : null)}
                              isSample={isSamplePlayer}
                              value={manualBaselineSalaryText}
                              onChange={setManualBaselineSalaryText}
                              salaryWon={effectiveBaselineSalaryWon}
                              isLoading={isBaselineLoading}
                              dbSalaryWon={baselineStats?.dbSalaryWon}
                            />

                            {/* 지표 리스트 (카드형 배치 4개) */}
                            <div className="flex flex-col gap-2.5">
                              {/* 1. 기준 WAR */}
                              <div className="bg-black/40 p-3 rounded-lg border border-white/5 flex items-center justify-between">
                                <div>
                                  <div className="text-[11px] text-gray-400 font-medium">기준 승리기여도</div>
                                  <div className="text-sm font-bold text-white flex items-baseline gap-1">
                                    <span>WAR</span>
                                    <span className="text-base text-gold font-mono">
                                      {effectiveBaselineStats ? effectiveBaselineStats.war.toFixed(2) : "0.00"}
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-gray-300 border border-white/10">
                                  {!baselineYear ? "연도 미선택" : (effectiveBaselineStats?.war ?? 0) >= 4.5 ? "에이스/MVP급" : (effectiveBaselineStats?.war ?? 0) >= 3.0 ? "선발 로테이션/필승조" : (effectiveBaselineStats?.war ?? 0) >= 1.5 ? "1군 전력급" : "대체/불펜급"}
                                </span>
                              </div>

                              {/* 1-2. 기준 등판 경기수 (G) */}
                              <div className="bg-black/40 p-3 rounded-lg border border-white/5 flex items-center justify-between">
                                <div>
                                  <div className="text-[11px] text-gray-400 font-medium">등판 경기수 (G)</div>
                                  <div className="text-sm font-bold text-white flex items-baseline gap-1">
                                    <span>등판</span>
                                    <span className="text-base text-sky-300 font-mono">
                                      {effectiveBaselineStats && baselineYear ? (effectiveBaselineStats.games ?? 0) : 0} G
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20">
                                  {!baselineYear ? "연도 미선택" : (effectiveBaselineStats?.games ?? 0) >= 55 ? "마당쇠/철완" : (effectiveBaselineStats?.games ?? 0) >= 25 ? "정규 로테이션" : "간헐 등판"}
                                </span>
                              </div>

                              {/* 2. 기준 투구 이닝 (IP) */}
                              <div className="bg-black/40 p-3 rounded-lg border border-white/5 flex items-center justify-between">
                                <div>
                                  <div className="text-[11px] text-gray-400 font-medium">소화 이닝 (IP)</div>
                                  <div className="text-sm font-bold text-white flex items-baseline gap-1">
                                    <span>이닝</span>
                                    <span className="text-base text-sky-300 font-mono">
                                      {effectiveBaselineStats && baselineYear ? (effectiveBaselineStats.innings ?? 0) : 0} IP
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20">
                                  {!baselineYear ? "연도 미선택" : (effectiveBaselineStats?.innings ?? 0) >= 170 ? "에이스 이닝이터" : (effectiveBaselineStats?.innings ?? 0) >= 130 ? "규정이닝 선발" : (effectiveBaselineStats?.innings ?? 0) >= 60 ? "핵심 불펜/계투" : "추격조/대체"}
                                </span>
                              </div>

                              {/* 3. 기준 평균자책점 (ERA) */}
                              <div className="bg-black/40 p-3 rounded-lg border border-white/5 flex items-center justify-between">
                                <div>
                                  <div className="text-[11px] text-gray-400 font-medium">평균자책점 (ERA)</div>
                                  <div className="text-sm font-bold text-white flex items-baseline gap-1">
                                    <span>ERA</span>
                                    <span className="text-base text-emerald-400 font-mono">
                                      {effectiveBaselineStats && baselineYear && effectiveBaselineStats.era !== undefined ? effectiveBaselineStats.era.toFixed(2) : "0.00"}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex flex-col items-end gap-1">
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                                    {!baselineYear ? "연도 미선택" : (effectiveBaselineStats?.era ?? 0) <= 2.50 ? "특급 (상위 3%)" : (effectiveBaselineStats?.era ?? 0) <= 3.50 ? "리그 우수" : (effectiveBaselineStats?.era ?? 0) <= 4.50 ? "리그 평균" : "평균 이상 실점"}
                                  </span>
                                  <span className="text-[9px] text-gray-400">낮을수록 우수 ▼</span>
                                </div>
                              </div>

                              {/* 4. 기준 이닝당 출루허용률 (WHIP) */}
                              <div className="bg-black/40 p-3 rounded-lg border border-white/5 flex items-center justify-between">
                                <div>
                                  <div className="text-[11px] text-gray-400 font-medium">이닝당 출루허용률 (WHIP)</div>
                                  <div className="text-sm font-bold text-white flex items-baseline gap-1">
                                    <span>WHIP</span>
                                    <span className="text-base text-emerald-400 font-mono">
                                      {effectiveBaselineStats && baselineYear && effectiveBaselineStats.whip !== undefined ? effectiveBaselineStats.whip.toFixed(2) : "0.00"}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex flex-col items-end gap-1">
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                                    {!baselineYear ? "연도 미선택" : (effectiveBaselineStats?.whip ?? 0) <= 1.05 ? "철벽 억제력" : (effectiveBaselineStats?.whip ?? 0) <= 1.25 ? "안정권" : "출루 허용률 보통"}
                                  </span>
                                  {effectiveBaselineStats?.wls && (
                                    <span className="text-[9px] text-gray-400 font-mono">{effectiveBaselineStats.wls}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </>
                        ) : (
                          /* 샘플 선수: 기준 지표 수동 입력 슬라이더 / 직접 입력 */
                          <div className="flex flex-col gap-3.5">
                            {/* [요구사항 1]: 기준 지표 카드에 연봉을 직접 입력할 수 있는 입력칸 추가 */}
                            <BaselineSalaryInput
                              year={baselineYear}
                              salaryYear={baselineStats?.salaryYear ?? (baselineYear ? baselineYear + 1 : null)}
                              isSample={isSamplePlayer}
                              value={manualBaselineSalaryText}
                              onChange={setManualBaselineSalaryText}
                              salaryWon={effectiveBaselineSalaryWon}
                              isLoading={isBaselineLoading}
                              dbSalaryWon={baselineStats?.dbSalaryWon}
                            />

                            <div className="flex items-center justify-between text-[11px] bg-gold/10 px-2.5 py-1.5 rounded-lg border border-gold/20">
                              <span className="font-semibold text-gold">기준 실적 스탯 직접 조절</span>
                              <span className="text-[10px] text-gold/80">슬라이더 및 수치 조절</span>
                            </div>

                            {/* 기준 WAR */}
                            <StatInputSlider
                              label="기준 WAR (승리기여도)"
                              subLabel={<span className="text-[10px] text-gold/80">기준값</span>}
                              unit="WAR"
                              value={sampleBaselineWar}
                              onChange={setSampleBaselineWar}
                              min={-0.5}
                              max={10}
                              step={0.01}
                              digits={2}
                              allowNegative={true}
                              themeColor="gold"
                              ticks={[
                                { text: "-0.50" },
                                { text: "4.50 (에이스)" },
                                { text: "10.00 (MVP)" },
                              ]}
                            />

                            {/* 기준 등판 경기수 (G) */}
                            <StatInputSlider
                              label="기준 등판 경기수 (G)"
                              subLabel={<span className="text-[10px] text-sky-400/80">기준값</span>}
                              unit="G"
                              value={sampleBaselineGames}
                              onChange={setSampleBaselineGames}
                              min={5}
                              max={85}
                              step={1}
                              digits={0}
                              themeColor="sky"
                              ticks={[
                                { text: "5" },
                                { text: "30 (선발)" },
                                { text: "65 (불펜)" },
                              ]}
                            />

                            {/* 기준 투구 이닝 (IP) */}
                            <StatInputSlider
                              label="기준 투구 이닝 (IP)"
                              subLabel={<span className="text-[10px] text-sky-400/80">기준값</span>}
                              unit="이닝"
                              value={sampleBaselineInnings}
                              onChange={setSampleBaselineInnings}
                              min={30}
                              max={200}
                              step={5}
                              digits={0}
                              themeColor="sky"
                              ticks={[
                                { text: "50 (불펜)" },
                                { text: "135 (선발)" },
                                { text: "180 (이닝이터)" },
                              ]}
                            />

                            {/* 기준 평균자책점 (ERA) */}
                            <StatInputSlider
                              label="기준 평균자책점 (ERA)"
                              subLabel={
                                <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/15 px-1.5 py-0.5 rounded border border-emerald-500/30">
                                  낮을수록 우수 ▼
                                </span>
                              }
                              unit="ERA"
                              value={sampleBaselineEra}
                              onChange={setSampleBaselineEra}
                              min={1.50}
                              max={6.50}
                              step={0.05}
                              digits={2}
                              themeColor="sky"
                              ticks={[
                                { text: "1.50 (특급)", highlight: true },
                                { text: "3.50 (평균)" },
                                { text: "6.00" },
                              ]}
                            />

                            {/* 기준 출루허용률 (WHIP) */}
                            <StatInputSlider
                              label="기준 출루허용률 (WHIP)"
                              subLabel={
                                <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/15 px-1.5 py-0.5 rounded border border-emerald-500/30">
                                  낮을수록 우수 ▼
                                </span>
                              }
                              unit="WHIP"
                              value={sampleBaselineWhip}
                              onChange={setSampleBaselineWhip}
                              min={0.80}
                              max={1.80}
                              step={0.01}
                              digits={2}
                              themeColor="sky"
                              ticks={[
                                { text: "0.90 (최정상)", highlight: true },
                                { text: "1.22 (준수)" },
                                { text: "1.60" },
                              ]}
                            />
                          </div>
                        )}
                      </div>

                      {/* 하단: 기준 스탯을 비교 지표로 복사 버튼 */}
                      <button
                        type="button"
                        onClick={handleApplyBaselineToComparison}
                        className="w-full py-2 px-3 rounded-lg bg-gold/15 hover:bg-gold/25 border border-gold/30 text-gold text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm mt-1"
                        title="현재 설정된 기준 실적 스탯을 우측 비교 지표 슬라이더에 그대로 복사합니다"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>기준 스탯을 비교 지표로 가져오기</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* [우측 컬럼] 비교 지표 (Comparison Stats / Sliders) */}
                    <div className="bg-black/35 rounded-xl border border-white/10 p-4 flex flex-col gap-3.5 shadow-sm">
                      {/* 비교지표 연도 선택 버튼 (샘플 선수는 제외) */}
                      <div className="flex items-center justify-between pb-3 border-b border-white/10">
                        <div className="flex items-center gap-2">
                          <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0" />
                          <div>
                            <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                              비교 지표
                              <span className="text-[10px] font-normal text-sky-400">
                                {isSamplePlayer ? "수동 설정" : "시뮬레이션"}
                              </span>
                            </h4>
                          </div>
                        </div>

                        {!isSamplePlayer ? (
                          /* 일반 선수: 비교 연도 선택 드롭다운 */
                          <div className="relative" ref={compYearDropdownRef}>
                            <button
                              type="button"
                              onClick={() => setIsCompYearDropdownOpen((prev) => !prev)}
                              className={`px-2.5 py-1.5 rounded-lg bg-[#1a202c] hover:bg-[#252e3e] border text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                                comparisonYear ? "border-sky-500/40 hover:border-sky-400 text-white" : "border-sky-500/70 text-sky-300 animate-pulse"
                              }`}
                              title="비교할 KBO 시즌을 선택하면 해당 시즌의 실적 스탯이 슬라이더에 즉시 반영됩니다"
                            >
                              <Calendar className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                              <span>{comparisonYear ? `${comparisonYear}년` : "연도 선택"}</span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 text-sky-400 transition-transform duration-200 ${
                                  isCompYearDropdownOpen ? "rotate-180" : ""
                                }`}
                              />
                            </button>

                            {/* 비교 연도 드롭아웃 메뉴 */}
                            {isCompYearDropdownOpen && (
                              <div className="absolute right-0 top-full mt-1.5 w-44 bg-[#161a24] border border-white/20 rounded-xl shadow-2xl z-50 py-1 overflow-hidden backdrop-blur-md">
                                <div className="px-3 py-1.5 text-[10px] font-bold text-gray-400 uppercase tracking-wider border-b border-white/10 flex items-center justify-between">
                                  <span>비교 시즌 선택 (DB 연동)</span>
                                  <span className="text-sky-400 font-mono text-[9px]">KBO</span>
                                </div>
                                <div className="max-h-52 overflow-y-auto py-1">
                                  {availableYears.map((yr) => {
                                    const isSelected = yr === comparisonYear;
                                    const hasDb = playerDbRecords.some((r) => {
                                      const y = getValue(r, ["연도", "시즌", "year", "Year", "season"]);
                                      return Number(y) === yr;
                                    }) || selectedPlayer?.stats?.some((s) => s.year === yr);

                                    return (
                                      <button
                                        key={yr}
                                        type="button"
                                        onClick={() => handleSelectComparisonYear(yr)}
                                        className={`w-full px-3 py-2 text-xs flex items-center justify-between text-left transition-all cursor-pointer ${
                                          isSelected
                                            ? "bg-sky-500/20 text-sky-300 font-bold"
                                            : "text-gray-300 hover:bg-white/10 hover:text-white"
                                        }`}
                                      >
                                        <div className="flex items-center gap-1.5">
                                          <span>{yr} 시즌</span>
                                          {yr === 2025 && (
                                            <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300">최근</span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          {hasDb && (
                                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-white/5 text-gray-400 font-mono">
                                              DB
                                            </span>
                                          )}
                                          {isSelected && <Check className="w-3.5 h-3.5 text-sky-400" />}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          /* 샘플 선수: 연도 선택 버튼 미표시, 수동 안내 뱃지 */
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20 whitespace-nowrap">
                            비교 지표 수동 입력
                          </span>
                        )}
                      </div>

                      {/* 투수 슬라이더 1: 목표 WAR (소수점 2자리까지 정밀 설정 및 음수 -0.5까지 직접 입력 지원) */}
                      <StatInputSlider
                        label="목표 WAR (승리기여도)"
                        subLabel={
                          baselineYear ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.war.toFixed(2) ?? "0.00"})대비</span>
                              {renderDeltaBadge(targetWar - (effectiveBaselineStats?.war ?? 0), (v) => v.toFixed(2))}
                            </div>
                          ) : undefined
                        }
                        unit="WAR"
                        value={targetWar}
                        onChange={setTargetWar}
                        min={-0.5}
                        max={10}
                        step={0.01}
                        digits={2}
                        allowNegative={true}
                        themeColor="gold"
                        ticks={[
                          { text: "-0.50" },
                          { text: "4.50 (에이스급)" },
                          { text: "8.00+ (MVP/골든글러브)" },
                        ]}
                      />

                      {/* 투수 슬라이더: 등판 경기수 (G) */}
                      <StatInputSlider
                        label="목표 등판 경기수 (G)"
                        subLabel={
                          baselineYear ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.games ?? 0}G)대비</span>
                              {renderDeltaBadge(targetGames - (effectiveBaselineStats?.games ?? 0), (v) => `${Math.round(v)}G`)}
                            </div>
                          ) : undefined
                        }
                        unit="G"
                        value={targetGames}
                        onChange={setTargetGames}
                        min={0}
                        max={85}
                        step={1}
                        digits={0}
                        themeColor="sky"
                        ticks={[
                          { text: "0" },
                          { text: "30 (선발)" },
                          { text: "65 (불펜)" },
                        ]}
                      />

                      {/* 투수 슬라이더 2: 이닝 (IP) */}
                      <StatInputSlider
                        label="목표 투구 이닝 (IP)"
                        subLabel={
                          baselineYear ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.innings ?? 0}이닝)대비</span>
                              {renderDeltaBadge(pitcherInnings - (effectiveBaselineStats?.innings ?? 0), (v) => `${Math.round(v)}이닝`)}
                            </div>
                          ) : undefined
                        }
                        unit="이닝"
                        value={pitcherInnings}
                        onChange={setPitcherInnings}
                        min={0}
                        max={200}
                        step={1}
                        digits={0}
                        themeColor="sky"
                        ticks={[
                          { text: "0" },
                          { text: "135 (선발 로테이션)" },
                          { text: "180 (에이스 이닝이터)" },
                        ]}
                      />

                      {/* 투수 슬라이더 3: ERA */}
                      <StatInputSlider
                        label="평균자책점 (ERA)"
                        subLabel={
                          baselineYear ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.era?.toFixed(2) ?? "0.00"})대비</span>
                              {renderDeltaBadge(pitcherEra - (effectiveBaselineStats?.era ?? 0), (v) => v.toFixed(2), true)}
                            </div>
                          ) : undefined
                        }
                        unit="ERA"
                        value={pitcherEra}
                        onChange={setPitcherEra}
                        min={0.00}
                        max={10.00}
                        step={0.01}
                        digits={2}
                        themeColor="sky"
                        ticks={[
                          { text: "0.00" },
                          { text: "3.50 (안정권)" },
                          { text: "6.00" },
                        ]}
                      />

                      {/* 투수 슬라이더 4: WHIP */}
                      <StatInputSlider
                        label="이닝당 출루허용률 (WHIP)"
                        subLabel={
                          baselineYear ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-gray-400">기준({effectiveBaselineStats?.whip?.toFixed(2) ?? "0.00"})대비</span>
                              {renderDeltaBadge(pitcherWhip - (effectiveBaselineStats?.whip ?? 0), (v) => v.toFixed(2), true)}
                            </div>
                          ) : undefined
                        }
                        unit="WHIP"
                        value={pitcherWhip}
                        onChange={setPitcherWhip}
                        min={0.00}
                        max={3.00}
                        step={0.01}
                        digits={2}
                        themeColor="sky"
                        ticks={[
                          { text: "0.00" },
                          { text: "1.22 (준수)" },
                          { text: "1.80" },
                        ]}
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-black/30 border border-dashed border-white/10 rounded-xl p-5 text-center text-xs text-gray-500 flex flex-col items-center justify-center gap-1.5">
                <Target className="w-5 h-5 text-gray-600 mb-1" />
                <span className="text-gray-400 font-medium">목표 스탯 파라미터</span>
                <span className="text-[11px] text-gray-600 max-w-xs leading-relaxed">
                  선수를 검색해 선택하면 해당 포지션에 맞는 세부 스탯 및 가치 모델링 슬라이더가 표시됩니다.
                </span>
              </div>
            )}
          </div>

          <button 
            onClick={runSimulation}
            disabled={loading || !selectedPlayer}
            className="w-full bg-gradient-to-r from-gold to-amber-500 hover:from-amber-400 hover:to-gold text-black px-4 py-3 rounded-xl text-xs font-bold transition-all shadow-lg shadow-gold/20 active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin text-black" /> : <Sparkles className="w-4 h-4 stroke-[2.5]" />}
            <span>
              {loading
                ? "AI 시나리오 분석 중..."
                : selectedPlayer
                ? `AI 협상 논리 시뮬레이션 (${getSinglePositionName(selectedPlayer, positionCategory)})`
                : "선수를 먼저 검색해 주세요"}
            </span>
          </button>
        </div>

        {/* 우측: 연봉 범위 및 AI 브리핑 패널 */}
        <div className="col-span-1 xl:col-span-5 flex flex-col gap-6">
          {/* 우측 상단: 투트랙(Two-Track) 예상 연봉 결과 */}
          <div className="bg-[#131722] border border-white/10 rounded-2xl p-6 md:p-8 shadow-xl flex flex-col items-center justify-center text-center relative overflow-hidden">
            <div className="absolute top-0 right-0 w-44 h-44 bg-gold/5 rounded-bl-full pointer-events-none" />
            
            {/* 선수 기본 정보 태그 */}
            <div className="flex items-center gap-2 mb-3 flex-wrap justify-center">
              <span className="text-base font-bold text-gray-300 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-emerald-400" />
                {selectedPlayer ? `${selectedPlayer.name} (${selectedPlayer.team} • ${getSinglePositionName(selectedPlayer, positionCategory)})` : "선수 미선택"}
              </span>
              <span className="text-[13px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-gray-300 border border-white/10">
                1군 등록일수: {selectedPlayer ? serviceTimeInfo.display : "-"}
              </span>
              <span className={`text-[13px] font-bold px-2 py-0.5 rounded-full border ${!selectedPlayer ? "bg-white/5 text-gray-400 border-white/10" : isNonFA ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30" : "bg-gold/15 text-gold border-gold/30"}`}>
                {!selectedPlayer ? "선수 미선택" : isNonFA ? "비FA (등록일수 미달)" : "FA 자격 충족"}
              </span>
              {selectedPlayer && draftInfo.display && (
                <span className="text-[13px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-gray-400 border border-white/5">
                  {draftInfo.display} ({careerYears}년차)
                </span>
              )}
              {selectedPlayer && (
                isTeamTendencyLoading ? (
                  <span className="text-[13px] font-bold px-2.5 py-0.5 rounded-full border flex items-center gap-1.5 shadow-sm bg-blue-500/15 text-blue-300 border-blue-500/30">
                    <Loader2 className="w-3 h-3 animate-spin text-blue-400" />
                    <span>{selectedPlayer.team} 성향 분석 중...</span>
                  </span>
                ) : teamTendency ? (
                  <span className="text-[13px] font-bold px-2.5 py-0.5 rounded-full border flex items-center gap-1 shadow-sm bg-amber-500/15 text-amber-300 border-amber-500/30">
                    ✨ [{selectedPlayer.team}] 구단 순위 프리미엄({(teamPremium * 100).toFixed(1)}%) 반영 중
                  </span>
                ) : null
              )}
              {selectedPlayer && (samplePlayers.some(p => p.id === selectedPlayer.id) || (selectedPlayer as any).isSample) && (
                <button
                  type="button"
                  onClick={() => {
                    setSampleModalInitialPlayer(selectedPlayer);
                    setIsSampleModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-all cursor-pointer font-bold shadow-sm"
                  title="샘플 선수 정보(연봉, 등록일수, 스탯 등) 수정"
                >
                  <Pencil className="w-3 h-3" />
                  <span>샘플 정보 수정</span>
                </button>
              )}
            </div>

            {/* 1. 최상단: [현실적 협상 목표액] (가장 크게 렌더링) */}
            <div className="w-full flex flex-col items-center">
              {selectedPlayer && (
                isTeamTendencyLoading ? (
                  <div className="mb-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-500/15 text-blue-300 border border-blue-500/30 shadow-sm animate-pulse">
                      <Loader2 className="w-3 h-3 animate-spin text-blue-400" />
                      <span>[{selectedPlayer.team}] 구단 로스터 분석 및 성향 계산 중...</span>
                    </span>
                  </div>
                ) : teamTendency ? (
                  <div className="mb-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 shadow-sm animate-pulse">
                      ✨ [{selectedPlayer.team}] 구단 순위 프리미엄({(teamPremium * 100).toFixed(1)}%) 반영 중
                    </span>
                  </div>
                ) : null
              )}
              <div className="flex items-center gap-1.5 mb-1">
                <span className="text-[14px] font-extrabold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20 flex items-center gap-1">
                  <Target className="w-3 h-3" />
                  현실적 협상 목표액 {selectedPlayer ? `(${isNonFA ? "비FA 구단 고과 타겟" : "FA 협상 목표 타겟"})` : ""}
                </span>
              </div>
              
              <div className="flex items-baseline justify-center gap-2.5 my-2.5 flex-wrap">
                {selectedPlayer ? (
                  <>
                    <span className="text-3xl sm:text-4xl md:text-5xl font-black text-white font-mono tracking-tight">
                      {formatKoreanSalary(roundedMinPractical)}
                    </span>
                    <span className="text-2xl text-gray-500 font-bold">~</span>
                    <span className="text-3xl sm:text-4xl md:text-5xl font-black text-gold font-mono tracking-tight drop-shadow-sm">
                      {formatKoreanSalary(roundedMaxPractical)}
                    </span>
                  </>
                ) : (
                  <span className="text-3xl sm:text-4xl md:text-5xl font-black text-white font-mono tracking-tight">
                    0원
                  </span>
                )}
              </div>

              {/* 기준 지표 연봉 대비 인상률 비교 */}
              <div className="flex items-center gap-2 mt-1 text-xs text-gray-300 font-mono flex-wrap justify-center">
                <span className="text-[11px]">
                  기준 연봉:{" "}
                  <strong className="text-white">
                    {selectedPlayer
                      ? baselineBaseSalaryWon > 0
                        ? formatKoreanSalary(baselineBaseSalaryWon)
                        : "미입력"
                      : "0원"}
                  </strong>
                  {selectedPlayer && !isSamplePlayer && (
                    <span className="text-[10px] text-gray-400 ml-1">
                      ({baselineYear ? `${baselineYear + 1}년` : "연도 미선택"})
                    </span>
                  )}
                </span>
                <span className="text-gray-600">•</span>
                {selectedPlayer ? (
                  baselineBaseSalaryWon > 0 ? (
                    isPureIncrease ? (
                      <span className="text-[13px] text-emerald-400 font-bold">
                        최대 +{formatKoreanSalary(maxIncreaseWon)} 인상 타겟 (+{maxIncreasePercent}%)
                      </span>
                    ) : isPureCut ? (
                      <span className="text-[13px] text-rose-400 font-bold">
                        최대 -{formatKoreanSalary(maxCutWon)} 삭감 예상 (-{maxCutPercent}%)
                      </span>
                    ) : isMixed ? (
                      <span className="text-[13px] text-amber-400 font-bold">
                        최대 -{formatKoreanSalary(maxCutWon)} 삭감 ~ +{formatKoreanSalary(maxIncreaseWon)} 인상 변동 구간
                      </span>
                    ) : (
                      <span className="text-[13px] text-amber-400 font-bold">기준 연봉 수준 유지 권고 (0%)</span>
                    )
                  ) : (
                    <span className="text-[12px] text-amber-300 font-medium">
                      기준 연봉을 입력하시면 정확한 예상 인상/삭감률이 표시됩니다
                    </span>
                  )
                ) : (
                  <span className="text-[13px] text-gray-400">선수 검색 대기 중</span>
                )}
              </div>

              {/* 요청된 안내 문구 */}
              <p className="text-xs text-gray-300 mt-2.5 font-medium flex items-center justify-center gap-1.5 bg-black/25 px-3 py-1.5 rounded-lg border border-white/5">
                <AlertCircle className="w-3.5 h-3.5 text-gold shrink-0" />
                <span className="text-[13px]">
                  {!selectedPlayer
                    ? "선수를 검색하거나 선택하면 데이터 기반 예상 연봉 및 고과 인상액이 계산됩니다."
                    : isNonFA
                    ? "1군 등록일수 기준 비FA 선수입니다. 시장 가치 대비 현실적인 구단 고과 인상률을 적용한 타겟 금액입니다."
                    : "1군 등록일수 기준 FA 자격 요건을 충족한 선수입니다. 시장 가치가 협상 목표액에 직접 반영됩니다."}
                </span>
              </p>
            </div>

            {/* 2. 그 바로 아래: [데이터 기반 FA 환산 가치] 카드/배지 */}
            <div className="w-full mt-5 pt-4 border-t border-white/10">
              <div className="bg-black/40 border border-gold/20 rounded-xl p-3.5 flex flex-col gap-2.5">
                {/* 상단 1행: 타이틀 및 환산 가치 금액 (1줄로 표시, 공간 좁을 시 ml-auto로 깔끔하게 줄바꿈) */}
                <div className="flex items-center justify-between gap-2.5 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <Sparkles className="w-4 h-4 text-gold shrink-0" />
                    <span className="text-xs sm:text-sm font-bold text-white whitespace-nowrap">
                      데이터 기반 FA 환산 가치
                    </span>
                    <span className="text-[10px] sm:text-[11px] font-mono font-semibold text-gold px-1.5 py-0.5 rounded bg-gold/10 border border-gold/25 whitespace-nowrap">
                      Market Value
                    </span>
                    <span className="text-[11px] font-normal text-gray-400 whitespace-nowrap hidden 2xl:inline">
                      (WAR 1.0당 1.5억~2.0억원 기준)
                    </span>
                  </div>

                  <div className="text-right whitespace-nowrap ml-auto">
                    {selectedPlayer ? (
                      <div className="flex items-baseline gap-1 font-mono">
                        <span className="text-xs sm:text-sm font-bold text-gray-300 whitespace-nowrap">
                          {formatKoreanSalary(roundedMinFa)}
                        </span>
                        <span className="text-xs text-gray-500 font-bold mx-0.5">~</span>
                        <span className="text-sm sm:text-base font-black text-amber-300 whitespace-nowrap">
                          {formatKoreanSalary(roundedMaxFa)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-sm sm:text-base font-black font-mono text-gray-400 whitespace-nowrap">
                        0원
                      </span>
                    )}
                  </div>
                </div>

                {/* 하단 2행: 협상 앵커링 팁 & 기준 안내 (전체 너비 활용하여 1~2줄 깔끔 줄바꿈) */}
                <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400 pt-1.5 border-t border-white/5 flex-wrap">
                  <span className="leading-normal break-keep">
                    구단 협상 시 상한 앵커링(Anchoring) 논리 근거 • 시장 대비 대폭 할인 설득 활용
                  </span>
                  <span className="text-[10px] text-gray-500 whitespace-nowrap 2xl:hidden">
                    (WAR 1.0당 1.5억~2.0억원 기준)
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 우측 하단: AI 협상 논리 */}
          <div className="bg-[#131722] border border-white/10 rounded-2xl p-6 shadow-xl flex-1 flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-gold" />
                AI 핵심 협상 브리핑 (Negotiation Logic)
              </h3>
              <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-gold/15 text-gold border border-gold/30">
                {selectedPlayer ? `${getSinglePositionName(selectedPlayer, positionCategory)} 맞춤 논리` : "선수 미선택"}
              </span>
            </div>
            
            <div className="bg-black/30 rounded-xl border border-white/5 p-5 flex-1 min-h-[260px]">
              {report ? (
                <div className="prose prose-sm prose-invert max-w-none font-sans text-gray-200 text-xs leading-relaxed space-y-2">
                  <div className="whitespace-pre-wrap">{report}</div>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-gray-500 gap-3 py-10">
                  <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center">
                    <Calculator className="w-5 h-5 text-gray-500" />
                  </div>
                  <p className="text-xs text-center text-gray-400 max-w-xs leading-relaxed">
                    좌측 패널에서 <span className="text-gold font-bold">데이터베이스 선수 검색</span>으로 선수를 선택하고 목표 스탯을 설정한 후,<br/>
                    <span className="text-gold font-bold">[AI 협상 논리 시뮬레이션]</span> 버튼을 누르면 브리핑이 생성됩니다.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 샘플 / 가상 선수 수기 등록 모달 */}
      <SamplePlayerModal
        isOpen={isSampleModalOpen}
        onClose={() => setIsSampleModalOpen(false)}
        onApply={handleApplySamplePlayer}
        initialPlayer={sampleModalInitialPlayer}
      />

      {/* 샘플 선수 삭제 확인 경고 모달 */}
      {deleteConfirmPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#181c28] border border-red-500/40 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl shadow-red-950/40 relative">
            <div className="p-5 border-b border-white/10 bg-red-950/30 flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-red-400">
                <div className="w-8 h-8 rounded-lg bg-red-500/20 border border-red-500/30 flex items-center justify-center">
                  <Trash2 className="w-4 h-4 text-red-400" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">샘플 선수 삭제 확인</h3>
                  <p className="text-[11px] text-red-300/80">Sample_Player_DB 데이터 영구 삭제</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isDeleting && setDeleteConfirmPlayer(null)}
                disabled={isDeleting}
                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3.5 bg-black/40 border border-white/10 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400">대상 선수명</span>
                  <span className="text-sm font-bold text-white">{deleteConfirmPlayer.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400">소속 / 포지션</span>
                  <span className="text-xs text-gray-300">{deleteConfirmPlayer.team} • {deleteConfirmPlayer.position}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-400">현재 연봉</span>
                  <span className="text-xs font-semibold text-gold">{formatKoreanSalary(deleteConfirmPlayer.salaryCurrent)}</span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-xs leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                <p>
                  정말로 이 샘플 선수를 삭제하시겠습니까?<br />
                  화면뿐만 아니라 구글 시트의 <strong className="text-white">Sample_Player_DB</strong>에서도 데이터가 영구히 제거됩니다.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmPlayer(null)}
                  disabled={isDeleting}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={isDeleting}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white shadow-lg shadow-red-900/30 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>DB 삭제 중...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>네, 삭제합니다</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


