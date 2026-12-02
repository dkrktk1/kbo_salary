/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from "react";
import { HashRouter as Router, Routes, Route, useLocation } from "react-router-dom";
import { Menu, Zap } from "lucide-react";
import Sidebar, { NAV_LINKS } from "./components/Sidebar";
import Home from "./components/Home";
import TeamAnalysis from "./components/TeamAnalysis";
import PlayerReport from "./components/PlayerReport";
import Simulator from "./components/Simulator";
import ReverseEngineering from "./components/ReverseEngineering";

function AppLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  // 라우트 변경 시 모바일 메뉴 자동 닫힘
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // ESC 키로 모바일 메뉴 닫기
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  const activeNav = NAV_LINKS.find((link) => link.path === location.pathname) || NAV_LINKS[0];

  return (
    <div className="flex flex-col lg:flex-row h-[100dvh] w-full bg-dark-main text-gray-200 overflow-hidden font-sans">
      {/* 모바일 전용 상단 헤더 바 */}
      <header className="flex lg:hidden items-center justify-between px-4 h-14 bg-[#0A0D14] border-b border-white/10 shrink-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="메인 메뉴 열기"
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/5 hover:bg-gold/15 border border-white/10 hover:border-gold/30 text-gray-200 hover:text-gold transition-colors shrink-0 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
            <span className="text-xs font-bold">메뉴</span>
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-gold to-amber-600 flex items-center justify-center text-black shrink-0">
              <Zap className="w-3.5 h-3.5 fill-black text-black" />
            </div>
            <span className="text-sm font-bold text-white truncate">
              {activeNav.name}
            </span>
          </div>
        </div>
        <span className="text-[11px] font-bold tracking-wider text-gold/90 uppercase shrink-0">
          NOWIWON
        </span>
      </header>

      <Sidebar
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      <main className="flex-1 min-w-0 min-h-0 overflow-hidden relative bg-dark-main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/team" element={<TeamAnalysis />} />
          <Route path="/player" element={<PlayerReport />} />
          <Route path="/simulator" element={<Simulator />} />
          <Route path="/reverse-engineering" element={<ReverseEngineering />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <AppLayout />
    </Router>
  );
}

