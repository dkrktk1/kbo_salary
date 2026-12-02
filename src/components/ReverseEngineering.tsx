import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar, Cell, ComposedChart, Line } from 'recharts';
import { mockTeams, loadStoredPlayers, saveStoredPlayers, Team, Player } from '../data';
import { 
  fetchTeamRosterFromDatabase, 
  DbTeamPlayer, 
  cleanPosition, 
  parsePlayerSalaryToManwon, 
  parseServiceTimeFaStatus, 
  normalizeKboTeamName,
  isProfileDbExcludedByDraftRank,
  parseDraftYear,
  KNOWN_PROFILE_DB_EXCLUDED_PLAYERS,
  GAS_DB_URL,
  fetchTeamWeightsFromDatabase,
  TeamMLWeight
} from '../services/dbService';
import { Loader2, TrendingUp, AlertTriangle, Calculator, Sparkles, Database, RefreshCw, AlertCircle, ArrowUpDown, ArrowUp, ArrowDown, Filter, Search, X, Flame, Shield, CheckCircle2, Target, Activity, Cpu } from 'lucide-react';

interface StatWeight {
  stat: string;
  weight: number;
}

interface AnalysisResult {
  stat_weights: {
    batter: StatWeight[];
    pitcher: StatWeight[];
  };
  overvalued_stat: {
    stat: string;
    reason: string;
  };
  outliers: {
    name: string;
    isOverpaid: boolean;
    reason: string;
  }[];
  player_evaluations: {
    player_name: string;
    calculated_salary: number;
    status: string;
  }[];
}

/**
 * 연봉 포맷터 함수
 * - 들어오는 값을 '만원' 단위 순수 숫자(예: 9500 -> 9,500만 / 105000 -> 10억 5,000만)로 가정
 * - 억, 만 단위로 깔끔하게 분리하여 반환
 */
export const formatCurrency = (valueManwon: number | string | undefined | null): string => {
  if (valueManwon === undefined || valueManwon === null || valueManwon === "") return "0만";
  let num = typeof valueManwon === "number" ? valueManwon : parseFloat(String(valueManwon).replace(/,/g, "").replace(/[^0-9.-]/g, ""));
  if (isNaN(num) || num === 0) return "0만";

  // 혹시라도 500억원 초과의 비정상적인 숫자가 유입될 경우 복원
  while (Math.abs(num) > 50000000000) {
    num = num / 10000;
  }
  // 5,000,000 이상(원 단위)의 숫자가 유입될 경우 만원 단위로 복원 (예: 60,000,000원 -> 6,000만원)
  while (Math.abs(num) >= 5000000) {
    num = num / 10000;
  }

  const isNegative = num < 0;
  const absVal = Math.round(Math.abs(num));
  const sign = isNegative ? "-" : "";

  // 1억원 = 10,000만원
  if (absVal >= 10000) {
    const uk = Math.floor(absVal / 10000);
    const man = absVal % 10000;
    if (man > 0) {
      return `${sign}${uk.toLocaleString()}억 ${man.toLocaleString()}만`;
    }
    return `${sign}${uk.toLocaleString()}억`;
  }

  return `${sign}${absVal.toLocaleString()}만`;
};

/**
 * 원(KRW) 단위 금액을 읽기 편한 한국어 금액 문자열(억/만/원)로 변환
 */
export function formatKoreanSalary(amountWon: number): string {
  if (!amountWon || isNaN(amountWon) || amountWon <= 0) return "0원";

  let won = Math.round(amountWon);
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

  const manwon = Math.round(won / 10000);
  return `${manwon.toLocaleString()}만원`;
}

/**
 * 선수의 순수 2025년도 성적 데이터 객체 추출 헬퍼 함수
 * - 2026년 실적이나 가공된 기본값(루트 WAR fallback 등)을 일절 배제하고,
 *   실제 2025년도에 1군 기록이 존재하는지 여부를 엄격하게 판별합니다.
 */
export function getPure2025Stat(player: DbTeamPlayer | any): any | null {
  if (!player) return null;

  // 1) player.targetStat이 명시적으로 2025년 성적인 경우
  if (player.targetStat && String(player.targetStat.year || player.targetStat.연도 || player.targetStat.시즌) === '2025') {
    return player.targetStat;
  }

  // 2) stats 배열에서 2025년 성적 탐색
  if (Array.isArray(player.stats)) {
    const s2025 = player.stats.find((s: any) => String(s.year || s.연도 || s.시즌) === '2025');
    if (s2025) return s2025;
  }

  // 3) stat2025 객체 확인
  if (player.stat2025) {
    return player.stat2025;
  }

  // 4) history 배열에서 2025년 성적 탐색
  if (Array.isArray(player.history)) {
    const h2025 = player.history.find((h: any) => String(h.year || h.연도 || h.시즌) === '2025');
    if (h2025) return h2025;
  }

  return null;
}

const SESSION_STORAGE_KEY = 'teamTendencyData_2026_v7';

// 레거시 sessionStorage 키 정리 함수
const cleanupLegacyTendencyStorage = () => {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith('teamTendencyData_') || k === 'teamTendencyData') && k !== SESSION_STORAGE_KEY) {
        sessionStorage.removeItem(k);
      }
    }
  } catch (_) {}
};

// sessionStorage에 저장할 경량화 선수 객체 생성 (5MB 용량 초과 방지)
const compactPlayerForStorage = (p: DbTeamPlayer): any => {
  const stat2025 = getPure2025Stat(p);
  const war2025Val = stat2025?.war !== undefined
    ? stat2025.war
    : (stat2025?.WAR !== undefined ? stat2025.WAR : p.war2025);
  const finalWar2025 = war2025Val !== undefined ? (typeof war2025Val === 'number' ? Number(war2025Val.toFixed(2)) : (parseFloat(String(war2025Val)) || 0)) : undefined;

  const rawG = stat2025?.g ?? stat2025?.G ?? stat2025?.['경기'] ?? stat2025?.['경기수'] ?? stat2025?.['출장'] ?? p.g ?? p.games;
  const numG = rawG !== undefined && rawG !== null && rawG !== '' && rawG !== '-'
    ? (typeof rawG === 'number' ? rawG : parseInt(String(rawG), 10) || 0)
    : undefined;

  return {
    id: p.id,
    playerId: p.playerId || p.id,
    name: p.name,
    age: p.age,
    position: p.position,
    war: typeof p.war === 'number' ? Number(p.war.toFixed(2)) : (finalWar2025 ?? 0),
    war2025: finalWar2025,
    targetStat: stat2025 ? {
      year: 2025,
      war: finalWar2025,
      salary: parsePlayerSalaryToManwon(p.salary),
      pa: stat2025?.pa ?? p.pa,
      ip: stat2025?.ip ?? p.ip,
      g: numG
    } : undefined,
    salary: parsePlayerSalaryToManwon(p.salary),
    draftYear: p.draftYear,
    draftYearDisplay: p.draftYearDisplay,
    draftRank: p.draftRank,
    serviceTime: p.serviceTime,
    team: p.team,
    pa: stat2025 ? (stat2025?.pa ?? p.pa) : undefined,
    ip: stat2025 ? (stat2025?.ip ?? p.ip) : undefined,
    g: numG,
    games: numG
  };
};

// sessionStorage 헬퍼 함수
const getStoredTendencyData = (): Record<string, DbTeamPlayer[]> | null => {
  try {
    cleanupLegacyTendencyStorage();
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const data: Record<string, DbTeamPlayer[]> = (parsed.rosters && typeof parsed.rosters === 'object') ? parsed.rosters : parsed;
      // DB에서 가져온 순수 숫자(만원 단위, 예: 9500) 형태 그대로 캐시 보존 및 26년 소속 구단 검증
      const normalized: Record<string, DbTeamPlayer[]> = {};
      Object.entries(data).forEach(([teamName, list]) => {
        if (Array.isArray(list)) {
          const canonicalTeam = normalizeKboTeamName(teamName);
          normalized[teamName] = list
            .map((p) => {
              const stat2025 = getPure2025Stat(p);
              const war2025Val = stat2025?.war !== undefined ? stat2025.war : p.war2025;
              const finalWar2025 = war2025Val !== undefined ? (typeof war2025Val === 'number' ? Number(war2025Val.toFixed(2)) : (parseFloat(String(war2025Val)) || 0)) : undefined;
              const rawG = stat2025?.g ?? stat2025?.G ?? stat2025?.['경기'] ?? stat2025?.['경기수'] ?? stat2025?.['출장'] ?? p.g ?? p.games;
              const numG = rawG !== undefined && rawG !== null && rawG !== '' && rawG !== '-'
                ? (typeof rawG === 'number' ? rawG : parseInt(String(rawG), 10) || 0)
                : undefined;
              return {
                ...p,
                salary: parsePlayerSalaryToManwon(p.salary),
                war2025: finalWar2025,
                g: numG,
                games: numG,
                targetStat: stat2025 ? {
                  year: 2025,
                  war: finalWar2025,
                  salary: parsePlayerSalaryToManwon(p.salary),
                  pa: stat2025?.pa ?? p.pa,
                  ip: stat2025?.ip ?? p.ip,
                  g: numG
                } : undefined
              };
            })
            .filter((p) => {
              if (typeof p.salary !== 'number' || p.salary <= 0) return false;
              // 2026년 소속 구단 검증: 타 구단으로 이적한 선수는 이전 구단 캐시에서 제외
              const pTeam = normalizeKboTeamName(p.team);
              return !pTeam || pTeam === canonicalTeam;
            });
        }
      });
      return normalized;
    }
  } catch (e) {
    console.warn("sessionStorage 'teamTendencyData' 로드 안내:", e);
  }
  return null;
};

const saveStoredTendencyData = (data: Record<string, DbTeamPlayer[]>) => {
  try {
    cleanupLegacyTendencyStorage();
    if (!data || typeof data !== 'object') return;

    // 경량화된 데이터만 압축하여 저장 (불필요한 원본 대용량 객체 제외)
    const compacted: Record<string, any[]> = {};
    for (const [teamName, list] of Object.entries(data)) {
      if (Array.isArray(list)) {
        compacted[teamName] = list.map(compactPlayerForStorage);
      }
    }

    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(compacted));
  } catch (e) {
    console.warn("sessionStorage 용량 한도 도달 또는 저장 제한 (메모리 캐시로 정상 동작):", e);
    // 용량 초과 시 이전 임시 키 모두 정리하여 브라우저 저장소 복구
    try {
      cleanupLegacyTendencyStorage();
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (_) {}
  }
};

/**
 * 다양한 형태의 스탯 값에서 숫자 추출 (문자열 '15 1/3', '50타석', '30경기', '20.1이닝' 등 대응)
 */
export function extractStatNumber(val: any): number | undefined {
  if (val === undefined || val === null || val === "" || val === "-") return undefined;
  if (typeof val === "number") {
    return isNaN(val) ? undefined : val;
  }
  const str = String(val).trim();
  if (str === "" || str === "-" || str === "NaN") return undefined;

  // 분수 이닝 ("15 1/3", "15⅓" 등)
  if (str.includes("1/3") || str.includes("⅓")) {
    const intPart = parseFloat(str) || 0;
    return intPart + 0.333;
  }
  if (str.includes("2/3") || str.includes("⅔")) {
    const intPart = parseFloat(str) || 0;
    return intPart + 0.667;
  }

  // 숫자 추출 (콤마 제거 후 첫 부동소수점/정수)
  const match = str.replace(/,/g, "").match(/[-+]?[0-9]*\.?[0-9]+/);
  if (match) {
    const parsed = parseFloat(match[0]);
    return isNaN(parsed) ? undefined : parsed;
  }
  return undefined;
}

/**
 * 여러 소스 객체에서 지정된 키 목록 중 가장 먼저 유효한 숫자값을 반환
 */
export function getFirstStatValue(sources: any[], keys: string[]): number | undefined {
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const key of keys) {
      if (src[key] !== undefined && src[key] !== null) {
        const val = extractStatNumber(src[key]);
        if (val !== undefined) return val;
      }
    }
  }
  return undefined;
}

/**
 * 🚀 조건 B (스몰 샘플 제외 / 최소 표본 허들 판정 함수):
 * - 타자 (포지션이 투수가 아닌 경우): 25년도 기준 타석(PA)이 50타석 미만이거나, 타석 데이터가 없다면 출장 경기(G)가 30경기 미만인 선수는 제외
 * - 투수 (포지션이 투수인 경우): 25년도 기준 소화 이닝(IP)이 20이닝 미만이거나, 이닝 데이터가 없다면 출장 경기(G)가 20경기 미만인 선수는 제외
 */
