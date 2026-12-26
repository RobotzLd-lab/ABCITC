import benchmarks from '../assets/benchmark/series.js?v=full3';

const asset = (name) => new URL('../assets/benchmark/' + name, import.meta.url).href;
const planners = [
  ['HBT*', '#db5546'], ['FIT*', '#b5672c'], ['EIT*', '#338675'], ['AIT*', '#3282a2'],
  ['ABIT*', '#a89539'], ['LBTRRT', '#5a699f'], ['Informed RRT*', '#956eaa'], ['RRT-Connect', '#737980'],
];
const plannerIndices = planners.map((_, i) => i);
const rrtConnect = plannerIndices.at(-1);
const sceneNames = {
  en: { DW: 'Dividing Walls', WG: 'Wall Gap', RR: 'Random Rectangles' },
  zh: { DW: '分隔墙', WG: '墙体缺口', RR: '随机矩形' },
};
const labels = {
  en: {
    title: 'Benchmark explorer', section: 'Simulated experiments',
    intro: 'Across 12 conditions, eight planners ran 100 trials each, for 9,600 runs in 4 to 32 dimensions.',
    matrix: 'All 12 conditions', gainMetric: 'First-solution time reduction vs. FIT*', chooseCell: 'Select a cell to update both charts.',
    matrixNote: 'HBT* had the shortest median time to a first solution in all 12 conditions among the four planners in the primary comparison.',
    selectCase: 'Show results for',
    scene: 'Environment', dimension: 'Dimension', runs: '100 runs per planner', budget: 'time budget',
    success: 'Planning success', cost: 'Solution cost', successAxis: 'Runs with a solution (%)', costAxis: 'Median solution cost',
    timeAxis: 'Computation time (s, log scale)', all: 'All 8', pair: 'Head to head', compare: 'Shown planners',
    baseline: 'Compare with', first: 'Time to first solution', firstShort: 'First solution',
    firstBody: 'shorter median time to a first solution', none: 'The baseline had no finite median first-solution time at the deadline.',
    details: 'All 8 planners', medians: 'Upper medians over 100 runs. Unsolved runs count as infinity.',
    planner: 'Planner', firstTime: 'First time', firstCost: 'First cost', finalCost: 'Final cost',
    sourceNote: 'The paper figure includes uncertainty intervals.', successHint: 'Each step marks another trial finding its first feasible path.',
    costHint: 'Dots mark median first solutions. Cost curves begin when a finite median is available.', rrtNote: 'RRT-Connect is represented by its first-solution dot.',
    inspect: 'Inspect time', at: 'at', lower: 'Lower is better', higher: 'Higher is better', full: 'PDF',
  },
  zh: {
    title: '仿真基准探索', section: '仿真实验',
    intro: '从 4 维到 32 维，8 种规划器在 12 组条件下各运行 100 次，共计 9,600 次仿真试验。',
    matrix: '全部 12 组实验', gainMetric: '相对 FIT* 的首解时间中位数降幅', chooseCell: '选择任一格，同时查看该条件下的成功率与代价。',
    matrixNote: '在主要比较的四种规划器中，HBT* 在全部 12 组条件下的首解时间中位数均最短。',
    selectCase: '查看实验结果',
    scene: '实验环境', dimension: '空间维数', runs: '每个规划器 100 次试验', budget: '规划时限',
    success: '规划成功率', cost: '路径代价', successAxis: '获得可行路径的试验比例 (%)', costAxis: '路径代价中位数',
    timeAxis: '计算时间（秒，对数坐标）', all: '全部 8 种', pair: '双算法对照', compare: '显示的规划器',
    baseline: '对比基线', first: '获得首解的时间', firstShort: '首解',
    firstBody: '首解时间中位数降幅', none: '该基线在时限内的首解时间中位数为无穷大。',
    details: '全部 8 种规划器', medians: '表中为 100 次试验的上中位数。时限内无解的试验记为无穷大。',
    planner: '规划器', firstTime: '首解时间', firstCost: '首解代价', finalCost: '最终代价',
    sourceNote: '论文原图包含不确定性区间。', successHint: '曲线每向上一级，代表又一次试验找到了首条可行路径。',
    costHint: '圆点表示首解中位数，曲线从首次出现有限代价中位数时开始。', rrtNote: 'RRT-Connect 以首解圆点表示。',
    inspect: '查看时刻', at: '于', lower: '越低越好', higher: '越高越好', full: 'PDF',
  },
};

