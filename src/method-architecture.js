import {connectionOutcomes} from './colony-film.js?v=method-inter1';

const captions = [
  ["Initialize graph", "初始化搜索图"],
  ["Optional timed bidirectional link", "可选的限时双向连接"],
  ["verified path", "已验证路径"],
  ["timeout", "超时"],
  ["Set incumbent", "设为当前最优解"],
  ["Use the verified path", "导入已验证路径"],
  ["Reuse branches", "复用树分支"],
  ["If enabled, keep full chains", "启用复用时保留完整祖先链"],
  ["Search the current graph", "搜索当前图"],
  ["Reverse", "反向搜索"],
  ["goal · estimate", "目标端 · 估计"],
  ["Forward", "前向搜索"],
  ["start · verify", "起点端 · 验证"],
  ["stop", "终止"],
  ["Output", "输出"],
  ["Best verified σ★", "最优已验证 σ★"],
  ["∅ if unsolved", "无解返回 ∅"],
  ["new batch", "新批次"],
  ["Settle eligible feedback and update Qᵢ", "结算有效反馈并更新 Qᵢ"],
  ["Prior batch + forward use · Keep others pending", "早先批次且经前向搜索使用才结算，其余继续等待"],
  ["Employed bee", "雇佣蜂"],
  ["Equal trials · Compare when feedback settles", "两侧等额试验，反馈齐后比较平均奖励"],
  ["Current μ", "当前 μ"],
  ["Candidate ν", "候选 ν"],
  ["stalled", "停滞"],
  ["active", "活跃"],
  ["Scout bee", "侦察蜂"],
  ["Replace with valid seed", "有合格种子时替换区域"],
  ["Plan the batch", "规划本批采样"],
  ["Base", "基础采样"],
  ["Reserve Bₜ", "预留 Bₜ"],
  ["Trial", "中心试验"],
  ["Equal slots", "等额配额"],
  ["Onlooker bee", "观察蜂"],
  ["Recruit by quality Qᵢ", "按区域质量 Qᵢ 招募"],
  ["Trial and recruitment share cap Cₜ", "试验与招募共享单区域上限 Cₜ"],
  ["Sample and filter", "采样与筛选"],
  ["Valid, distinct, in domain", "有效、不重复、满足准入域"],
  ["partial", "未满"],
  ["Save progress", "保存进度"],
  ["Resume plan", "恢复原计划"],
  ["full batch", "整批已满"],
  ["Insert batch & resume search", "整批入图并恢复搜索"],
];

