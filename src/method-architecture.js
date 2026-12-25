import {connectionOutcomes} from './colony-film.js';

const captions = [
  ["Initialize graph", "初始化搜索图"],
  ["Optional timed bidirectional connection", "可选的限时双向连接"],
  ["verified path", "已验证路径"],
  ["timeout", "超时"],
  ["Set incumbent", "设为当前最优解"],
  ["Use the verified path", "导入已验证路径"],
  ["Reuse branches", "复用树分支"],
  ["If enabled, keep full ancestor chains", "启用复用时保留完整祖先链"],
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
  ["Earlier batch + forward use · Keep other samples pending", "早先批次且经前向搜索使用才结算，其余继续等待"],
  ["Employed bee", "雇佣蜂"],
  ["Equal trials · Compare when feedback settles", "两侧等额试验，反馈齐后比较平均奖励"],
  ["Current μ", "当前 μ"],
  ["Candidate ν", "候选 ν"],
  ["stalled", "停滞"],
  ["active", "活跃"],
  ["Scout bee", "侦察蜂"],
  ["Replace if a valid seed exists", "有合格种子时替换区域"],
  ["Plan the batch", "规划本批采样"],
  ["Base", "基础采样"],
  ["Reserve Bₜ", "预留 Bₜ"],
  ["Trial", "中心试验"],
  ["Equal quotas", "等额配额"],
  ["Onlooker bee", "观察蜂"],
  ["Recruit by quality Qᵢ", "按区域质量 Qᵢ 招募"],
  ["Trial and recruitment share cap Cₜ", "试验与招募共享单区域上限 Cₜ"],
  ["Sample and filter", "采样与筛选"],
  ["Valid, distinct, in domain", "有效、不重复、满足准入域"],
  ["partial", "未满"],
  ["Save progress", "保存进度"],
  ["Resume plan", "恢复原计划"],
  ["full batch", "整批已满"],
  ["Insert batch and resume search", "整批入图并恢复搜索"],
];

