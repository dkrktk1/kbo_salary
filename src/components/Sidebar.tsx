import { Link, useLocation } from "react-router-dom";
import { LayoutDashboard, Users, User, Calculator, SearchCode, Zap, X } from "lucide-react";
import clsx from "clsx";

export const NAV_LINKS = [
  { name: "에이전시 정보", path: "/", icon: LayoutDashboard },
  { name: "구단 분석", path: "/team", icon: Users },
  { name: "구단 선수 연봉 분석", path: "/reverse-engineering", icon: SearchCode },
  { name: "선수 리포트", path: "/player", icon: User },
  { name: "연봉 시뮬레이터", path: "/simulator", icon: Calculator },
];

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
  const location = useLocation();

  return (
    <>
      {/* 모바일 배경 딤(Backdrop) 오버레이 */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className={clsx(
          "fixed inset-0 bg-black/70 backdrop-blur-xs z-40 transition-opacity duration-300 lg:hidden",
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
      />

      {/* 사이드바 본체: 모바일에서는 슬라이드 드로어, 데스크톱(lg 이상)에서는 좌측 고정 */}
      <aside
        className={clsx(
          "fixed inset-y-0 left-0 z-50 w-[280px] max-w-[82vw] bg-[#0A0D14] border-r border-white/10 flex flex-col shadow-2xl select-none transition-transform duration-300 ease-out",
          "lg:static lg:z-20 lg:w-[30%] lg:min-w-[280px] lg:max-w-[320px] lg:translate-x-0",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* 로고 영역 */}
        <div className="p-5 lg:p-6 border-b border-white/10 bg-[#0A0D14]">
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-gold to-amber-600 flex items-center justify-center text-black font-black shadow-lg shadow-gold/20 shrink-0">
                <Zap className="w-4 h-4 fill-black text-black" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xs tracking-wider font-bold text-gold uppercase">KBO 에이전트 시스템</h1>
                <div className="text-[13px] lg:text-[14px] font-black tracking-tight text-white font-sans truncate">
                  NOWIWON MANAGEMENT GROUP
                </div>
              </div>
            </div>
            {/* 모바일 닫기 버튼 */}
            <button
              type="button"
              onClick={onClose}
              aria-label="메뉴 닫기"
              className="lg:hidden w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-gray-400 font-medium">데이터 기반 연봉 협상 및 전력 분석</p>
        </div>
        
        {/* 메인 메뉴 네비게이션 */}
        <nav className="flex flex-col flex-1 py-4 px-3 space-y-1 bg-[#0A0D14] overflow-y-auto">
          <div className="px-3 py-2 text-[18px] uppercase tracking-wider text-white font-bold">
            메인 메뉴
          </div>
          {NAV_LINKS.map((link) => {
            const Icon = link.icon;
            const isActive = location.pathname === link.path;
            return (
              <Link
                key={link.path}
                to={link.path}
                onClick={onClose}
                className={clsx(
                  "flex items-center gap-3.5 px-3.5 py-3 rounded-xl text-xs font-semibold transition-all group",
                  isActive 
                    ? "bg-gold/15 text-white border border-gold/30 shadow-md shadow-gold/10 font-bold" 
                    : "text-gray-300 hover:text-white hover:bg-white/5 border border-transparent"
                )}
              >
                <div className={clsx(
                  "w-7 h-7 rounded-lg flex items-center justify-center transition-colors shrink-0",
                  isActive ? "bg-gold text-black shadow-sm" : "bg-white/5 text-gray-400 group-hover:text-gold group-hover:bg-gold/10"
                )}>
                  <Icon className="w-3.5 h-3.5 stroke-[2.2]" />
                </div>
                <span className="tracking-tight text-[16px]">{link.name}</span>
                {isActive && (
                  <div className="ml-auto w-1.5 h-1.5 rounded-full bg-gold animate-pulse shrink-0" />
                )}
              </Link>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