export function architecture(language) {
  const label = i => captions[i][language === 'zh' ? 1 : 0];
  return `<svg xmlns="http://www.w3.org/2000/svg" class="bma-map" viewBox="7 0 613 1068" role="group" aria-labelledby="bma-flow-title">
  <defs>
    <marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
      <path d="M0 0L6 3L0 6L1.5 3Z" fill="#646954" />
    </marker>
    <g xmlns:ns0="http://www.w3.org/2000/svg" id="bma-bee" fill="currentColor"><ellipse cy="1" rx="5" ry="13" /><circle cy="-12" r="4" /><path d="M-5 9L0 17L5 9M-2-14L-5-20M2-14L5-20" stroke="currentColor" stroke-width="1.7" /><g fill="none" stroke="currentColor" stroke-width="3"><ellipse cx="-10" cy="-5" rx="10" ry="3.2" transform="rotate(30 -10 -5)" /><ellipse cx="-10" cy="5" rx="10" ry="3.2" transform="rotate(-30 -10 5)" /><ellipse cx="10" cy="-5" rx="10" ry="3.2" transform="rotate(-30 10 -5)" /><ellipse cx="10" cy="5" rx="10" ry="3.2" transform="rotate(30 10 5)" /></g><path d="M-5 5Q0 8 5 5M-5 10Q0 13 5 10" stroke="white" stroke-width="1.8" fill="none" /></g>
    </defs>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="0" aria-label="${label(0)}" id="bml-node-0" data-primary="true">
    <rect x="119" y="10" width="402" height="69" rx="5" fill="#fae2ae" stroke="#a77517" stroke-width="2.5" class="bma-node-shape" />
    <text x="320" y="39" font-size="24" font-weight="700" text-anchor="middle" style="fill:#293326">${label(0)}</text>
    <text x="320" y="65" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(1)}</text>
  </g>
  <path d="M320 79V110H179V130" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <path d="M320 110H465V130" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="198" y="104" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(2)}</text>
  <text x="455" y="104" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(3)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="0" aria-label="${label(4)}" data-arch-time="${connectionOutcomes.success}" data-arch-part="1">
    <rect x="42" y="133" width="274" height="66" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="179.0" y="160" font-size="23" font-weight="700" text-anchor="middle" style="fill:#293326">${label(4)}</text>
    <text x="179.0" y="186" font-size="20" font-weight="400" text-anchor="middle" style="fill:#293326">${label(5)}</text>
  </g>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="0" aria-label="${label(6)}" data-arch-time="${connectionOutcomes.timeout}" data-arch-part="2">
    <rect x="330" y="133" width="273" height="66" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="466.5" y="160" font-size="23" font-weight="700" text-anchor="middle" style="fill:#293326">${label(6)}</text>
    <text x="466.5" y="186" font-size="18" font-weight="400" text-anchor="middle" style="fill:#293326">${label(7)}</text>
    <path d="M179 199V214H212" fill="none" stroke="#646954" stroke-width="1.8" />
  </g>
  <path d="M465 199V214H212V230" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="1" aria-label="${label(8)}" id="bml-node-1" data-primary="true">
    <rect x="42" y="233" width="340" height="101" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="212" y="261" font-size="23" font-weight="700" text-anchor="middle" style="fill:#293326">${label(8)}</text>
    <path d="M42 273H382M212 273V334" fill="none" stroke="#646954" stroke-width="1.8" />
    <text x="127" y="299" font-size="22" font-weight="700" text-anchor="middle" style="fill:#293326">${label(9)}</text>
  </g>
  <text x="127" y="323" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(10)}</text>
  <text x="297" y="299" font-size="22" font-weight="700" text-anchor="middle" style="fill:#293326">${label(11)}</text>
  <text x="297" y="323" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(12)}</text>
  <path d="M382 284H438" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="410" y="274" font-size="18" font-weight="400" text-anchor="middle" style="fill:#293326">${label(13)}</text>
  <rect x="440" y="239" width="163" height="89" rx="5" fill="#344031" stroke="#344031" stroke-width="1.6" />
  <text x="521" y="264" font-size="20" font-weight="700" text-anchor="middle" style="fill:#fffef6">${label(14)}</text>
  <text x="521" y="291" font-size="18" font-weight="700" text-anchor="middle" style="fill:#fffef6">${label(15)}</text>
  <text x="521" y="316" font-size="18" font-weight="700" text-anchor="middle" style="fill:#fffef6">${label(16)}</text>
  <path d="M212 334V370" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="282" y="358" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(17)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="2" aria-label="${label(18)}" id="bml-node-2" data-primary="true">
    <rect x="42" y="373" width="561" height="70" rx="5" fill="#f3f3e8" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="322" y="401" font-size="24" font-weight="700" text-anchor="middle" style="fill:#293326">${label(18)}</text>
    <text x="322" y="428" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(19)}</text>
  </g>
  <path d="M322 443V470" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="3" aria-label="${label(20)}" id="bml-node-3" data-primary="true">
    <rect x="42" y="473" width="561" height="77" rx="7" fill="#f0e9f7" stroke="#77569a" stroke-width="2.4" class="bma-role-shape" />
    <use transform="translate(74 513) scale(.94)" color="#77569a" href="#bma-bee" />
    <text x="104" y="505" font-size="24" font-weight="700" text-anchor="start" style="fill:#77569a">${label(20)}</text>
    <text x="104" y="530" font-size="20" font-weight="400" text-anchor="start" style="fill:#383243">${label(21)}</text>
    <rect x="341" y="483" width="116" height="28" rx="4" fill="#e5f0e8" stroke="#81a391" stroke-width="1" />
    <rect x="464" y="483" width="128" height="28" rx="4" fill="#fcf9ff" stroke="#aa8abc" stroke-width="1" />
    <text x="399" y="504" font-size="18" font-weight="700" text-anchor="middle" style="fill:#293326">${label(22)}</text>
    <text x="528" y="504" font-size="18" font-weight="700" text-anchor="middle" style="fill:#293326">${label(23)}</text>
  </g>
  <path d="M175 550V669H320V700" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <path d="M175 598H322" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="245" y="588" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(24)}</text>
  <text x="163" y="635" font-size="19" font-weight="400" text-anchor="end" style="fill:#394030">${label(25)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="4" aria-label="${label(26)}" id="bml-node-4" data-primary="true">
    <rect x="324" y="560" width="279" height="78" rx="7" fill="#e2f1e9" stroke="#247661" stroke-width="2.4" class="bma-role-shape" />
    <use transform="translate(356 600) scale(.94)" color="#247661" href="#bma-bee" />
    <text x="386" y="593" font-size="24" font-weight="700" text-anchor="start" style="fill:#247661">${label(26)}</text>
    <text x="386" y="618" font-size="18" font-weight="400" text-anchor="start" style="fill:#293326">${label(27)}</text>
    <path d="M463 638V669H320" fill="none" stroke="#646954" stroke-width="1.8" />
  </g>
  <rect x="34" y="703" width="577" height="143" rx="8" fill="#f1f1e7" stroke="#c8ccb9" stroke-width="1.4" />
  <text x="49" y="730" font-size="21" font-weight="700" text-anchor="start" style="fill:#293326">${label(28)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="5" aria-label="${label(29)}">
    <rect x="47" y="744" width="128" height="66" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="111.0" y="771" font-size="22" font-weight="700" text-anchor="middle" style="fill:#293326">${label(29)}</text>
    <text x="111.0" y="798" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(30)}</text>
  </g>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="3" aria-label="${label(31)}">
    <rect x="185" y="744" width="134" height="66" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="252.0" y="771" font-size="22" font-weight="700" text-anchor="middle" style="fill:#293326">${label(31)}</text>
    <text x="252.0" y="798" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(32)}</text>
  </g>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="5" aria-label="${label(33)}" id="bml-node-5" data-primary="true">
    <rect x="331" y="738" width="267" height="77" rx="7" fill="#f9e8bd" stroke="#9b660d" stroke-width="2.4" class="bma-role-shape" />
    <use transform="translate(363 778) scale(.94)" color="#9b660d" href="#bma-bee" />
    <text x="393" y="770" font-size="23" font-weight="700" text-anchor="start" style="fill:#9b660d">${label(33)}</text>
    <text x="393" y="795" font-size="19" font-weight="400" text-anchor="start" style="fill:#293326">${label(34)}</text>
  </g>
  <text x="322" y="838" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(35)}</text>
  <path d="M320 846V873" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="6" aria-label="${label(36)}" id="bml-node-6" data-primary="true">
    <rect x="42" y="875" width="325" height="66" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="204.5" y="903" font-size="23" font-weight="700" text-anchor="middle" style="fill:#293326">${label(36)}</text>
    <text x="204.5" y="929" font-size="20" font-weight="400" text-anchor="middle" style="fill:#293326">${label(37)}</text>
  </g>
  <path d="M367 905H442" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="405" y="896" font-size="18" font-weight="400" text-anchor="middle" style="fill:#293326">${label(38)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="6" aria-label="${label(39)}">
    <rect x="444" y="875" width="159" height="66" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="523.5" y="903" font-size="21" font-weight="700" text-anchor="middle" style="fill:#293326">${label(39)}</text>
    <text x="523.5" y="929" font-size="18" font-weight="400" text-anchor="middle" style="fill:#293326">${label(40)}</text>
  </g>
  <path d="M533 941V963H308V944" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" stroke-dasharray="5 4" />
  <path d="M204 941V990" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="142" y="975" font-size="19" font-weight="400" text-anchor="middle" style="fill:#293326">${label(41)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="6" aria-label="${label(42)}">
    <rect x="42" y="993" width="358" height="65" rx="5" fill="#e3f0e8" stroke="#64937c" stroke-width="1.6" class="bma-node-shape" />
    <text x="221" y="1033" font-size="22" font-weight="700" text-anchor="middle" style="fill:#293326">${label(42)}</text>
  </g>
  <path d="M42 1025H18V298H40" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
</svg>`;
}