export function architecture(language) {
  const label = i => captions[i][language === 'zh' ? 1 : 0];
  return `<svg xmlns="http://www.w3.org/2000/svg" class="bma-map" viewBox="0 54 640 872" role="group" aria-labelledby="bma-flow-title">
  <rect width="640" height="926" fill="#fbfaf4" stroke="#babeac" />
  <defs>
    <marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
      <path d="M0 0L6 3L0 6L1.5 3Z" fill="#646954" />
    </marker>
    <g xmlns:ns0="http://www.w3.org/2000/svg" id="bma-bee" fill="currentColor"><ellipse cy="1" rx="5" ry="13" /><circle cy="-12" r="4" /><path d="M-5 9L0 17L5 9M-2-14L-5-20M2-14L5-20" stroke="currentColor" stroke-width="1.7" /><g fill="none" stroke="currentColor" stroke-width="3"><ellipse cx="-10" cy="-5" rx="10" ry="3.2" transform="rotate(30 -10 -5)" /><ellipse cx="-10" cy="5" rx="10" ry="3.2" transform="rotate(-30 -10 5)" /><ellipse cx="10" cy="-5" rx="10" ry="3.2" transform="rotate(-30 10 -5)" /><ellipse cx="10" cy="5" rx="10" ry="3.2" transform="rotate(30 10 5)" /></g><path d="M-5 5Q0 8 5 5M-5 10Q0 13 5 10" stroke="white" stroke-width="1.8" fill="none" /></g>
    </defs>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="0" aria-label="${label(0)}" id="bml-node-0" data-primary="true">
    <rect x="119" y="68" width="402" height="55" rx="5" fill="#fae2ae" stroke="#a77517" stroke-width="2.5" class="bma-node-shape" />
    <text x="320" y="91" font-family="Arial" font-size="21" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(0)}</text>
    <text x="320" y="112" font-family="Arial" font-size="17" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(1)}</text>
  </g>
  <path d="M320 123V148H179V164" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <path d="M320 148H465V164" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="198" y="143" font-family="Arial" font-size="15" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(2)}</text>
  <text x="455" y="143" font-family="Arial" font-size="15" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(3)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="0" aria-label="${label(4)}" data-arch-time="${connectionOutcomes.success}" data-arch-part="1">
    <rect x="42" y="166" width="274" height="53" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="179.0" y="188" font-family="Arial" font-size="19" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(4)}</text>
    <text x="179.0" y="209" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(5)}</text>
  </g>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="0" aria-label="${label(6)}" data-arch-time="${connectionOutcomes.timeout}" data-arch-part="2">
    <rect x="330" y="166" width="273" height="53" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="466.5" y="188" font-family="Arial" font-size="19" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(6)}</text>
    <text x="466.5" y="209" font-family="Arial" font-size="15" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(7)}</text>
    <path d="M179 219V231H212" fill="none" stroke="#646954" stroke-width="1.8" />
  </g>
  <path d="M465 219V231H212V244" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="1" aria-label="${label(8)}" id="bml-node-1" data-primary="true">
    <rect x="42" y="246" width="340" height="81" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="212" y="269" font-family="Arial" font-size="20" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(8)}</text>
    <path d="M42 278H382M212 278V327" fill="none" stroke="#646954" stroke-width="1.8" />
    <text x="127" y="299" font-family="Arial" font-size="18" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(9)}</text>
  </g>
  <text x="127" y="318" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(10)}</text>
  <text x="297" y="299" font-family="Arial" font-size="18" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(11)}</text>
  <text x="297" y="318" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(12)}</text>
  <path d="M382 287H454" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="417" y="279" font-family="Arial" font-size="15" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(13)}</text>
  <rect x="456" y="251" width="147" height="71" rx="5" fill="#344031" stroke="#344031" stroke-width="1.6" />
  <text x="530" y="271" font-family="Arial" font-size="17" font-weight="700" text-anchor="middle" style="fill:#fffef6;font-family:Arial,Microsoft YaHei,sans-serif">${label(14)}</text>
  <text x="530" y="293" font-family="Arial" font-size="17" font-weight="700" text-anchor="middle" style="fill:#fffef6;font-family:Arial,Microsoft YaHei,sans-serif">${label(15)}</text>
  <text x="530" y="313" font-family="Arial" font-size="17" font-weight="700" text-anchor="middle" style="fill:#fffef6;font-family:Arial,Microsoft YaHei,sans-serif">${label(16)}</text>
  <path d="M212 327V356" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="271" y="346" font-family="Arial" font-size="15" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(17)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="2" aria-label="${label(18)}" id="bml-node-2" data-primary="true">
    <rect x="42" y="358" width="561" height="56" rx="5" fill="#f3f3e8" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="322" y="381" font-family="Arial" font-size="20" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(18)}</text>
    <text x="322" y="402" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(19)}</text>
  </g>
  <path d="M322 414V436" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="3" aria-label="${label(20)}" id="bml-node-3" data-primary="true">
    <rect x="42" y="438" width="561" height="62" rx="7" fill="#f0e9f7" stroke="#77569a" stroke-width="2.4" class="bma-role-shape" />
    <use transform="translate(74 470)" color="#77569a" href="#bma-bee" />
    <text x="104" y="464" font-family="Arial" font-size="20" font-weight="700" text-anchor="start" style="fill:#77569a;font-family:Arial,Microsoft YaHei,sans-serif">${label(20)}</text>
    <text x="104" y="484" font-family="Arial" font-size="15" font-weight="400" text-anchor="start" style="fill:#383243;font-family:Arial,Microsoft YaHei,sans-serif">${label(21)}</text>
    <rect x="376" y="446" width="99" height="23" rx="4" fill="#e5f0e8" stroke="#81a391" stroke-width="1" />
    <rect x="481" y="446" width="111" height="23" rx="4" fill="#fcf9ff" stroke="#aa8abc" stroke-width="1" />
    <text x="426" y="463" font-family="Arial" font-size="15" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(22)}</text>
    <text x="536" y="463" font-family="Arial" font-size="15" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(23)}</text>
  </g>
  <path d="M175 500V595H320V620" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <path d="M175 538H322" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="245" y="530" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(24)}</text>
  <text x="163" y="568" font-family="Arial" font-size="15" font-weight="400" text-anchor="end" style="fill:#394030;font-family:Arial,Microsoft YaHei,sans-serif">${label(25)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="4" aria-label="${label(26)}" id="bml-node-4" data-primary="true">
    <rect x="324" y="508" width="279" height="62" rx="7" fill="#e2f1e9" stroke="#247661" stroke-width="2.4" class="bma-role-shape" />
    <use transform="translate(356 540)" color="#247661" href="#bma-bee" />
    <text x="386" y="534" font-family="Arial" font-size="20" font-weight="700" text-anchor="start" style="fill:#247661;font-family:Arial,Microsoft YaHei,sans-serif">${label(26)}</text>
    <text x="463" y="554" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(27)}</text>
    <path d="M463 570V595H320" fill="none" stroke="#646954" stroke-width="1.8" />
  </g>
  <rect x="34" y="622" width="577" height="115" rx="8" fill="#f1f1e7" stroke="#c8ccb9" stroke-width="1.4" />
  <text x="49" y="644" font-family="Arial" font-size="18" font-weight="700" text-anchor="start" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(28)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="5" aria-label="${label(29)}">
    <rect x="47" y="655" width="128" height="53" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="111.0" y="677" font-family="Arial" font-size="19" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(29)}</text>
    <text x="111.0" y="698" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(30)}</text>
  </g>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="3" aria-label="${label(31)}">
    <rect x="185" y="655" width="134" height="53" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="252.0" y="677" font-family="Arial" font-size="19" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(31)}</text>
    <text x="252.0" y="698" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(32)}</text>
  </g>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="5" aria-label="${label(33)}" id="bml-node-5" data-primary="true">
    <rect x="331" y="650" width="267" height="62" rx="7" fill="#f9e8bd" stroke="#9b660d" stroke-width="2.4" class="bma-role-shape" />
    <use transform="translate(363 682)" color="#9b660d" href="#bma-bee" />
    <text x="393" y="676" font-family="Arial" font-size="20" font-weight="700" text-anchor="start" style="fill:#9b660d;font-family:Arial,Microsoft YaHei,sans-serif">${label(33)}</text>
    <text x="468" y="696" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(34)}</text>
  </g>
  <text x="392" y="730" font-family="Arial" font-size="15" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(35)}</text>
  <path d="M320 737V758" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="6" aria-label="${label(36)}" id="bml-node-6" data-primary="true">
    <rect x="42" y="760" width="325" height="53" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="204.5" y="782" font-family="Arial" font-size="19" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(36)}</text>
    <text x="204.5" y="803" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(37)}</text>
  </g>
  <path d="M367 784H460" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="414" y="777" font-family="Arial" font-size="15" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(38)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="6" aria-label="${label(39)}">
    <rect x="462" y="760" width="141" height="53" rx="5" fill="#fffef9" stroke="#9da28d" stroke-width="1.6" class="bma-node-shape" />
    <text x="532.5" y="782" font-family="Arial" font-size="19" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(39)}</text>
    <text x="532.5" y="803" font-family="Arial" font-size="16" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(40)}</text>
  </g>
  <path d="M533 813V830H308V815" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" stroke-dasharray="5 4" />
  <path d="M204 813V852" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
  <text x="151" y="840" font-family="Arial" font-size="15" font-weight="400" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(41)}</text>
  <g class="bma-hot" role="button" tabindex="-1" data-arch-stage="6" aria-label="${label(42)}">
    <rect x="42" y="854" width="325" height="52" rx="5" fill="#e3f0e8" stroke="#64937c" stroke-width="1.6" class="bma-node-shape" />
    <text x="204" y="886" font-family="Arial" font-size="18" font-weight="700" text-anchor="middle" style="fill:#293326;font-family:Arial,Microsoft YaHei,sans-serif">${label(42)}</text>
  </g>
  <path d="M42 880H18V298H40" fill="none" stroke="#646954" stroke-width="1.8" marker-end="url(#arr)" />
</svg>`;
}