export function satisfiesMinimumSampleHurdle(p: DbTeamPlayer, targetStat?: any): boolean {
  if (!p) return false;

  const posText = cleanPosition(p.position || '');
  const isPitcher = posText === '투수' || posText.includes('투수') || String(p.position || '').includes('투수');

  const pureStat = targetStat || getPure2025Stat(p);
  if (!pureStat) return false;

  // 2025년 순수 기록 확인을 위한 탐색 소스
  const sources = [
    pureStat,
    isPitcher ? p.pitcherStats : p.hitterStats
  ].filter(Boolean);

  if (isPitcher) {
    // 투수: 25년도 기준 소화 이닝(IP) 20이닝 미만 제외, 이닝 데이터가 없다면 출장 경기(G) 20경기 미만 제외
    const ip = getFirstStatValue(sources, [
      'IP', 'ip', 'Ip', '이닝', '소화이닝', '투구이닝', '투수이닝', 'PIT_IP', '기준_이닝', '기준 이닝', 'innings', 'Innings'
    ]);
    const g = getFirstStatValue(sources, [
      'G', 'g', '경기', '경기수', '출장', '출장경기', '등판', '등판경기', '기준_경기', '기준 경기', 'games', 'Games'
    ]);

    if (ip !== undefined) {
      if (ip < 20) return false; // 20이닝 미만 제외
    } else if (g !== undefined) {
      if (g < 20) return false; // 이닝 데이터 없을 시 20경기 미만 제외
    }
  } else {
    // 타자: 25년도 기준 타석(PA) 50타석 미만 제외, 타석 데이터가 없다면 출장 경기(G) 30경기 미만 제외
    const pa = getFirstStatValue(sources, [
      'PA', 'pa', 'Pa', '타석', '타석수', '기준_타석', '기준 타석', 'plateAppearances', 'plate_appearances'
    ]);
    const g = getFirstStatValue(sources, [
      'G', 'g', '경기', '경기수', '출장', '출장경기', '기준_경기', '기준 경기', 'games', 'Games'
    ]);

    if (pa !== undefined) {
      if (pa < 50) return false; // 50타석 미만 제외
    } else if (g !== undefined) {
      if (g < 30) return false; // 타석 데이터 없을 시 30경기 미만 제외
    }
  }

  return true;
}

/**
 * 순수 고과 대상자 판정 헬퍼 함수
 * - 조건 A: 2025년도 1군 성적 데이터(targetStat)가 아예 존재하지 않는 선수(신인 등) 제외
 * - 조건 B (스몰 샘플 제외): 타자 50타석(또는 30경기) 미만, 투수 20이닝(또는 20경기) 미만 제외
 * - 조건 C: 외국인 선수, FA/다년 계약자(등록일수 1,015일(7시즌) 이상), 등록일수 0일/연봉 0원, 10억 이상 고액 연봉자 제외 유지
 */
export function isPurePerformanceTargetPlayer(p: DbTeamPlayer, canonicalTarget?: string): boolean {
  if (!p) return false;
  if (typeof p.salary !== 'number' || p.salary <= 0) return false;

  if (canonicalTarget) {
    const pTeam = normalizeKboTeamName(p.team);
    if (pTeam && pTeam !== canonicalTarget) return false;
  }

  const cleanName = (p.name || '').replace(/\s+/g, '');

  // 조건 C-1: Profile_DB 시트 K열(지명순위) 대상(외국인선수, 아시아쿼터, 자유선발) 선수명 매핑 즉시 제외
  if (cleanName && KNOWN_PROFILE_DB_EXCLUDED_PLAYERS.has(cleanName)) {
    return false;
  }

  // 조건 C-2: Profile_DB 시트 K열(지명순위)에 '자유선발', '외국인선수', '아시아쿼터' 단어가 들어간 선수 제외
  if (isProfileDbExcludedByDraftRank(p)) {
    return false;
  }

  // 조건 C-3: p.draftRank 또는 입단 정보 문자열에 해당 키워드가 직접 포함되어 있는지 추가 확인
  const draftRankText = String(p.draftRank || '').trim();
  const draftYearText = String(p.draftYearDisplay || p.draftYear || '').trim();
  if (['자유선발', '외국인선수', '외국인', '아시아쿼터'].some((kw) => draftRankText.includes(kw) || draftYearText.includes(kw))) {
    return false;
  }

  // p.salary는 만원 단위 숫자(예: 40000 = 4억원)이므로 실제 원화 단위로 환산
  const salaryWon = (typeof p.salary === 'number' ? p.salary : 0) * 10000;
  const serviceStatus = parseServiceTimeFaStatus(p.serviceTime);
  const totalServiceDays = serviceStatus.totalDays;

  // 조건 C-4: 노이즈 데이터 제외 (1군 등록일수가 아예 없거나 0일인 선수, 또는 연봉 데이터가 0원인 선수)
  if (totalServiceDays <= 0 || salaryWon <= 0) {
    return false;
  }

  // 조건 C-5: 추가 외국인 선수 판별 (이름 공백 제외 4글자 이상 && 현재 연봉 4억 이상 && 등록일수/연차 3년 이하 약 435일 이하)
  if (cleanName.length >= 4 && salaryWon >= 400000000 && totalServiceDays <= 435) {
    return false;
  }

  // 조건 C-6: FA 자격 충족 및 다년 계약자 제외 (1군 등록일수 기준 FA 자격 요건 1,015일(7시즌) 이상 충족 선수 제외)
  if (totalServiceDays >= 1015 || !serviceStatus.isNonFA) {
    return false;
  }

  // 조건 C-7: 10억 이상 고액 연봉 선수 제외 (현재 연봉 10억원 이상, 즉 만원 단위 100,000만원 이상 제외)
  const salaryManwon = typeof p.salary === 'number' ? p.salary : 0;
  if (salaryWon >= 1000000000 || salaryManwon >= 100000) {
    return false;
  }

  // 조건 C-8: 올해(현재 기준 2026년도) 입단 선수(신인/루키) 명시적 제외
  let parsedDraftYear = typeof p.draftYear === 'number' ? p.draftYear : 0;
  if (!parsedDraftYear || parsedDraftYear < 1970) {
    parsedDraftYear = parseDraftYear(p.draftYearDisplay || p.draftYear).draftYear;
  }
  if (parsedDraftYear === 2026) {
    return false;
  }
  const rawDraftCombined = `${p.draftYear || ''} ${p.draftYearDisplay || ''} ${p.draftRank || ''}`.trim();
  if (/\b2026\b|2026년|^26[가-힣A-Za-z]/.test(rawDraftCombined)) {
    return false;
  }

  // 🌟 조건 A: 2025년도 1군 성적 데이터(targetStat)가 아예 존재하지 않는 선수(신인 등)는 제외
  const targetStat = getPure2025Stat(p);
  if (!targetStat) {
    return false;
  }

  // 🌟 조건 B: 스몰 샘플 제외 (최소 표본 허들 적용)
  // 타자: 25년도 기준 타석(PA) 50타석 미만, 또는 경기수(G) 30경기 미만 제외
  // 투수: 25년도 기준 소화 이닝(IP) 20이닝 미만, 또는 경기수(G) 20경기 미만 제외
  if (!satisfiesMinimumSampleHurdle(p, targetStat)) {
    return false;
  }

  return true;
}