function shortNumber(n) {
  if (n === null || n === undefined) return '∞';
  return String(Number(n.toPrecision(4)));
}

function median(n, digits) {
  return n === null ? '∞' : n.toFixed(digits);
}

function valueAt(series, time) {
  let left = 0;
  let right = series.length;
  while (left < right) {
    const middle = (left + right) >> 1;
    if (series[middle][0] <= time * (1 + 1e-10)) left = middle + 1;
    else right = middle;
  }
  return left ? series[left - 1][1] : null;
}

function summaryRow(benchmark, index) {
  if (benchmark.rows[index]) return benchmark.rows[index];
  const series = benchmark.series[index];
  const [firstTime, firstCost] = series.first ?? [null, null];
  return [firstTime, firstCost];
}

function logTicks(low, high, narrow) {
  const ticks = [];
  for (let power = Math.floor(Math.log10(low)); power <= Math.ceil(Math.log10(high)); power++) {
    for (const factor of [1, 2, 5]) {
      const x = factor * 10 ** power;
      if (x >= low && x <= high * (1 + 1e-9)) ticks.push(x);
    }
  }
  if (ticks.length < 2) return [low, high];
  const minDistance = Math.log(high / low) * (narrow ? 0.175 : 0.09);
  const labeled = [];
  for (const tick of ticks) {
    if (!labeled.length || Math.log(tick / labeled.at(-1)) >= minDistance) labeled.push(tick);
  }
  if (Math.log(high / labeled.at(-1)) > minDistance) labeled.push(high);
  return labeled;
}

function rangeStep(span) {
  const scale = 10 ** Math.floor(Math.log10(Math.max(span, 0.05) / 4));
  const fraction = span / (scale * 4);
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10) * scale;
}