export default function ReverseEngineering() {
  const [selectedTeam, setSelectedTeam] = useState<Team>(() => {
    const initialSorted = [...mockTeams].sort((a, b) => (b.currentPayroll || 0) - (a.currentPayroll || 0));
    return initialSorted[0] || mockTeams[0];
  });
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedPlayerForSim, setSelectedPlayerForSim] = useState<Player | null>(null);
  const [selectedScatterPlayer, setSelectedScatterPlayer] = useState<string | null>(null);
  const [players, setPlayers] = useState<Player[]>(loadStoredPlayers);
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);

  const [mlWeights, setMlWeights] = useState<Record<string, TeamMLWeight>>({});

  // 💡 구글 스프레드시트(Team_Weight_DB)에서 10개 구단 전체 가중치 동기화
  useEffect(() => {
    let isMounted = true;
    const loadMlWeights = async () => {
      try {
        const weights = await fetchTeamWeightsFromDatabase();
        if (isMounted && weights && Object.keys(weights).length > 0) {
          setMlWeights(weights);
          console.log("✅ [Team_Weight_DB] 10개 구단 가중치 동기화 완료:", weights);
        }
      } catch (err) {
        console.warn("Team_Weight_DB 가중치 로드 실패:", err);
      }
    };
    
    loadMlWeights();
    
    return () => {
      isMounted = false;
    };
  }, []); // 💡 빈 배열을 넣어 한 번만 통신하도록 원상 복구
  
  // 구글 스프레드시트 DB 팀 로스터 상태 및 프론트엔드/세션스토리지 캐시
  const [teamDataCache, setTeamDataCache] = useState<Record<string, DbTeamPlayer[]>>(() => {
    return getStoredTendencyData() || {};
  });
  const teamDataCacheRef = useRef<Record<string, DbTeamPlayer[]>>(getStoredTendencyData() || {});
  const [teamRoster, setTeamRoster] = useState<DbTeamPlayer[]>(() => {
    const cached = getStoredTendencyData();
    const initialSorted = [...mockTeams].sort((a, b) => (b.currentPayroll || 0) - (a.currentPayroll || 0));
    const defaultTeam = initialSorted[0] || mockTeams[0];
    if (cached && cached[defaultTeam.name] && cached[defaultTeam.name].length > 0) {
      return cached[defaultTeam.name];
    }
    return [];
  });
  const [isRosterLoading, setIsRosterLoading] = useState<boolean>(false);
  const [isAllTeamsRefreshing, setIsAllTeamsRefreshing] = useState<boolean>(false);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [isDbLoaded, setIsDbLoaded] = useState<boolean>(() => {
    const cached = getStoredTendencyData();
    const initialSorted = [...mockTeams].sort((a, b) => (b.currentPayroll || 0) - (a.currentPayroll || 0));
    const defaultTeam = initialSorted[0] || mockTeams[0];
    return !!(cached && cached[defaultTeam.name] && cached[defaultTeam.name].length > 0);
  });
  const [teamPayrollMap, setTeamPayrollMap] = useState<Record<string, number>>(() => {
    const cached = getStoredTendencyData();
    if (cached) {
      const pMap: Record<string, number> = {};
      Object.entries(cached).forEach(([tName, list]) => {
        pMap[tName] = list.reduce((sum, p) => sum + (p.salary || 0), 0);
      });
      return pMap;
    }
    return {};
  });

  // 테이블 정렬 및 다중 카테고리 필터 상태
  type SortField = 'name' | 'age' | 'position' | 'games' | 'war' | 'salary' | 'draftYear' | 'serviceTime';
  type SortDirection = 'asc' | 'desc';
  type FilterCategory = 'ALL' | 'name' | 'age' | 'position' | 'war' | 'salary' | 'draftYear' | 'serviceTime';

  const [activeTab, setActiveTab] = useState<'all' | 'target'>('all');
  const [sortField, setSortField] = useState<SortField | null>('salary');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [filterCategory, setFilterCategory] = useState<FilterCategory>('ALL');
  const [filterQuery, setFilterQuery] = useState<string>('');

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      if (sortDirection === 'desc') {
        setSortDirection('asc');
      } else {
        setSortField(null);
        setSortDirection('desc');
      }
    } else {
      setSortField(field);
      if (field === 'name' || field === 'position') {
        setSortDirection('asc');
      } else {
        setSortDirection('desc');
      }
    }
  };

  // 정렬 및 필터 적용된 로스터 목록 (연봉 정보가 있는 선수 및 2026년 해당 구단 소속 선수만 반영)
  // activeTab === 'target' (순수 고과 대상자)일 때 외국인, FA 충족자, 노이즈 데이터 필터링
  const filteredPlayers = useMemo(() => {
    const canonicalTarget = normalizeKboTeamName(selectedTeam.name);
    let list = teamRoster.filter((p) => {
      if (typeof p.salary !== 'number' || p.salary <= 0) return false;
      const pTeam = normalizeKboTeamName(p.team);
      return !pTeam || pTeam === canonicalTarget;
    });

    // 🚀 1. 순수 2025년도 기록이 존재하는 선수만 추출 및 2025년 실적 매핑
    // 사용자 핵심 요구: 인터랙티브 로스터 테이블에는 25년도 기록이 있는 사람들의 정보만 불러오도록 설정 (25년 기록이 없다면 테이블에 제외)
    const mappedList: DbTeamPlayer[] = [];
    for (const player of list) {
      const pureStat2025 = getPure2025Stat(player);
      // 25년도 기록이 없다면 테이블에 절대 불러오지 않음
      if (!pureStat2025) {
        continue;
      }

      const war2025Raw = pureStat2025.war !== undefined
        ? pureStat2025.war
        : (pureStat2025.WAR !== undefined ? pureStat2025.WAR : pureStat2025['핵심 스탯(WAR)']);
      const finalWar = typeof war2025Raw === 'number'
        ? Number(war2025Raw.toFixed(2))
        : (parseFloat(String(war2025Raw)) || 0);

      const rawG = pureStat2025.g ?? pureStat2025.G ?? pureStat2025['경기'] ?? pureStat2025['경기수'] ?? pureStat2025['출장'] ?? pureStat2025['출장경기'] ?? pureStat2025['등판'] ?? pureStat2025.games ?? pureStat2025.Games ?? player.g ?? player.games;
      const parsedG = rawG !== undefined && rawG !== null && rawG !== '-' && rawG !== '' 
        ? (typeof rawG === 'number' ? rawG : parseInt(String(rawG), 10))
        : undefined;
      const finalG = (parsedG !== undefined && !isNaN(parsedG)) ? parsedG : undefined;

      const targetStatObj = {
        year: 2025,
        ...pureStat2025,
        war: finalWar,
        salary: player.salary,
        pa: pureStat2025.pa ?? pureStat2025.PA ?? pureStat2025['타석'],
        ip: pureStat2025.ip ?? pureStat2025.IP ?? pureStat2025['이닝'],
        g: finalG
      };

      mappedList.push({
        ...player,
        targetStat: targetStatObj,
        war: finalWar,
        war2025: finalWar,
        pa: targetStatObj.pa,
        ip: targetStatObj.ip,
        g: finalG,
        games: finalG
      });
    }

    list = mappedList;

    // 🚀 2. 순수 고과 대상자(target) 탭 필터링 로직 강화 (최소 표본 허들 및 노이즈 제거)
    if (activeTab === 'target') {
      list = list.filter((p) => {
        // [조건 C] 기존 외국인/자유선발/아시아쿼터, FA 및 다년 계약자(등록일수 7시즌/1,015일 이상), 10억 이상 고액 연봉, 등록일수 0일/연봉 0원 제외 유지
        if (!isPurePerformanceTargetPlayer(p, canonicalTarget)) {
          return false;
        }

        // [조건 A] 2025년도 1군 성적 데이터(targetStat)가 아예 존재하지 않는 선수(신인 등) 제외
        // 2026년도 입단 신인 선수 명시적 제외 (2025년 1군 실적 부재)
        const draftNum = typeof p.draftYear === 'number' ? p.draftYear : parseInt(String(p.draftYear)) || 0;
        if (draftNum === 2026) {
          return false;
        }

        const targetStat = getPure2025Stat(p);
        if (!targetStat) {
          return false;
        }

        // [조건 B] 스몰 샘플 제외 (최소 표본 허들 적용)
        // - 타자 (포지션이 투수가 아닌 경우): 25년도 기준 타석(PA)이 50타석 미만이거나, 타석 데이터가 없다면 출장 경기(G)가 30경기 미만인 선수는 제외
        // - 투수 (포지션이 투수인 경우): 25년도 기준 소화 이닝(IP)이 20이닝 미만이거나, 이닝 데이터가 없다면 출장 경기(G)가 20경기 미만인 선수는 제외
        if (!satisfiesMinimumSampleHurdle(p, targetStat)) {
          return false;
        }

        return true;
      });
    }

    // 필터 조건 적용
    if (filterCategory !== 'ALL') {
      list = list.filter((p) => {
        // 1. 선수명 필터
        if (filterCategory === 'name') {
          if (!filterQuery || filterQuery.trim() === '') return true;
          return p.name.toLowerCase().includes(filterQuery.trim().toLowerCase());
        }

        // 2. 나이 필터
        if (filterCategory === 'age') {
          if (!filterQuery || filterQuery === 'ALL') return true;
          const ageNum = typeof p.age === 'number' ? p.age : parseInt(String(p.age)) || 0;
          if (filterQuery === 'under_25') return ageNum <= 25;
          if (filterQuery === '26_to_29') return ageNum >= 26 && ageNum <= 29;
          if (filterQuery === '30_to_34') return ageNum >= 30 && ageNum <= 34;
          if (filterQuery === 'over_35') return ageNum >= 35;
          return true;
        }

        // 3. 포지션 필터
        if (filterCategory === 'position') {
          if (!filterQuery || filterQuery === 'ALL') return true;
          const clean = cleanPosition(p.position);
          if (filterQuery === '투수') return clean.includes('투수');
          if (filterQuery === '포수') return clean.includes('포수');
          if (filterQuery === '내야수') return clean.includes('내야') || clean.includes('1루') || clean.includes('2루') || clean.includes('3루') || clean.includes('유격');
          if (filterQuery === '외야수') return clean.includes('외야') || clean.includes('좌익') || clean.includes('중견') || clean.includes('우익');
          if (filterQuery === '지명타자') return clean.includes('지명');
          return clean.includes(filterQuery);
        }

        // 4. 핵심 스탯 (WAR) 필터
        if (filterCategory === 'war') {
          if (!filterQuery || filterQuery === 'ALL') return true;
          const warNum = typeof p.war === 'number' ? p.war : parseFloat(String(p.war)) || 0;
          if (filterQuery === 'war_4_plus') return warNum >= 4.0;
          if (filterQuery === 'war_2_5_to_4') return warNum >= 2.5 && warNum < 4.0;
          if (filterQuery === 'war_1_to_2_5') return warNum >= 1.0 && warNum < 2.5;
          if (filterQuery === 'war_0_to_1') return warNum >= 0.0 && warNum < 1.0;
          if (filterQuery === 'war_under_0') return warNum < 0.0;
          return true;
        }

        // 5. 현재 연봉 필터 (만원 단위 기준: 10억 = 100,000, 1억 = 10,000, 5000만 = 5,000)
        if (filterCategory === 'salary') {
          if (!filterQuery || filterQuery === 'ALL') return true;
          const salaryManwon = parsePlayerSalaryToManwon(p.salary);
          if (filterQuery === 'salary_10uk_plus') return salaryManwon >= 100000;
          if (filterQuery === 'salary_5uk_to_10uk') return salaryManwon >= 50000 && salaryManwon < 100000;
          if (filterQuery === 'salary_1uk_to_5uk') return salaryManwon >= 10000 && salaryManwon < 50000;
          if (filterQuery === 'salary_5000_to_1uk') return salaryManwon >= 5000 && salaryManwon < 10000;
          if (filterQuery === 'salary_under_5000') return salaryManwon < 5000;
          return true;
        }

        // 6. 입단 연도 필터
        if (filterCategory === 'draftYear') {
          if (!filterQuery || filterQuery === 'ALL') return true;
          const draftNum = typeof p.draftYear === 'number' ? p.draftYear : parseInt(String(p.draftYear)) || 0;
          if (filterQuery === 'draft_2022_plus') return draftNum >= 2022;
          if (filterQuery === 'draft_2017_to_2021') return draftNum >= 2017 && draftNum <= 2021;
          if (filterQuery === 'draft_2011_to_2016') return draftNum >= 2011 && draftNum <= 2016;
          if (filterQuery === 'draft_2010_under') return draftNum > 0 && draftNum <= 2010;
          return true;
        }

        // 7. 등록일수 필터
        if (filterCategory === 'serviceTime') {
          if (!filterQuery || filterQuery === 'ALL') return true;
          const str = String(p.serviceTime || '');
          let years = 0;
          const matchYear = str.match(/(\d+)\s*년/);
          if (matchYear) {
            years = parseInt(matchYear[1], 10);
          } else {
            const matchDays = str.match(/(\d+)\s*일/);
            const days = matchDays ? parseInt(matchDays[1], 10) : parseInt(str.replace(/[^0-9]/g, '')) || 0;
            years = Math.floor(days / 145);
          }

          if (filterQuery === 'service_fa_plus') return years >= 7;
          if (filterQuery === 'service_5_to_7') return years >= 5 && years < 7;
          if (filterQuery === 'service_3_to_5') return years >= 3 && years < 5;
          if (filterQuery === 'service_under_3') return years < 3;
          return true;
        }

        return true;
      });
    }

    if (sortField) {
      list.sort((a, b) => {
        let valA: any = a[sortField];
        let valB: any = b[sortField];

        if (sortField === 'position') {
          valA = cleanPosition(a.position);
          valB = cleanPosition(b.position);
        } else if (sortField === 'draftYear') {
          valA = typeof a.draftYear === 'number' ? a.draftYear : parseInt(String(a.draftYear)) || 0;
          valB = typeof b.draftYear === 'number' ? b.draftYear : parseInt(String(b.draftYear)) || 0;
        } else if (sortField === 'serviceTime') {
          valA = parseServiceTimeFaStatus(a.serviceTime).totalDays;
          valB = parseServiceTimeFaStatus(b.serviceTime).totalDays;
        } else if (sortField === 'age') {
          valA = typeof a.age === 'number' ? a.age : parseInt(String(a.age)) || 0;
          valB = typeof b.age === 'number' ? b.age : parseInt(String(b.age)) || 0;
        } else if (sortField === 'games') {
          const numA = typeof a.g === 'number' ? a.g : (typeof a.games === 'number' ? a.games : parseInt(String(a.g ?? a.games ?? -1), 10));
          const numB = typeof b.g === 'number' ? b.g : (typeof b.games === 'number' ? b.games : parseInt(String(b.g ?? b.games ?? -1), 10));
          valA = isNaN(numA) ? -1 : numA;
          valB = isNaN(numB) ? -1 : numB;
        }

        if (typeof valA === 'string' && typeof valB === 'string') {
          return sortDirection === 'asc' ? valA.localeCompare(valB, 'ko') : valB.localeCompare(valA, 'ko');
        }

        const numA = Number(valA) || 0;
        const numB = Number(valB) || 0;
        return sortDirection === 'asc' ? numA - numB : numB - numA;
      });
    }

    return list;
  }, [teamRoster, activeTab, sortField, sortDirection, filterCategory, filterQuery, selectedTeam.name]);

  // 하위 호환성을 위해 displayedRoster 별칭 유지
  const displayedRoster = filteredPlayers;

  // 현재 테이블에 표시된 선수들의 연봉 총합 및 평균 연봉 계산
  const rosterTotalSalary = useMemo(() => {
    return filteredPlayers.reduce((sum, p) => sum + (p.salary || 0), 0);
  }, [filteredPlayers]);

  const rosterPlayerCount = filteredPlayers.length;
  const rosterAvgSalary = rosterPlayerCount > 0 ? Math.round(rosterTotalSalary / rosterPlayerCount) : 0;
  const rosterAvgWar = rosterPlayerCount > 0 ? (filteredPlayers.reduce((sum, p) => sum + (p.war || 0), 0) / rosterPlayerCount).toFixed(2) : '0.00';

  // 🚀 2. 구단 성향 자동 역산 로직 (activeTab === 'target' 일 때 filteredPlayers 기반 자동 산출)
  const teamTendencyMetrics = useMemo(() => {
    if (activeTab !== 'target' || filteredPlayers.length === 0) {
      return {
        surplusSalary: 0,
        totalPositiveWar: 0,
        teamCpw: 50000000,
        generosity: 1.0,
        isCalculated: false
      };
    }

    // 1) surplusSalary (순수 잉여 연봉 총합): filteredPlayers 중 연봉이 3,000만 원 이상인 선수들의 (연봉 - 30000000)의 총합
    const surplusSalary = filteredPlayers.reduce((sum, p) => {
      if (typeof p.salary !== 'number' || p.salary <= 0) return sum;
      // p.salary는 만원 단위(예: 3000 = 3,000만 원)
      const salaryWon = p.salary < 5000000 ? p.salary * 10000 : p.salary;
      if (salaryWon >= 30000000) {
        return sum + (salaryWon - 30000000);
      }
      return sum;
    }, 0);

    // 2) totalPositiveWar (양수 WAR 총합): filteredPlayers 중 WAR > 0 인 선수들의 WAR 총합
    const totalPositiveWar = filteredPlayers.reduce((sum, p) => {
      if (typeof p.war === 'number' && p.war > 0) {
        return sum + p.war;
      }
      return sum;
    }, 0);

    // 3) teamCpw (구단 1WAR당 단가): surplusSalary / totalPositiveWar (단, WAR 총합이 0 이하이면 기본값 50000000 적용)
    const teamCpw = totalPositiveWar > 0 ? (surplusSalary / totalPositiveWar) : 50000000;

    // 4) generosity (관대도 계수): teamCpw / 50000000
    const generosity = teamCpw / 50000000;

    return {
      surplusSalary,
      totalPositiveWar,
      teamCpw,
      generosity,
      isCalculated: true
    };
  }, [filteredPlayers, activeTab]);

  // 🚀 4. 데이터 전역 저장 (LocalStorage): kbo_team_tendency
  useEffect(() => {
    if (activeTab === 'target' && teamTendencyMetrics.isCalculated && selectedTeam?.name) {
      const payload = {
        teamName: selectedTeam.name,
        cpw: teamTendencyMetrics.teamCpw,
        generosity: teamTendencyMetrics.generosity
      };
      try {
        localStorage.setItem('kbo_team_tendency', JSON.stringify(payload));
        window.dispatchEvent(new Event('kbo_team_tendency_updated'));
      } catch (e) {
        console.error("kbo_team_tendency localStorage 저장 실패:", e);
      }
    }
  }, [teamTendencyMetrics, activeTab, selectedTeam?.name]);

  useEffect(() => {
    const handleUpdate = () => {
      setPlayers(loadStoredPlayers());
    };
    window.addEventListener("kbo_players_updated", handleUpdate);
    return () => window.removeEventListener("kbo_players_updated", handleUpdate);
  }, []);

  // 10개 구단 전체의 로스터 총 연봉 비동기 로드 및 sessionStorage 캐싱
  useEffect(() => {
    let isMounted = true;

    const loadAllTeamPayrolls = async () => {
      // 1. 컴포넌트가 마운트될 때 가장 먼저 sessionStorage.getItem('teamTendencyData') 확인
      const storedData = getStoredTendencyData();
      if (storedData && Object.keys(storedData).length > 0) {
        console.log("⚡ [SessionStorage Hit] 세션 스토리지에서 구단 성향 데이터 즉시 복원 (fetch 통신 생략)");
        if (isMounted) {
          teamDataCacheRef.current = storedData;
          setTeamDataCache(storedData);

          const payrolls: Record<string, number> = {};
          Object.entries(storedData).forEach(([tName, list]) => {
            payrolls[tName] = Array.isArray(list) ? list.reduce((sum, p) => sum + (p.salary || 0), 0) : 0;
          });
          setTeamPayrollMap((prev) => ({ ...prev, ...payrolls }));

          if (storedData[selectedTeam.name] && storedData[selectedTeam.name].length > 0) {
            setTeamRoster(storedData[selectedTeam.name]);
            setIsDbLoaded(true);
            setIsRosterLoading(false);
            setRosterError(null);
          }
        }
        // 세션 스토리지에 데이터가 이미 존재하므로 fetch 통신 건너뜀
        return;
      }

      // 2. 세션 스토리지에 데이터가 없는 경우: 점진적/안정적 API 통신 수행
      try {
        const payrolls: Record<string, number> = {};
        mockTeams.forEach((t) => {
          if (t.currentPayroll) {
            payrolls[t.name] = t.currentPayroll >= 100000000 ? Math.round(t.currentPayroll / 10000) : t.currentPayroll;
          }
        });
        setTeamPayrollMap((prev) => ({ ...payrolls, ...prev }));

        const preloaded: Record<string, DbTeamPlayer[]> = {};

        // 2-1. 현재 활성 선택된 구단 로스터를 즉시 우선 로드
        try {
          const activeRes = await fetchTeamRosterFromDatabase(selectedTeam.name);
          if (activeRes.success && activeRes.players && activeRes.players.length > 0) {
            const total = activeRes.players.reduce((sum, p) => sum + (p.salary || 0), 0);
            payrolls[selectedTeam.name] = total;
            preloaded[selectedTeam.name] = activeRes.players;
            if (isMounted) {
              setTeamRoster(activeRes.players);
              setIsDbLoaded(true);
              setIsRosterLoading(false);
              setRosterError(null);
            }
          }
        } catch (err) {
          console.warn(`[ReverseEngineering] ${selectedTeam.name} 초기 로드 안내:`, err);
        }

        // 2-2. 나머지 구단들은 2개씩 순차 청크로 조회하여 동시 요청 과부하(HTTP 404/429) 방지
        const otherTeams = mockTeams.filter((t) => t.name !== selectedTeam.name);
        for (let i = 0; i < otherTeams.length; i += 2) {
          if (!isMounted) break;
          const chunk = otherTeams.slice(i, i + 2);
          await Promise.all(
            chunk.map(async (team) => {
              try {
                const res = await fetchTeamRosterFromDatabase(team.name);
                if (res.success && res.players && res.players.length > 0) {
                  const total = res.players.reduce((sum, p) => sum + (p.salary || 0), 0);
                  payrolls[team.name] = total;
                  preloaded[team.name] = res.players;
                } else if (team.currentPayroll) {
                  payrolls[team.name] = team.currentPayroll >= 100000000 ? Math.round(team.currentPayroll / 10000) : team.currentPayroll;
                }
              } catch {
                if (team.currentPayroll) {
                  payrolls[team.name] = team.currentPayroll >= 100000000 ? Math.round(team.currentPayroll / 10000) : team.currentPayroll;
                }
              }
            })
          );
        }

        if (isMounted) {
          setTeamPayrollMap((prev) => ({ ...prev, ...payrolls }));
          teamDataCacheRef.current = { ...preloaded, ...teamDataCacheRef.current };
          setTeamDataCache((prev) => ({ ...preloaded, ...prev }));

          if (preloaded[selectedTeam.name] && preloaded[selectedTeam.name].length > 0) {
            setTeamRoster(preloaded[selectedTeam.name]);
            setIsDbLoaded(true);
            setIsRosterLoading(false);
            setRosterError(null);
          }

          // 받아온 데이터를 State에 렌더링함과 동시에 sessionStorage에 임시 저장
          saveStoredTendencyData(teamDataCacheRef.current);
        }
      } catch (e) {
        console.warn("전체 구단 연봉 및 캐시 로드 안내:", e);
      }
    };

    loadAllTeamPayrolls();
    return () => {
      isMounted = false;
    };
  }, []);

  // 10개 구단 전체 실시간 DB 강제 새로고침 (캐시 무시 및 최신화, 2개씩 순차 청크 처리)
  const refreshAllTeamsRosters = async () => {
    setIsAllTeamsRefreshing(true);
    setRosterError(null);
    try {
      const payrolls: Record<string, number> = {};
      mockTeams.forEach((t) => {
        if (t.currentPayroll) {
          payrolls[t.name] = t.currentPayroll >= 100000000 ? Math.round(t.currentPayroll / 10000) : t.currentPayroll;
        }
      });

      const preloaded: Record<string, DbTeamPlayer[]> = {};

      for (let i = 0; i < mockTeams.length; i += 2) {
        const chunk = mockTeams.slice(i, i + 2);
        await Promise.all(
          chunk.map(async (team) => {
            try {
              const res = await fetchTeamRosterFromDatabase(team.name);
              if (res.success && res.players && res.players.length > 0) {
                const total = res.players.reduce((sum, p) => sum + (p.salary || 0), 0);
                payrolls[team.name] = total;
                preloaded[team.name] = res.players;
              } else if (team.currentPayroll) {
                payrolls[team.name] = team.currentPayroll >= 100000000 ? Math.round(team.currentPayroll / 10000) : team.currentPayroll;
              }
            } catch {
              if (team.currentPayroll) {
                payrolls[team.name] = team.currentPayroll >= 100000000 ? Math.round(team.currentPayroll / 10000) : team.currentPayroll;
              }
            }
          })
        );
      }

      setTeamPayrollMap((prev) => ({ ...prev, ...payrolls }));
      teamDataCacheRef.current = { ...teamDataCacheRef.current, ...preloaded };
      setTeamDataCache((prev) => ({ ...prev, ...preloaded }));

      if (preloaded[selectedTeam.name] && preloaded[selectedTeam.name].length > 0) {
        setTeamRoster(preloaded[selectedTeam.name]);
        setIsDbLoaded(true);
        setIsRosterLoading(false);
      }

      // sessionStorage 최신화
      saveStoredTendencyData(teamDataCacheRef.current);
    } catch (e) {
      console.warn("10개 구단 전체 데이터 새로고침 안내:", e);
    } finally {
      setIsAllTeamsRefreshing(false);
    }
  };

  // 현재 활성화된 팀의 로스터가 로드되거나 변경되면 teamPayrollMap에 실시간 반영
  useEffect(() => {
    if (teamRoster.length > 0 && selectedTeam?.name) {
      const currentTeamTotal = teamRoster.reduce((sum, p) => sum + (p.salary || 0), 0);
      setTeamPayrollMap((prev) => {
        if (prev[selectedTeam.name] === currentTeamTotal) return prev;
        return {
          ...prev,
          [selectedTeam.name]: currentTeamTotal
        };
      });
    }
  }, [teamRoster, selectedTeam]);

  /**
   * 좌측 구단 리스트 클릭 또는 새로고침 시 실행되는 로스터 조회 함수
   * @param teamName 조회할 구단명
   * @param forceRefresh true인 경우 sessionStorage 캐시를 무시하고 구글 DB에서 실시간 강제 fetch 수행
   */
  const loadTeamRoster = async (teamName: string, forceRefresh = false) => {
    // 1. 강제 새로고침이 아닐 때: 세션 스토리지 및 메모리 캐시 확인
    if (!forceRefresh) {
      let cachedPlayers = teamDataCacheRef.current[teamName] || teamDataCache[teamName];
      if (!cachedPlayers) {
        const stored = getStoredTendencyData();
        if (stored && stored[teamName] && stored[teamName].length > 0) {
          cachedPlayers = stored[teamName];
          teamDataCacheRef.current[teamName] = cachedPlayers;
          setTeamDataCache((prev) => ({ ...prev, [teamName]: cachedPlayers }));
        }
      }

      if (cachedPlayers && cachedPlayers.length > 0) {
        console.log(`⚡ [Cache Hit] '${teamName}' 구단 데이터 캐시 즉시 렌더링 (${cachedPlayers.length}명)`);
        setTeamRoster(cachedPlayers);
        setIsDbLoaded(true);
        setIsRosterLoading(false);
        setRosterError(null);
        return;
      }
    }

    // 2. 캐시 미스 또는 사용자가 수동 새로고침 버튼을 누른 경우(forceRefresh = true):
    // sessionStorage 캐시를 무시하고 무조건 fetch API(타임스탬프 포함) 호출
    console.log(`🌐 [DB Fetch] '${teamName}' 구단 데이터 서버 요청 (강제 새로고침: ${forceRefresh})`);
    setIsRosterLoading(true);
    setRosterError(null);
    try {
      const res = await fetchTeamRosterFromDatabase(teamName);
      if (res.success && res.players && res.players.length > 0) {
        // React 상태 업데이트
        teamDataCacheRef.current[teamName] = res.players;
        setTeamDataCache((prev) => ({
          ...prev,
          [teamName]: res.players
        }));
        setTeamRoster(res.players);
        setIsDbLoaded(true);

        const currentTotal = res.players.reduce((sum, p) => sum + (p.salary || 0), 0);
        setTeamPayrollMap((prev) => ({
          ...prev,
          [teamName]: currentTotal
        }));

        // 새 데이터를 받아오면 sessionStorage의 기존 데이터도 최신 데이터로 덮어쓰기(업데이트)
        const currentStored = getStoredTendencyData() || {};
        const updatedStored = {
          ...currentStored,
          [teamName]: res.players
        };
        saveStoredTendencyData(updatedStored);
      } else {
        // DB에 없을 경우 로컬 플레이어 데이터셋에서 필터링하여 폴백 제공
        const canonicalTarget = normalizeKboTeamName(teamName);
        const localTeamPlayers = players.filter((p) => {
          const pTeam = normalizeKboTeamName(p.team);
          return pTeam === canonicalTarget;
        });
        if (localTeamPlayers.length > 0) {
          const convertedLocal: DbTeamPlayer[] = localTeamPlayers.map((p) => {
            const stat2025 = p.stats?.find((s) => String(s.year) === '2025');
            const war2025Val = stat2025?.war !== undefined ? stat2025.war : (p.stats[p.stats.length - 1]?.war ?? 0);
            return {
              id: p.id,
              name: p.name,
              age: p.age,
              position: p.position,
              war: Number(Number(war2025Val).toFixed(2)),
              war2025: Number(Number(war2025Val).toFixed(2)),
              targetStat: stat2025 || { year: 2025, war: war2025Val, salary: p.salaryCurrent },
              salary: parsePlayerSalaryToManwon(p.salaryCurrent),
              draftYear: p.draftYear,
              serviceTime: p.serviceTime || "3년 0일",
              team: p.team,
              stats: p.stats
            };
          });
          teamDataCacheRef.current[teamName] = convertedLocal;
          setTeamDataCache((prev) => ({
            ...prev,
            [teamName]: convertedLocal
          }));
          setTeamRoster(convertedLocal);
          setIsDbLoaded(false);

          const currentStored = getStoredTendencyData() || {};
          const updatedStored = {
            ...currentStored,
            [teamName]: convertedLocal
          };
          saveStoredTendencyData(updatedStored);
        } else {
          setTeamRoster([]);
          setIsDbLoaded(false);
          setRosterError(res.error || `'${teamName}' 구단에 등록된 선수가 구글 DB에 없습니다.`);
        }
      }
    } catch (err: any) {
      console.error(err);
      setRosterError(`DB 로스터 조회 오류: ${err.message}`);
      setTeamRoster([]);
      setIsDbLoaded(false);
    } finally {
      setIsRosterLoading(false);
    }
  };

  // 선택된 구단이 변경될 때 자동으로 로스터 호출 (캐시 우선 확인)
  useEffect(() => {
    loadTeamRoster(selectedTeam.name, false);
    setAnalysisResult(null);
    setSelectedScatterPlayer(null);
  }, [selectedTeam.name]);

  useEffect(() => {
    if (players.length > 0) {
      setSelectedPlayerForSim(players[0]);
    }
  }, [players]);

  const handleDeletePlayer = (id?: string) => {
    if (!id) return;
    if (confirm('이 선수를 로스터에서 삭제하시겠습니까?')) {
      const updated = players.filter(p => p.id !== id);
      setPlayers(updated);
      saveStoredPlayers(updated);
      setTeamRoster(prev => {
        const nextList = prev.filter(p => p.id !== id);
        teamDataCacheRef.current[selectedTeam.name] = nextList;
        setTeamDataCache(cache => ({ ...cache, [selectedTeam.name]: nextList }));
        
        const currentStored = getStoredTendencyData() || {};
        saveStoredTendencyData({
          ...currentStored,
          [selectedTeam.name]: nextList
        });
        return nextList;
      });
      if (selectedPlayerForSim?.id === id) setSelectedPlayerForSim(null);
    }
  };

  const handleEditPlayer = (player: DbTeamPlayer) => {
    const matched = players.find(p => p.name === player.name) || {
      id: player.id || `temp_${Date.now()}`,
      name: player.name,
      team: selectedTeam.name,
      position: player.position,
      age: player.age,
      salaryCurrent: player.salary,
      draftYear: player.draftYear,
      serviceTime: player.serviceTime,
      stats: player.stats || [
        { year: 2025, war: player.war2025 ?? player.war, salary: player.salary },
        { year: 2026, war: player.war, salary: player.salary }
      ]
    };
    setEditingPlayer({ ...matched });
  };

  const handleSavePlayer = (updatedPlayer: Player) => {
    const updated = players.map(p => p.id === updatedPlayer.id ? updatedPlayer : p);
    setPlayers(updated);
    saveStoredPlayers(updated);
    
    const stat2025 = updatedPlayer.stats.find(s => String(s.year) === '2025');
    const war2025Val = stat2025?.war !== undefined ? stat2025.war : (updatedPlayer.stats[updatedPlayer.stats.length - 1]?.war ?? 0);

    // 로스터 테이블 및 캐시, sessionStorage에도 실시간 반영
    setTeamRoster(prev => {
      const nextList = prev.map(p => {
        if (p.name === updatedPlayer.name || p.id === updatedPlayer.id) {
          return {
            ...p,
            name: updatedPlayer.name,
            age: updatedPlayer.age,
            position: updatedPlayer.position,
            war: Number(Number(war2025Val).toFixed(2)),
            war2025: Number(Number(war2025Val).toFixed(2)),
            targetStat: stat2025 || { year: 2025, war: war2025Val, salary: updatedPlayer.salaryCurrent },
            salary: parsePlayerSalaryToManwon(updatedPlayer.salaryCurrent),
            draftYear: updatedPlayer.draftYear,
            serviceTime: updatedPlayer.serviceTime,
            stats: updatedPlayer.stats
          };
        }
        return p;
      });
      teamDataCacheRef.current[selectedTeam.name] = nextList;
      setTeamDataCache(cache => ({ ...cache, [selectedTeam.name]: nextList }));
      
      const currentStored = getStoredTendencyData() || {};
      saveStoredTendencyData({
        ...currentStored,
        [selectedTeam.name]: nextList
      });
      return nextList;
    });

    setEditingPlayer(null);
    if (selectedPlayerForSim?.id === updatedPlayer.id) {
      setSelectedPlayerForSim(updatedPlayer);
    }
  };

  const fetchAnalysis = async (team: Team) => {
    setIsLoading(true);
    try {
      const teamPlayers = teamRoster.length > 0
        ? teamRoster.map(p => ({
            id: p.id || p.name,
            name: p.name,
            team: team.name,
            position: p.position,
            age: p.age,
            salaryCurrent: p.salary,
            draftYear: p.draftYear,
            serviceTime: p.serviceTime,
            stats: [{ year: 2026, war: p.war, salary: p.salary }]
          }))
        : players.filter(p => p.team === team.name) || players;
      
      const response = await fetch('/api/gemini/reverse-engineer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          teamName: team.name,
          batterData: teamPlayers,
          pitcherData: []
        })
      });
      
      if (!response.ok) throw new Error('Failed to fetch analysis');
      const data = await response.json();
      setAnalysisResult(data.result);
    } catch (error) {
      console.error(error);
      setAnalysisResult({
        stat_weights: {
          batter: [
            { stat: 'wRC+', weight: 45 },
            { stat: 'WAR', weight: 35 },
            { stat: 'OPS', weight: 20 },
          ],
          pitcher: [
            { stat: 'WAR', weight: 50 },
            { stat: 'ERA+', weight: 30 },
            { stat: 'FIP', weight: 20 },
          ]
        },
        overvalued_stat: {
          stat: '불펜 홀드/세이브',
          reason: '최근 3년간 불펜 과부하로 인해 필승조에 프리미엄을 부여하는 경향이 강함.'
        },
        outliers: [
          { name: '노시환', isOverpaid: false, reason: '스탯 대비 연차 보상(서비스 타임) 한계로 인해 리그 평균보다 적은 연봉 수령 중.' },
          { name: '최정', isOverpaid: true, reason: '프랜차이즈 스타 프리미엄 및 장기 FA 계약의 영향으로 스탯 대비 연봉이 높게 책정됨.' }
        ],
        player_evaluations: teamRoster.map(p => ({
          player_name: p.name,
          calculated_salary: p.war * 130000000,
          status: p.salary > p.war * 130000000 * 1.2 ? 'Premium' : p.salary < p.war * 130000000 * 0.8 ? 'Underpaid' : 'Fair'
        }))
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Scatter plot data mapping (연봉 정보가 있는 선수만 반영)
  const scatterData = (teamRoster.length > 0
    ? teamRoster
    : players.filter(p => p.team === selectedTeam.name).map(p => ({
        name: p.name,
        war: p.stats[p.stats.length - 1]?.war ?? 0,
        salary: parsePlayerSalaryToManwon(p.salaryCurrent)
      }))
    )
    .filter(p => typeof p.salary === 'number' && p.salary > 0)
    .map(p => ({
      name: p.name,
      war: p.war,
      salary: parsePlayerSalaryToManwon(p.salary)
    }));

  const handleScatterClick = (data: any) => {
    if (data && data.name) {
      setSelectedScatterPlayer(data.name);
      const row = document.getElementById(`player-row-${data.name}`);
      if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  const sortedTeams = useMemo(() => {
    return mockTeams
      .map((team) => {
        const canonical = normalizeKboTeamName(team.name);
        const isSelected = selectedTeam.id === team.id;
        const roster = (isSelected && teamRoster.length > 0)
          ? teamRoster
          : (teamDataCache[team.name] || teamDataCacheRef.current[team.name] || []);

        let allPayroll = 0;
        let targetPayroll = 0;
        let targetCount = 0;
        let allCount = 0;

        if (roster && roster.length > 0) {
          const validPlayers = roster.filter((p) => {
            if (typeof p.salary !== 'number' || p.salary <= 0) return false;
            const pTeam = normalizeKboTeamName(p.team);
            return !pTeam || pTeam === canonical;
          });

          allPayroll = validPlayers.reduce((sum, p) => sum + (p.salary || 0), 0);
          allCount = validPlayers.length;

          const targetList = validPlayers.filter((p) => isPurePerformanceTargetPlayer(p, canonical));
          targetPayroll = targetList.reduce((sum, p) => sum + (p.salary || 0), 0);
          targetCount = targetList.length;
        } else if (teamPayrollMap[team.name] !== undefined) {
          allPayroll = teamPayrollMap[team.name];
        } else {
          const cp = team.currentPayroll || 0;
          allPayroll = cp >= 100000000 ? Math.round(cp / 10000) : cp;
        }

        const calculatedPayroll = activeTab === 'target' ? targetPayroll : allPayroll;

        return {
          ...team,
          calculatedPayroll,
          allPayroll,
          targetPayroll,
          targetCount,
          allCount
        };
      })
      .sort((a, b) => (b.calculatedPayroll || 0) - (a.calculatedPayroll || 0));
  }, [teamPayrollMap, teamDataCache, selectedTeam.id, selectedTeam.name, teamRoster, activeTab]);

  return (
    <div className="flex flex-col lg:flex-row h-full w-full bg-[#0B0D14] overflow-y-auto lg:overflow-hidden text-gray-200">
      {/* 좌측 25% (모바일에서는 상단 가로 스크롤): 구단 선택 패널 */}
      <div className="w-full lg:w-1/4 lg:min-w-[260px] lg:max-w-[320px] border-b lg:border-b-0 lg:border-r border-white/10 bg-[#0E111A] flex flex-col shrink-0">
        <div className="p-4 border-b border-white/10 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-gold" />
              구단 연봉 산정 역산
            </h2>
            <button
              onClick={refreshAllTeamsRosters}
              disabled={isAllTeamsRefreshing}
              title="10개 구단 전체 데이터 구글 DB에서 최신으로 새로고침"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gold/15 hover:bg-gold/25 text-gold border border-gold/30 text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isAllTeamsRefreshing ? 'animate-spin' : ''}`} />
              <span className="whitespace-nowrap">{isAllTeamsRefreshing ? '동기화 중...' : '전체 새로고침'}</span>
            </button>
          </div>
          <p className="text-[11px] text-gray-400 tracking-tight leading-relaxed">
            AI가 구단의 연봉 협상 기준을 역추적하여 가장 가중치가 높은 스탯을 분석합니다.
          </p>

          {/* 좌측 구단 패널 2중 탭: 전체 로스터 vs 순수 고과 대상자 */}
          <div className="grid grid-cols-2 bg-black/60 p-1 rounded-xl border border-white/10 text-xs mt-0.5">
            <button
              type="button"
              id="sidebar-roster-tab-all"
              onClick={() => setActiveTab('all')}
              className={`py-1.5 px-2 rounded-lg font-bold transition-all duration-200 cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap text-center ${
                activeTab === 'all'
                  ? 'bg-gold text-black shadow-md'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <span>전체 로스터</span>
            </button>
            <button
              type="button"
              id="sidebar-roster-tab-target"
              onClick={() => setActiveTab('target')}
              className={`py-1.5 px-2 rounded-lg font-bold transition-all duration-200 cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap text-center ${
                activeTab === 'target'
                  ? 'bg-gold text-black shadow-md'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <span>순수 고과 대상자</span>
            </button>
          </div>
        </div>
        <div className="flex lg:flex-col overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto lg:flex-1 p-3 gap-2 lg:gap-0 lg:space-y-1.5">
          {sortedTeams.map((team) => {
            const isSelected = selectedTeam.id === team.id;
            return (
              <button
                key={team.id}
                onClick={() => setSelectedTeam(team)}
                className={`shrink-0 w-[180px] lg:w-full text-left px-3.5 py-3 rounded-xl transition-all duration-200 cursor-pointer ${
                  isSelected
                    ? 'bg-gold/15 border border-gold/40 text-white shadow-lg shadow-gold/10'
                    : 'bg-[#131722]/50 border border-white/5 text-gray-400 hover:bg-[#131722] hover:text-white hover:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className={`font-bold text-[16px] ${isSelected ? 'text-gold' : 'text-white'}`}>{team.name}</div>
                  {isSelected && (
                    <span className="w-2 h-2 rounded-full bg-gold animate-pulse" />
                  )}
                </div>
                <div className="text-[12px] mt-1 font-medium flex items-center justify-between">
                  <span className="text-white text-[12px] whitespace-nowrap">
                    {activeTab === 'target' ? '고과 대상 총액:' : '총 연봉:'}
                  </span>
                  <div className="flex items-center gap-1.5 font-mono text-[12px]">
                    <span className={`font-bold ${isSelected ? 'text-gold' : 'text-gray-300'}`}>
                      {team.calculatedPayroll > 0 ? formatCurrency(team.calculatedPayroll) : (isAllTeamsRefreshing ? '계산 중...' : '-')}
                    </span>
                    {activeTab === 'target' && team.targetCount > 0 && (
                      <span className="text-[11px] text-gray-400 font-sans font-normal">
                        ({team.targetCount}명)
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 우측 75%: 대시보드 */}
      <div className="flex-1 min-w-0 flex flex-col lg:h-full lg:overflow-y-auto p-4 md:p-6 gap-6 bg-[#0B0D14]">
        {/* 최상단: 인터랙티브 로스터 테이블 */}
        <div className="min-h-[350px] bg-[#131722] border border-white/10 rounded-2xl flex flex-col overflow-hidden shrink-0 shadow-xl">
          <div className="p-4 md:p-5 border-b border-white/10 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <h3 className="text-[18px] font-bold text-white flex items-center gap-2">
                  <span>{selectedTeam.name}</span> 인터랙티브 로스터
                </h3>
                {isDbLoaded ? (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-bold font-mono flex items-center gap-1">
                    <Database className="w-3 h-3" />
                    Google DB 연동
                  </span>
                ) : (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-400 font-bold font-mono">
                    로컬/기본 로스터
                  </span>
                )}
              </div>

              {/* 탭 버튼: 전체 로스터 vs 순수 고과 대상자 (Segmented Control) */}
              <div className="flex items-center bg-black/60 p-1 rounded-xl border border-white/10 text-xs">
                <button
                  type="button"
                  id="roster-tab-all"
                  onClick={() => setActiveTab('all')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all duration-200 cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    activeTab === 'all'
                      ? 'bg-gold text-black shadow-md'
                      : 'text-gray-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  전체 로스터
                </button>
                <button
                  type="button"
                  id="roster-tab-target"
                  onClick={() => setActiveTab('target')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all duration-200 cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    activeTab === 'target'
                      ? 'bg-gold text-black shadow-md'
                      : 'text-gray-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <span>순수 고과 대상자</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                    activeTab === 'target' ? 'bg-black/20 text-black' : 'bg-gold/20 text-gold'
                  }`}>
                    필터링
                  </span>
                </button>
              </div>

              {/* 제목 영역: activeTab에 따른 동적 연봉 총합 및 요약 표시 */}
              <div className="flex flex-col justify-center gap-1 bg-black/40 border border-white/10 px-3 py-1.5 rounded-xl text-xs">
                {/* 1행: 연봉 총액 및 평균, 인원수 */}
                <div className="flex items-center gap-2.5 text-xs whitespace-nowrap">
                  <div className="flex items-center gap-1.5 text-gray-300 whitespace-nowrap">
                    <span className="text-white font-medium whitespace-nowrap">
                      {activeTab === 'target' ? '고과 대상 연봉총액:' : '총 연봉:'}
                    </span>
                    <span className="font-bold font-mono text-gold whitespace-nowrap">
                      {formatCurrency(rosterTotalSalary)}
                    </span>
                  </div>
                  <span className="text-white/20">|</span>
                  <div className="flex items-center gap-1.5 text-gray-300 whitespace-nowrap">
                    <span className="text-white font-medium whitespace-nowrap">평균:</span>
                    <span className="font-bold font-mono text-emerald-400 whitespace-nowrap">
                      {formatCurrency(rosterAvgSalary)}
                    </span>
                    <span className="text-gray-300 font-mono whitespace-nowrap">({rosterPlayerCount}명)</span>
                  </div>
                </div>

                {/* 2행: 줄바꿈으로 별도 분리된 제외 기준 안내 */}
                {activeTab === 'target' && (
                  <div className="flex items-center gap-1.5 text-[11px] text-amber-400 font-medium whitespace-nowrap pt-0.5 border-t border-white/5">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                    <span>외국인 / FA / 다년 계약 / 10억 이상 / 신인 / 스몰 샘플(타자 50타석·투수 20이닝 미만) 제외</span>
                  </div>
                )}
              </div>
            </div>
            
            <div className="flex flex-wrap items-center gap-2">
              {/* 항목별 다기능 필터 컨트롤 */}
              <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded-xl p-1 text-xs">
                <div className="flex items-center gap-1 text-gray-400 pl-1.5">
                  <Filter className="w-3.5 h-3.5 text-gold shrink-0" />
                  <span className="text-[11px] text-white text-center font-bold whitespace-nowrap">필터:</span>
                </div>
                
                <select
                  value={filterCategory}
                  onChange={(e) => {
                    const cat = e.target.value as FilterCategory;
                    setFilterCategory(cat);
                    setFilterQuery(cat === 'name' ? '' : 'ALL');
                  }}
                  className="bg-black/60 text-gray-200 text-xs px-2.5 py-1.5 rounded-lg border border-white/10 font-medium focus:outline-none focus:border-gold cursor-pointer"
                  title="필터 기준 항목 선택"
                >
                  <option value="ALL" className="bg-dark-bg text-gray-200">전체 항목</option>
                  <option value="name" className="bg-dark-bg text-gray-200">선수명</option>
                  <option value="age" className="bg-dark-bg text-gray-200">나이</option>
                  <option value="position" className="bg-dark-bg text-gray-200">포지션</option>
                  <option value="war" className="bg-dark-bg text-gray-200">25년 스탯(WAR)</option>
                  <option value="salary" className="bg-dark-bg text-gray-200">26년 확정 연봉</option>
                  <option value="draftYear" className="bg-dark-bg text-gray-200">입단 연도</option>
                  <option value="serviceTime" className="bg-dark-bg text-gray-200">등록일수</option>
                </select>

                {/* 서브 필터 컨트롤 */}
                {filterCategory === 'name' && (
                  <div className="relative flex items-center">
                    <Search className="w-3 h-3 text-gray-400 absolute left-2 pointer-events-none" />
                    <input
                      type="text"
                      value={filterQuery}
                      onChange={(e) => setFilterQuery(e.target.value)}
                      placeholder="선수명 검색..."
                      className="bg-black/60 border border-white/20 rounded pl-7 pr-6 py-1 text-xs text-white focus:outline-none focus:border-gold w-32 placeholder:text-gray-500"
                    />
                    {filterQuery && (
                      <button
                        type="button"
                        onClick={() => setFilterQuery('')}
                        className="absolute right-1.5 text-gray-400 hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}

                {filterCategory === 'age' && (
                  <select
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    className="bg-black/60 border border-white/20 rounded text-gray-200 text-xs px-2 py-1 font-medium focus:outline-none focus:border-gold cursor-pointer"
                  >
                    <option value="ALL" className="bg-dark-bg text-gray-200">전체 나이</option>
                    <option value="under_25" className="bg-dark-bg text-gray-200">25세 이하 (유망주)</option>
                    <option value="26_to_29" className="bg-dark-bg text-gray-200">26세 ~ 29세 (전성기)</option>
                    <option value="30_to_34" className="bg-dark-bg text-gray-200">30세 ~ 34세 (베테랑)</option>
                    <option value="over_35" className="bg-dark-bg text-gray-200">35세 이상 (최고참)</option>
                  </select>
                )}

                {filterCategory === 'position' && (
                  <select
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    className="bg-black/60 border border-white/20 rounded text-gray-200 text-xs px-2 py-1 font-medium focus:outline-none focus:border-gold cursor-pointer"
                  >
                    <option value="ALL" className="bg-dark-bg text-gray-200">전체 포지션</option>
                    <option value="투수" className="bg-dark-bg text-gray-200">투수</option>
                    <option value="포수" className="bg-dark-bg text-gray-200">포수</option>
                    <option value="내야수" className="bg-dark-bg text-gray-200">내야수</option>
                    <option value="외야수" className="bg-dark-bg text-gray-200">외야수</option>
                    <option value="지명타자" className="bg-dark-bg text-gray-200">지명타자</option>
                  </select>
                )}

                {filterCategory === 'war' && (
                  <select
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    className="bg-black/60 border border-white/20 rounded text-gray-200 text-xs px-2 py-1 font-medium focus:outline-none focus:border-gold cursor-pointer"
                  >
                    <option value="ALL" className="bg-dark-bg text-gray-200">전체 스탯</option>
                    <option value="war_4_plus" className="bg-dark-bg text-gray-200">WAR 4.0 이상 (특급/MVP)</option>
                    <option value="war_2_5_to_4" className="bg-dark-bg text-gray-200">WAR 2.5 ~ 4.0 (주전급)</option>
                    <option value="war_1_to_2_5" className="bg-dark-bg text-gray-200">WAR 1.0 ~ 2.5 (로테이션)</option>
                    <option value="war_0_to_1" className="bg-dark-bg text-gray-200">WAR 0.0 ~ 1.0 (대체선수)</option>
                    <option value="war_under_0" className="bg-dark-bg text-gray-200">WAR 0.0 미만 (부진)</option>
                  </select>
                )}

                {filterCategory === 'salary' && (
                  <select
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    className="bg-black/60 border border-white/20 rounded text-gray-200 text-xs px-2 py-1 font-medium focus:outline-none focus:border-gold cursor-pointer"
                  >
                    <option value="ALL" className="bg-dark-bg text-gray-200">전체 연봉</option>
                    <option value="salary_10uk_plus" className="bg-dark-bg text-gray-200">10억원 이상 (초고액)</option>
                    <option value="salary_5uk_to_10uk" className="bg-dark-bg text-gray-200">5억 ~ 10억원 (고액)</option>
                    <option value="salary_1uk_to_5uk" className="bg-dark-bg text-gray-200">1억 ~ 5억원 (억대 연봉)</option>
                    <option value="salary_5000_to_1uk" className="bg-dark-bg text-gray-200">5,000만 ~ 1억원</option>
                    <option value="salary_under_5000" className="bg-dark-bg text-gray-200">5,000만원 미만</option>
                  </select>
                )}

                {filterCategory === 'draftYear' && (
                  <select
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    className="bg-black/60 border border-white/20 rounded text-gray-200 text-xs px-2 py-1 font-medium focus:outline-none focus:border-gold cursor-pointer"
                  >
                    <option value="ALL" className="bg-dark-bg text-gray-200">전체 연도</option>
                    <option value="draft_2022_plus" className="bg-dark-bg text-gray-200">2022년 이후 (루키/신예)</option>
                    <option value="draft_2017_to_2021" className="bg-dark-bg text-gray-200">2017년 ~ 2021년 입단</option>
                    <option value="draft_2011_to_2016" className="bg-dark-bg text-gray-200">2011년 ~ 2016년 입단</option>
                    <option value="draft_2010_under" className="bg-dark-bg text-gray-200">2010년 이전 (베테랑)</option>
                  </select>
                )}

                {filterCategory === 'serviceTime' && (
                  <select
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    className="bg-black/60 border border-white/20 rounded text-gray-200 text-xs px-2 py-1 font-medium focus:outline-none focus:border-gold cursor-pointer"
                  >
                    <option value="ALL" className="bg-dark-bg text-gray-200">전체 등록일수</option>
                    <option value="service_fa_plus" className="bg-dark-bg text-gray-200">7년 이상 (FA 대상/임박)</option>
                    <option value="service_5_to_7" className="bg-dark-bg text-gray-200">5년 ~ 7년 미만</option>
                    <option value="service_3_to_5" className="bg-dark-bg text-gray-200">3년 ~ 5년 미만</option>
                    <option value="service_under_3" className="bg-dark-bg text-gray-200">3년 미만 (저연차)</option>
                  </select>
                )}

                {/* 필터 활성화 시 해제 버튼 */}
                {filterCategory !== 'ALL' && filterQuery !== 'ALL' && filterQuery !== '' && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterCategory('ALL');
                      setFilterQuery('');
                    }}
                    title="필터 초기화"
                    className="flex items-center gap-1 text-[10px] text-amber-400 hover:text-amber-300 bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/30 px-1.5 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <X className="w-3 h-3" />
                    <span>해제</span>
                  </button>
                )}
              </div>

              <button
                onClick={() => loadTeamRoster(selectedTeam.name, true)}
                disabled={isRosterLoading}
                title="구글 DB 최신 로스터 강제 새로고침 (캐시 갱신)"
                className="flex items-center gap-1.5 bg-black/40 hover:bg-black/60 text-gray-300 border border-white/10 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRosterLoading ? 'animate-spin text-gold' : ''}`} />
                <span>새로고침</span>
              </button>
            </div>

          </div>
          <div className="flex-1 overflow-x-auto overflow-y-auto max-h-[420px]">
            <table className="w-full min-w-[760px] text-center text-xs text-gray-300 border-collapse table-fixed">
              <colgroup>
                <col className="w-[12%]" />
                <col className="w-[7%]" />
                <col className="w-[9%]" />
                <col className="w-[8%]" />
                <col className="w-[13%]" />
                <col className="w-[21%]" />
                <col className="w-[10%]" />
                <col className="w-[10%]" />
                <col className="w-[10%]" />
              </colgroup>
              <thead className="bg-[#121620] text-[13px] uppercase text-white sticky top-0 z-10 border-b border-white/10 shadow-sm">
                <tr>
                  <th 
                    onClick={() => handleSort('name')}
                    className="px-2 py-2.5 font-bold text-center select-none cursor-pointer hover:bg-white/5 hover:text-white transition-colors group whitespace-nowrap"
                    title="선수명 정렬"
                  >
                    <div className="inline-flex items-center justify-center relative">
                      <span className={`text-[13px] ${sortField === 'name' ? 'text-gold' : 'text-white'}`}>선수명</span>
                      <span className="absolute left-full ml-1 flex items-center">
                        {sortField === 'name' ? (
                          sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-gold shrink-0" /> : <ArrowDown className="w-3 h-3 text-gold shrink-0" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        )}
                      </span>
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('age')}
                    className="px-2 py-2.5 font-bold text-center select-none cursor-pointer hover:bg-white/5 hover:text-white transition-colors group whitespace-nowrap"
                    title="나이 정렬"
                  >
                    <div className="inline-flex items-center justify-center relative">
                      <span className={`text-[13px] ${sortField === 'age' ? 'text-gold' : 'text-white'}`}>나이</span>
                      <span className="absolute left-full ml-1 flex items-center">
                        {sortField === 'age' ? (
                          sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-gold shrink-0" /> : <ArrowDown className="w-3 h-3 text-gold shrink-0" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        )}
                      </span>
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('position')}
                    className="px-2 py-2.5 font-bold text-center select-none cursor-pointer hover:bg-white/5 hover:text-white transition-colors group whitespace-nowrap"
                    title="포지션 정렬"
                  >
                    <div className="inline-flex items-center justify-center relative">
                      <span className={`text-[13px] ${sortField === 'position' ? 'text-gold' : 'text-white'}`}>포지션</span>
                      <span className="absolute left-full ml-1 flex items-center">
                        {sortField === 'position' ? (
                          sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-gold shrink-0" /> : <ArrowDown className="w-3 h-3 text-gold shrink-0" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        )}
                      </span>
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('games')}
                    className="px-2 py-2.5 font-bold text-center select-none cursor-pointer hover:bg-white/5 hover:text-white transition-colors group whitespace-nowrap"
                    title="25년 출장 경기수(G) 정렬"
                  >
                    <div className="inline-flex items-center justify-center relative">
                      <span className={`text-[13px] ${sortField === 'games' ? 'text-gold' : 'text-white'}`}>게임수</span>
                      <span className="absolute left-full ml-1 flex items-center">
                        {sortField === 'games' ? (
                          sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-gold shrink-0" /> : <ArrowDown className="w-3 h-3 text-gold shrink-0" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        )}
                      </span>
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('war')}
                    className="px-2 py-2.5 font-bold text-center select-none cursor-pointer hover:bg-white/5 hover:text-white transition-colors group whitespace-nowrap"
                    title="25년 스탯(WAR) 정렬"
                  >
                    <div className="inline-flex items-center justify-center relative">
                      <span className={`text-[13px] ${sortField === 'war' ? 'text-gold' : 'text-white'}`}>25년 스탯(WAR)</span>
                      <span className="absolute left-full ml-1 flex items-center">
                        {sortField === 'war' ? (
                          sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-gold shrink-0" /> : <ArrowDown className="w-3 h-3 text-gold shrink-0" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        )}
                      </span>
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('salary')}
                    className="px-2 py-2.5 font-bold text-center select-none cursor-pointer hover:bg-white/5 hover:text-white transition-colors group whitespace-nowrap"
                    title="26년 확정 연봉 정렬"
                  >
                    <div className="inline-flex items-center justify-center relative">
                      <span className={`text-[13px] ${sortField === 'salary' ? 'text-gold' : 'text-white'}`}>26년 확정 연봉</span>
                      <span className="absolute left-full ml-1 flex items-center">
                        {sortField === 'salary' ? (
                          sortDirection === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-gold shrink-0 text-[13px]" /> : <ArrowDown className="w-3.5 h-3.5 text-gold shrink-0 text-[13px]" />
                        ) : (
                          <ArrowUpDown className="w-3.5 h-3.5 text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 text-[13px]" />
                        )}
                      </span>
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('draftYear')}
                    className="px-2 py-2.5 font-bold text-center select-none cursor-pointer hover:bg-white/5 hover:text-white transition-colors group whitespace-nowrap"
                    title="입단 연도 정렬"
                  >
                    <div className="inline-flex items-center justify-center relative">
                      <span className={`text-[13px] ${sortField === 'draftYear' ? 'text-gold' : 'text-white'}`}>입단 연도</span>
                      <span className="absolute left-full ml-1 flex items-center">
                        {sortField === 'draftYear' ? (
                          sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-gold shrink-0" /> : <ArrowDown className="w-3 h-3 text-gold shrink-0" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        )}
                      </span>
                    </div>
                  </th>
                  <th 
                    onClick={() => handleSort('serviceTime')}
                    className="px-2 py-2.5 font-bold text-center select-none cursor-pointer hover:bg-white/5 hover:text-white transition-colors group whitespace-nowrap"
                    title="등록일수 정렬"
                  >
                    <div className="inline-flex items-center justify-center relative">
                      <span className={`text-[13px] ${sortField === 'serviceTime' ? 'text-gold' : 'text-white'}`}>등록일수</span>
                      <span className="absolute left-full ml-1 flex items-center">
                        {sortField === 'serviceTime' ? (
                          sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-gold shrink-0" /> : <ArrowDown className="w-3 h-3 text-gold shrink-0" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        )}
                      </span>
                    </div>
                  </th>
                  <th className="px-2 py-2.5 font-bold text-center whitespace-nowrap text-[13px] text-white">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {isRosterLoading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-gray-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Loader2 className="w-6 h-6 animate-spin text-gold" />
                        <span className="text-xs font-medium">Google DB에서 '{selectedTeam.name}' 선수단 로스터를 조회 중입니다...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredPlayers.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-gray-400">
                      <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                        <AlertCircle className="w-6 h-6 text-amber-400" />
                        <span className="text-xs font-bold text-gray-300">
                          {activeTab === 'target'
                            ? '순수 고과 대상 기준에 부합하는 선수가 없거나 필터 조건과 일치하지 않습니다'
                            : teamRoster.length > 0 && filterCategory !== 'ALL' && filterQuery !== 'ALL' && filterQuery !== ''
                            ? '선택하신 필터 조건에 부합하는 선수가 없습니다' 
                            : '해당 구단에 연봉 정보가 등록된 선수가 없습니다'}
                        </span>
                        <p className="text-[11px] text-gray-500">
                          {rosterError || (activeTab === 'target' ? "외국인·자유선발, FA 충족자, 등록일수 0일, 신인 및 스몰 샘플(타자 50타석/30경기, 투수 20이닝/20경기 미만) 선수를 제외한 결과입니다." : teamRoster.length > 0 ? '다른 필터 조건을 선택하거나 필터를 해제해 보세요.' : `'${selectedTeam.name}' 소속 선수의 연봉 정보가 구글 스프레드시트 DB에 존재하지 않습니다.`)}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredPlayers.map((pData, idx) => {
                    const warVal = activeTab === 'target' 
                      ? (pData.war2025 ?? pData.war) 
                      : (pData.war ?? pData.war2025);
                    const warText = warVal != null && !isNaN(Number(warVal)) ? Number(warVal).toFixed(2) : '-';
                    const isSelected = selectedScatterPlayer === pData.name;
                    const posText = cleanPosition(pData.position);
                    const gamesDisplay = (pData.g !== undefined && pData.g !== null)
                      ? `${pData.g}`
                      : ((pData.games !== undefined && pData.games !== null) ? `${pData.games}` : '-');
                    
                    return (
                      <tr 
                        key={pData.id || `${pData.name}_${idx}`}
                        id={`player-row-${pData.name}`}
                        className={`transition-colors duration-150 hover:bg-white/5 ${isSelected ? 'bg-gold/15' : ''}`}
                      >
                        <td className={`px-2 py-2.5 font-bold text-white text-xs font-sans text-center whitespace-nowrap truncate ${isSelected ? 'border-l-2 border-gold' : ''}`}>
                          {pData.name}
                        </td>
                        <td className="px-2 py-2.5 text-xs font-sans text-center whitespace-nowrap text-gray-300 truncate">{pData.age}</td>
                        <td className="px-2 py-2.5 text-xs font-sans text-center whitespace-nowrap font-medium text-gray-200 truncate">{posText}</td>
                        <td 
                          className="px-2 py-2.5 text-xs font-mono text-center text-gray-200 whitespace-nowrap truncate"
                          title={gamesDisplay !== '-' ? `2025 시즌 출장 경기수: ${gamesDisplay}경기` : undefined}
                        >
                          {gamesDisplay}
                        </td>
                        <td 
                          className="px-2 py-2.5 text-xs font-mono text-center text-gold font-bold whitespace-nowrap truncate"
                          title={activeTab === 'target' ? '2025 시즌 성적 기준 WAR (26년 연봉 산정 근거)' : undefined}
                        >
                          {warText}
                        </td>
                        <td className="px-2 py-2.5 text-xs font-mono text-center font-bold text-emerald-400 whitespace-nowrap truncate">{formatCurrency(pData.salary)}</td>
                        <td 
                          className="px-2 py-2.5 text-xs font-sans text-center whitespace-nowrap text-gray-300 truncate"
                          title={pData.draftRank ? `지명순위: ${pData.draftRank}` : undefined}
                        >
                          {pData.draftYearDisplay || (typeof pData.draftYear === 'number' ? `${pData.draftYear}년` : pData.draftYear)}
                        </td>
                        <td className="px-2 py-2.5 text-xs font-sans text-center whitespace-nowrap text-gray-300 truncate">{pData.serviceTime}</td>
                        <td className="px-2 py-2.5 text-center whitespace-nowrap text-xs font-sans truncate">
                          <button onClick={() => handleEditPlayer(pData)} className="text-amber-400 hover:text-amber-300 mr-2 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap">수정</button>
                          <button onClick={() => handleDeletePlayer(pData.id)} className="text-red-400 hover:text-red-300 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap">삭제</button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {displayedRoster.length > 0 && (
                <tfoot className="bg-[#121620] border-t border-white/10 font-medium text-xs text-gray-300 sticky bottom-0 z-10 shadow-sm">
                  <tr>
                    <td className="px-2 py-2.5 font-bold text-white text-center whitespace-nowrap truncate text-[11px]">
                      합계 / 평균 ({rosterPlayerCount}명)
                    </td>
                    <td className="px-2 py-2.5 text-center text-white whitespace-nowrap truncate">
                      {rosterPlayerCount > 0 ? `${(displayedRoster.reduce((sum, p) => sum + (typeof p.age === 'number' ? p.age : parseInt(String(p.age)) || 26), 0) / rosterPlayerCount).toFixed(1)}세` : '-'}
                    </td>
                    <td className="px-2 py-2.5 text-center text-white whitespace-nowrap truncate">
                      {filterCategory === 'position' && filterQuery !== 'ALL' ? filterQuery : '전체'}
                    </td>
                    <td className="px-2 py-2.5 text-center text-gray-300 font-mono whitespace-nowrap truncate">
                      {rosterPlayerCount > 0 
                        ? `평균 ${(displayedRoster.reduce((sum, p) => sum + (typeof p.g === 'number' ? p.g : (typeof p.games === 'number' ? p.games : parseInt(String(p.g || p.games || 0)) || 0)), 0) / rosterPlayerCount).toFixed(0)}G`
                        : '-'}
                    </td>
                    <td className="px-2 py-2.5 text-center font-bold text-gold whitespace-nowrap truncate">
                      평균 {rosterAvgWar}
                    </td>
                    <td 
                      className="px-2 py-1.5 text-center"
                      title={`합계: ${formatCurrency(rosterTotalSalary)} / 평균: ${formatCurrency(rosterAvgSalary)}`}
                    >
                      <div className="flex flex-col items-center justify-center leading-tight">
                        <span className="font-bold text-gold font-mono text-xs whitespace-nowrap">
                          {formatCurrency(rosterTotalSalary)}
                        </span>
                        <span className="text-[10px] text-emerald-400 font-medium font-mono whitespace-nowrap mt-0.5">
                          (평균 {formatCurrency(rosterAvgSalary)})
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-center text-gray-500 whitespace-nowrap truncate">-</td>
                    <td className="px-2 py-2.5 text-center text-gray-500 whitespace-nowrap truncate">-</td>
                    <td className="px-2 py-2.5 text-center text-gray-500 whitespace-nowrap truncate">-</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* 테이블 아랫 쪽: 총합 및 평균 연봉 요약 바 */}
          <div className="p-3.5 bg-black/60 border-t border-white/5 flex flex-wrap items-center justify-between gap-4 text-xs text-gray-400">
            <div className="flex items-center gap-2">
              <span className="text-white">
                {activeTab === 'target' ? '순수 고과 대상 인원:' : '선수단 인원:'}
              </span>
              <span className="font-bold text-white font-mono">{rosterPlayerCount}명</span>
              {activeTab === 'target' && (
                <span className="text-amber-400/90 font-medium">
                  (외국인·FA·다년계약·10억 이상·루키/성적부재 제외)
                </span>
              )}
              {filterCategory !== 'ALL' && filterQuery !== 'ALL' && filterQuery !== '' && (
                <span className="text-gold font-medium">
                  ({filterCategory === 'name' ? `선수명: "${filterQuery}"` : filterCategory === 'age' ? '나이 필터' : filterCategory === 'position' ? `${filterQuery}` : filterCategory === 'war' ? '25년 스탯(WAR) 필터' : filterCategory === 'salary' ? '26년 연봉 필터' : filterCategory === 'draftYear' ? '입단연도 필터' : '등록일수 필터'} 적용)
                </span>
              )}
              {sortField && (
                <span className="text-[#dddddd] text-[11px] ml-1">
                  • 정렬: {sortField === 'name' ? '선수명' : sortField === 'age' ? '나이' : sortField === 'position' ? '포지션' : sortField === 'war' ? '25년 스탯(WAR)' : sortField === 'salary' ? '26년 확정 연봉' : sortField === 'draftYear' ? '입단 연도' : '등록일수'} ({sortDirection === 'asc' ? '오름차순 ↑' : '내림차순 ↓'})
                </span>
              )}
            </div>

            <div className="flex items-center gap-4 font-mono">
              <div className="flex items-center gap-1.5">
                <span className="text-white">
                  {activeTab === 'target' ? '고과 대상 연봉 총합:' : '26년 확정 연봉 총합:'}
                </span>
                <span className="font-bold text-gold text-sm">{formatCurrency(rosterTotalSalary)}</span>
              </div>
              <span className="text-white/20">|</span>
              <div className="flex items-center gap-1.5">
                <span className="text-white">
                  {activeTab === 'target' ? '대상자 1인당 평균 연봉:' : '26년 1인당 평균 연봉:'}
                </span>
                <span className="font-bold text-emerald-400 text-sm">{formatCurrency(rosterAvgSalary)}</span>
              </div>
            </div>
          </div>

          {/* 🚀 3. ML 기반 연봉 산정 알고리즘 UI (순수 고과 대상자 탭 선택 시에만 표시) */}
          {activeTab === 'target' && (() => {
            const teamNameFull = selectedTeam.name; // 예: "SSG 랜더스"
            const shortTeamName = teamNameFull.split(" ")[0].trim(); // 예: "SSG"
            const canonicalName = normalizeKboTeamName(teamNameFull); // 정규화 이름 (예: "SSG")

            // 💡 UI 구단명(예: "SSG 랜더스")과 DB에 저장된 짧은 구단명(예: "SSG") 유연 매칭 룩업
            const currentMl: TeamMLWeight | null =
              mlWeights[canonicalName] ||
              mlWeights[shortTeamName] ||
              mlWeights[teamNameFull] ||
              (() => {
                const foundKey = Object.keys(mlWeights).find(k => {
                  const normK = normalizeKboTeamName(k);
                  return (
                    k === teamNameFull ||
                    k === shortTeamName ||
                    k === canonicalName ||
                    (canonicalName && normK === canonicalName) ||
                    teamNameFull.includes(k) ||
                    k.includes(shortTeamName)
                  );
                });
                return foundKey ? mlWeights[foundKey] : null;
              })() || null;

            // 매칭된 데이터(currentMl)가 없을 경우 가짜 데이터 폴백 없이 명확한 에러 안내 컴포넌트 렌더링
            if (!currentMl) {
              return (
                <div className="mt-4 p-8 bg-[#131722]/80 border border-dashed border-red-500/30 rounded-xl flex flex-col items-center justify-center text-center gap-2.5 shadow-inner">
                  <AlertCircle className="w-7 h-7 text-red-400 mb-1" />
                  <span className="text-[15px] font-bold text-red-300">'{teamNameFull}' 구단 성향 알고리즘 DB 연동 대기 중</span>
                  <span className="text-xs text-gray-400 mt-1 leading-relaxed">
                    구글 스프레드시트(Team_Weight_DB)에서 해당 구단의 머신러닝 가중치를 불러오지 못했습니다.<br/>
                    파이썬 추출기 스크립트를 다시 실행하여 해당 구단의 데이터가 시트에 정상 업로드되어 있는지 확인해 주세요.
                  </span>
                </div>
              );
            }

            return (
              <div id="team-tendency-dashboard" className="p-4 bg-gradient-to-br from-[#121624] via-[#0E121D] to-[#0A0D16] border-t border-white/10 flex flex-col gap-3.5">
                {/* 패널 헤더: ML 기반 연봉 산정 알고리즘 */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
                      <Cpu className="w-3.5 h-3.5" />
                    </div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <span>{selectedTeam.name}</span>
                      <span className="text-purple-400">ML 기반 연봉 산정 알고리즘</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-purple-400" />
                        다중 선형 회귀(OLS) 모델 분석 완료
                      </span>
                    </h4>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-gray-300 flex items-center gap-1.5">
                      <span className="text-gray-400">표본 크기(N):</span>
                      <strong className="text-white font-bold">{currentMl.sampleSize}명</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 flex items-center gap-1.5">
                      <span>결정계수(R²):</span>
                      <strong className="font-bold">{(currentMl.r2 * 100).toFixed(1)}%</strong>
                    </span>
                  </div>
                </div>

                {/* 다중 회귀 공식 (Regression Equation Bar) */}
                <div className="bg-black/60 border border-purple-500/20 rounded-xl px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-purple-300 font-bold flex-shrink-0">
                    <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                    <span>추정 회귀식:</span>
                  </div>
                  <div className="font-mono text-gray-300 text-[11px] sm:text-xs overflow-x-auto whitespace-nowrap py-1 flex items-center gap-1.5">
                    <span className="text-white font-bold">예상 연봉</span>
                    <span className="text-gray-500">=</span>
                    <span className="text-gold font-bold">{currentMl.intercept.toLocaleString()}만</span>
                    <span className="text-gray-500">+</span>
                    <span className="text-emerald-400 font-bold">({(currentMl.w_sal0 * 100).toFixed(1)}% × 직전연봉)</span>
                    <span className="text-gray-500">+</span>
                    <span className="text-cyan-400 font-semibold">({currentMl.w_war0.toLocaleString()}만 × 당해WAR)</span>
                    <span className="text-gray-500">+</span>
                    <span className="text-amber-400 font-semibold">({currentMl.w_service.toLocaleString()}만 × 연차)</span>
                    <span className="text-gray-500">
                      {currentMl.w_age < 0 ? '-' : '+'}
                    </span>
                    <span className="text-red-400 font-semibold">({Math.abs(currentMl.w_age).toLocaleString()}만 × 나이)</span>
                  </div>
                </div>

                {/* 메인 지표 Bento 카드 그리드 */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* 카드 1: 3개년 WAR 실적 가중치 */}
                  <div className="bg-black/50 border border-white/10 rounded-xl p-3.5 flex flex-col justify-between gap-2.5 shadow-inner">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs text-gray-300 font-semibold">
                        <TrendingUp className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
                        <span>3개년 WAR 기여도 단가</span>
                      </div>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                        1 WAR 당
                      </span>
                    </div>

                    <div className="space-y-1.5 py-1 text-xs font-mono">
                      <div className="flex items-center justify-between text-gray-300">
                        <span className="text-gray-400 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
                          당해년 WAR:
                        </span>
                        <span className="font-bold text-cyan-300">
                          {currentMl.w_war0 > 0 ? '+' : ''}{currentMl.w_war0.toLocaleString()}만원
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-gray-400">
                        <span className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-cyan-600"></span>
                          직전 1년 WAR:
                        </span>
                        <span className="text-gray-300">
                          {currentMl.w_war1 > 0 ? '+' : ''}{currentMl.w_war1.toLocaleString()}만원
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-gray-500">
                        <span className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-gray-600"></span>
                          직전 2년 WAR:
                        </span>
                        <span className="text-gray-400">
                          {currentMl.w_war2 > 0 ? '+' : ''}{currentMl.w_war2.toLocaleString()}만원
                        </span>
                      </div>
                    </div>

                    <div className="text-[11px] text-gray-400 pt-2 border-t border-white/5 flex items-center justify-between">
                      <span>최근 시즌 가중 비중</span>
                      <span className="text-white font-semibold font-mono">
                        {((currentMl.w_war0 / (currentMl.w_war0 + currentMl.w_war1 + currentMl.w_war2 || 1)) * 100).toFixed(0)}% 반영
                      </span>
                    </div>
                  </div>

                  {/* 카드 2: 구단 앵커링 및 연공 성향 */}
                  <div className="bg-black/50 border border-white/10 rounded-xl p-3.5 flex flex-col justify-between gap-2.5 shadow-inner">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs text-gray-300 font-semibold">
                        <Activity className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                        <span>구단 앵커링 및 연공 성향</span>
                      </div>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                        하방 경직성
                      </span>
                    </div>

                    <div className="space-y-2 py-1 text-xs font-mono">
                      <div className="flex items-center justify-between">
                        <span className="text-gray-400">직전 연봉 보전율:</span>
                        <span className="font-bold text-emerald-400">
                          {(currentMl.w_sal0 * 100).toFixed(1)}% 방어
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-gray-400">연차(서비스 타임):</span>
                        <span className="font-bold text-amber-300">
                          {currentMl.w_service > 0 ? '+' : ''}{currentMl.w_service.toLocaleString()}만 / 년
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-gray-400">나이(에이징 감가):</span>
                        <span className={`font-bold ${currentMl.w_age < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                          {currentMl.w_age.toLocaleString()}만 / 세
                        </span>
                      </div>
                    </div>

                    <div className="text-[11px] text-gray-400 pt-1.5 border-t border-white/5 flex items-center justify-between">
                      <span>과거 공로 우대 성향</span>
                      <span className="text-white font-semibold font-mono">
                        {currentMl.w_sal0 >= 0.8 ? '매우 강함 (보수적)' : currentMl.w_sal0 >= 0.5 ? '보통' : '실적주의'}
                      </span>
                    </div>
                  </div>

                  {/* 카드 3: 팀 성적 기반 예산 통제 및 신뢰도 */}
                  <div className="bg-gradient-to-br from-purple-900/20 to-black/60 border border-purple-500/30 rounded-xl p-3.5 flex flex-col justify-between gap-2.5 shadow-inner">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs text-white font-semibold">
                        <Shield className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                        <span>팀 성적 예산 통제 & 신뢰도</span>
                      </div>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40">
                        {currentMl.prevRank ? `전년 ${currentMl.prevRank}위` : `R² ${(currentMl.r2 * 100).toFixed(1)}%`}
                      </span>
                    </div>

                    <div className="space-y-1.5 py-1 text-xs font-mono">
                      <div className="flex items-center justify-between">
                        <span className="text-gray-400">인상 관대도 (Budget):</span>
                        <span className="font-bold text-sky-400">
                          {currentMl.incTolerance ? (currentMl.incTolerance * 100).toFixed(1) : "55.0"}% 반영
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-gray-400">삭감 적용률 (Penalty):</span>
                        <span className="font-bold text-rose-400">
                          {currentMl.cutApplied ? (currentMl.cutApplied * 100).toFixed(1) : "60.0"}% 적용
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-gray-500">결정계수 (R²) / 표본:</span>
                        <span className="font-semibold text-gray-300 font-mono">
                          {(currentMl.r2 * 100).toFixed(1)}% ({currentMl.sampleSize}명)
                        </span>
                      </div>
                    </div>

                    <div className="text-[11px] text-gray-400 pt-2 border-t border-white/10 flex items-center justify-between">
                      <span>순위 기반 스케일링</span>
                      <span className="font-bold text-purple-300 font-mono flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        실시간 회귀 적용
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Edit Player Modal */}
      {editingPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-[#131722] border border-white/15 rounded-2xl p-6 flex flex-col max-w-md w-full shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-gold" />
                선수 정보 수정
              </h3>
              <button 
                onClick={() => setEditingPlayer(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-gray-400 mb-1.5 uppercase tracking-wider">선수명</label>
                <input 
                  type="text" 
                  value={editingPlayer.name}
                  onChange={e => setEditingPlayer({...editingPlayer, name: e.target.value})}
                  className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-gold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-400 mb-1.5 uppercase tracking-wider">나이</label>
                  <input 
                    type="number" 
                    value={editingPlayer.age}
                    onChange={e => setEditingPlayer({...editingPlayer, age: parseInt(e.target.value) || 0})}
                    className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-gold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-400 mb-1.5 uppercase tracking-wider">포지션</label>
                  <input 
                    type="text" 
                    value={editingPlayer.position}
                    onChange={e => setEditingPlayer({...editingPlayer, position: e.target.value})}
                    className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-gold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-400 mb-1.5 uppercase tracking-wider">입단 연도</label>
                  <input 
                    type="number" 
                    value={editingPlayer.draftYear}
                    onChange={e => setEditingPlayer({...editingPlayer, draftYear: parseInt(e.target.value) || 0})}
                    className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-gold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-400 mb-1.5 uppercase tracking-wider">등록일수 (년/일)</label>
                  <input 
                    type="text" 
                    value={editingPlayer.serviceTime}
                    onChange={e => setEditingPlayer({...editingPlayer, serviceTime: e.target.value})}
                    className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-gold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-400 mb-1.5 uppercase tracking-wider">현재 연봉 (원 단위)</label>
                <input 
                  type="number" 
                  value={editingPlayer.salaryCurrent}
                  onChange={e => setEditingPlayer({...editingPlayer, salaryCurrent: parseInt(e.target.value) || 0})}
                  className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-gold font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-white/10">
              <button 
                onClick={() => setEditingPlayer(null)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                취소
              </button>
              <button 
                onClick={() => handleSavePlayer(editingPlayer)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-gold to-amber-500 hover:from-amber-400 hover:to-gold text-black transition-all shadow-md shadow-gold/20 cursor-pointer"
              >
                저장
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