export function initBenchmark() {
  const section = document.getElementById('benchmark');
  if (!section || section.dataset.explorerReady) return;
  section.dataset.explorerReady = 'true';
  section.classList.add('bm-eight');
  section.setAttribute('aria-labelledby', 'bm-heading');
  const state = { scene: 'DW', dim: 32, baseline: 1, mode: 'all', time: 1000 };
  let lastBaseline = state.baseline;
  const metrics = ['success','cost'];
  const axes = new Map();
  let resize;
  let current;
  const language = () => window.siteLang === 'zh' ? 'zh' : 'en';
  const copy = () => labels[language()];
  const key = () => state.scene + state.dim;
  const button = (action, value, active, title) =>
    `<button type="button" data-bm-action="${action}" data-bm-value="${value}" aria-pressed="${active}">${title}</button>`;
  const activeIndices = () => state.mode === 'all' ? plannerIndices : [0, state.baseline];
  function render() {
    const focus = section.contains(document.activeElement) ? document.activeElement : null;
    let selector = null;
    if (focus?.dataset.bmAction) selector = `[data-bm-action="${focus.dataset.bmAction}"][data-bm-value="${focus.dataset.bmValue}"]`;
    if (focus?.id) selector = '#' + focus.id;
    const t = copy();
    const lang = language();
    const title = sceneNames[lang][state.scene];
    current = benchmarks[key()];
    const allBaselines = state.baseline === 'all';
    const rows = plannerIndices.map(i => summaryRow(current, i));
    const baselineTime = allBaselines ? null : current.series[state.baseline].first?.[0];
    const gain = baselineTime
      ? current.gains[state.baseline - 1] ?? 100 * (1 - current.series[0].first[0] / baselineTime)
      : null;
    const options = ['all', ...plannerIndices.slice(1)].map(i =>
      `<option value="${i}" ${state.baseline === i ? 'selected' : ''}>${i === 'all' ? 'ALL' : planners[i][0]}</option>`
    ).join('');
    resize?.disconnect();
    section.innerHTML = `<div class="wrap bm-wrap">
      <header class="bm-heading section-heading"><div><p class="section-label">${t.section}</p><h2 id="bm-heading">${t.title}</h2></div><p class="section-summary">${t.intro}</p></header>
      <div class="bm-cards">
        ${['WG','DW','RR'].map(code => `
          <div class="bm-card ${state.scene===code?'active':''}" role="group" aria-label="${sceneNames[lang][code]}">
            <img src="${asset(code+'.png')}" width="76" height="76" alt="">
            <div><strong>${sceneNames[lang][code]}</strong>
              <div class="bm-keys">${[4,8,16,32].map(d => button('case',code+d,key()===code+d,d+'D')).join('')}</div>
            </div>
          </div>`).join('')}
      </div>
      <div class="bm-board">
        <div class="bm-board-main">
          <div class="bm-board-head"><div><div class="bm-context">${title} <span>/</span> ${state.dim}D</div>
            <p>${t.runs} <b>·</b> ${shortNumber(current.deadline)} s ${t.budget}</p></div>
          </div>
          <div class="bm-chart-nav">
            <span>${t.compare}</span>
            <div class="bm-toggle bm-scope" role="group" aria-label="${t.compare}">
              ${button('mode', 'all', state.mode === 'all', t.all)}${button('mode', 'pair', state.mode === 'pair', t.pair)}
            </div>
          </div>
          <div class="bm-panels">${metrics.map(metric => `<figure class="paired-figure"><h3 id="bm-heading-${metric}">${t[metric]}</h3>
            <div class="bm-plot" tabindex="0" data-metric="${metric}" id="bm-plot-${metric}"></div>
            <figcaption class="bm-chart-note">${metric==='success'?t.successHint:t.costHint+(activeIndices().includes(rrtConnect)?' '+t.rrtNote:'')}</figcaption></figure>`).join('')}</div>
          <p class="bm-chart-note">${t.sourceNote}</p>
        </div>
        <aside class="bm-insight" aria-label="${t.details}">
  <div class="compare-head"><h3>${lang==='zh'?'算法对比':'Planner comparison'}</h3><output id="sample-time"></output></div>
  <p class="guide">${lang==='zh'?'在任一曲线上移动指针，查看对应时刻的规划成功率。':'Hover over either chart to see planning success at that time.'}</p>
  <div class="data-box"><table class="live-data">
    <thead><tr><th>${t.planner}</th><th>${t.firstTime}</th><th>${t.firstCost}</th><th>${lang==="zh"?"规划成功率":"Planning success"}</th></tr></thead>
    <tbody>${rows.map((r,i)=>`<tr class="${i===0?'ours':state.mode==='pair' && state.baseline===i?'chosen':''}"><th scope="row"><button data-compare="${i}" style="--planner:${planners[i][1]}" aria-pressed="${activeIndices().includes(i)}"><i></i>${planners[i][0]}</button></th><td>${median(r[0],4)}</td><td>${r[1]==null?"—":r[1].toFixed(2)}</td><td class="live-success"></td></tr>`).join('')}</tbody>
  </table></div>
  <div class="gain-box"><div><label for="bm-baseline">${t.baseline}</label><div class="bm-select"><select id="bm-baseline">${options}</select></div></div>
  ${allBaselines?'':`<div class="delta"><b>${gain===null?'∞':gain.toFixed(2)+'%'}</b><span>${gain===null?t.none:t.firstBody}</span></div>`}</div>
  <p class="guide">${lang==='zh'?'首解时间（秒）和首解代价取 100 次试验的上中位数。∞ 和 — 表示时限内未获得有限中位数。':'First time (s) and first cost use the upper median of 100 runs. ∞ and — indicate no finite median by the deadline.'}</p>
</aside>
      </div>
    </div>`;
    {
      const el=s=>section.querySelector(s);
      const figures=section.querySelectorAll('.paired-figure');
      const title=el('.bm-board-head');
      title.append(el('.bm-chart-nav'));

      const notes=document.createElement('details');
      notes.className='notes';
      notes.innerHTML='<summary>'+(lang==='zh'?'图表说明':'Reading the charts')+'</summary>';
      for(const [i,f] of [...figures].entries()){
        const unit=document.createElement('span');
        unit.textContent=i?t.costAxis:t.successAxis;
        f.querySelector('h3').append(unit);
        notes.append(f.querySelector('figcaption'));
      }
      notes.append(el('.bm-board-main>p'));
      el('.bm-board-main').append(notes);
    }
    const plots = [...section.querySelectorAll('.bm-plot')];
    const rowsEl = [...section.querySelectorAll('.live-data tbody tr')];
    let hovered = null;
    const restoreOrder = new Map();
    function highlight(index) {
      for (const [line, next] of restoreOrder) {
        line.classList.remove('is-highlighted');
        line.parentNode.insertBefore(line, next);
      }
      restoreOrder.clear();
      for (const plot of plots) {
        const layer = plot.querySelector('.bm-lines');
        const selected = layer.querySelector('[data-trace="' + index + '"]');
        layer.classList.toggle('is-inspecting', !!selected);
        if (selected) {
          layer.classList.remove('bm-traces');
          selected.classList.add('is-highlighted');
          restoreOrder.set(selected, selected.nextSibling);
          layer.append(selected); // Keep coincident lines visible above the rest.
        }
      }
    }
    function syncHighlight() {
      const focused = rowsEl.findIndex(row => row.querySelector('button:focus-visible'));
      highlight(hovered ?? focused);
    }
    rowsEl.forEach((row, i) => {
      row.addEventListener('pointerenter', e => {
        if (e.pointerType === 'touch') return;
        hovered = i;
        syncHighlight();
      });
      row.addEventListener('pointerleave', () => {
        hovered = null;
        syncHighlight();
      });
      row.addEventListener('focusin', syncHighlight);
      row.addEventListener('focusout', () => highlight(hovered));
    });
    const redraw = animate => {
      for (const plot of plots) draw(plot, animate);
      updateCursor();
      if (hovered !== null) syncHighlight();
    };
    redraw(true);
    let lastWidth = Math.round(plots[0].getBoundingClientRect().width);
    if ('ResizeObserver' in window) {
      resize = new ResizeObserver(() => {
        const width = Math.round(plots[0].getBoundingClientRect().width);
        if (width !== lastWidth) {
          lastWidth = width;
          redraw(false);
        }
      });
      resize.observe(plots[0]);
    }
    if (selector) section.querySelector(selector)?.focus({ preventScroll: true });
  }

  function draw(plot, animate) {
    const t = copy();
    const success = plot.dataset.metric === 'success';
    const width = Math.max(230, Math.round(plot.getBoundingClientRect().width) || 580);
    const narrow = width < 460;
    const height = success ? 184 : 220;
    const left = narrow ? 34 : 43;
    const right = width - 14;
    const top = 10;
    const bottom = height - (success ? 9 : 46);
    const starts = current.series.flatMap(p => [p.s[0]?.[0], p.c[0]?.[0], p.first?.[0]].filter(Number.isFinite));
    const low = Math.min(...starts) * 0.87;
    const high = current.deadline;
    const logRange = Math.log(high / low);
    const x = time => left + (right-left) * Math.log(time/low) / logRange;
    let lowY = 0, highY = 100, yStep = 25;
    if (!success) {
      const values = current.series.flatMap(p => [...p.c.map(point => point[1]), ...(p.first ? [p.first[1]] : [])]);
      const min = Math.min(...values);
      const max = Math.max(...values);
      yStep = rangeStep(max - min);
      lowY = Math.max(0, Math.floor(min / yStep) * yStep);
      highY = Math.max(lowY+yStep, Math.ceil(max / yStep) * yStep);
    }
    const y = v => bottom - (bottom-top) * (v-lowY) / (highY-lowY);
    const xLabels = logTicks(low, high, narrow).map(v => `<line x1="${x(v)}" x2="${x(v)}" y1="${top}" y2="${bottom}"/>
      <text x="${x(v)}" y="${bottom+19}" text-anchor="middle">${shortNumber(v)}</text>`).join('');
    let yLabels = '';
    for (let v=lowY; v<=highY + yStep*.001; v+=yStep) {
      yLabels += `<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/>
        <text x="${left-7}" y="${y(v)+4}" text-anchor="end">${shortNumber(v)}</text>`;
    }
    const f = n => Number(n.toFixed(2));
    const indices = [...plannerIndices].reverse();
    const paths = indices.map(i => {
      const series = current.series[i];
      const pts = success ? series.s : series.c;
      let d = success ? `M${left} ${f(y(0))}` : '';
      for (const [time, v] of pts) {
        d += d ? `H${f(x(time))}V${f(y(v))}` : `M${f(x(time))} ${f(y(v))}`;
      }
      if (d) d += 'H' + right;
      const marker = !success && series.first ? `<circle cx="${f(x(series.first[0]))}" cy="${f(y(series.first[1]))}" r="${i ? 3.1 : 4}" fill="${planners[i][1]}" stroke="white" stroke-width="1.2"/>` : '';
      return `<g data-trace="${i}" class="${activeIndices().includes(i) ? "" : "is-filtered"}"><title>${planners[i][0]}</title><path d="${d}" fill="none" stroke="${planners[i][1]}" stroke-width="${i ? 1.85 : 3.2}" opacity="${i ? .87 : 1}" stroke-linejoin="round"/>${marker}</g>`;
    }).join('');
    const axis = success ? t.successAxis : t.costAxis;
    plot.innerHTML = `<svg width="100%" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${sceneNames[language()][state.scene]} ${state.dim}D — ${axis}">
      <text class="bm-axis-title" x="${left}" y="15">${axis}</text>
      <g class="bm-grid">${xLabels}${yLabels}</g>
      <g class="bm-lines ${animate?'bm-traces':''}">${paths}</g><line class="bm-cursor" y1="${top}" y2="${bottom}"/>
      <text class="bm-axis-title" x="${(left+right)/2}" y="${height-3}" text-anchor="middle">${t.timeAxis}</text></svg>`;
    axes.set(plot.dataset.metric, {low,high,left,right,x,logRange});
  }

  function updateCursor() {
    const g = axes.get('success');
    const time = state.time === 1000 ? g.high : g.low * Math.exp(g.logRange * state.time / 1000);
    const at = shortNumber(time) + ' s';

    const t = copy();
    for (const metric of metrics) {
      const cursor = section.querySelector('#bm-plot-'+metric+' .bm-cursor');
      const x = axes.get(metric).x(time);
      cursor.setAttribute('x1',x);
      cursor.setAttribute('x2',x);
    }
    section.querySelector('#sample-time').textContent='t = '+at;
    section.querySelectorAll('.live-success').forEach((cell,i)=>{
      cell.textContent=(valueAt(current.series[i].s,time)??0)+'%';
    });
  }

  section.addEventListener('click', e=>{
    const target=e.target.closest('[data-compare]');
    if(!target)return;
    const i=Number(target.dataset.compare);
    if(!i || (state.mode==='pair' && i===state.baseline))state.mode='all';
    else{state.baseline=i;lastBaseline=i;state.mode='pair';}
    render();
    section.querySelector('[data-compare="'+i+'"]').focus({preventScroll:true});
  });
  function inspectPointer(e) {
    const plot = e.target.closest('.bm-plot');
    if (!plot) return;
    const geometry = axes.get(plot.dataset.metric);
    const bounds = plot.getBoundingClientRect();
    const fraction = (e.clientX-bounds.left-geometry.left)/(geometry.right-geometry.left);
    state.time = Math.round(Math.max(0,Math.min(1,fraction))*1000);
    updateCursor();
  }
  section.addEventListener('click', e => {
    const b = e.target.closest('[data-bm-action]');
    if (!b) { if (e.target.closest('.bm-plot')) inspectPointer(e); return; }
    const action = b.dataset.bmAction;
    if (action === 'case') {
      const [, scene, dim] = /^(WG|DW|RR)(4|8|16|32)$/.exec(b.dataset.bmValue);
      state.scene = scene;
      state.dim = Number(dim);
    } else state[action] = action === 'dim' ? Number(b.dataset.bmValue) : b.dataset.bmValue;
    if (state.mode === 'pair' && state.baseline === 'all') state.baseline = lastBaseline;
    render();
  });
  section.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') inspectPointer(e); });
  section.addEventListener('keydown', e=>{
    if(!e.target.matches('.bm-plot'))return;
    const next={ArrowLeft:state.time-10,ArrowRight:state.time+10,Home:0,End:1000}[e.key];
    if(next===undefined)return;
    e.preventDefault();state.time=Math.max(0,Math.min(1000,next));updateCursor();
  });
  section.addEventListener('change', e => {
    if (e.target.id !== 'bm-baseline') return;
    if (e.target.value === 'all') {
      state.baseline = 'all';
      state.mode = 'all';
    } else {
      state.baseline = Number(e.target.value);
      lastBaseline = state.baseline;
    }
    render();
  });
  window.addEventListener('site:language', render);
  render();
}
