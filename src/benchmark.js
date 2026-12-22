import benchmarks from '../assets/benchmark/series.js?v=full3';

const asset = (name) => new URL('../assets/benchmark/' + name, import.meta.url).href;
const planners = [
  ['ABCITC*', '#ce4524'], ['FIT*', '#d47a10'], ['EIT*', '#568446'], ['AIT*', '#a58b21'],
  ['ABIT*', '#438a94'], ['LBTRRT', '#627998'], ['Informed RRT*', '#8975a4'], ['RRT-Connect', '#737980'],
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
    matrixNote: 'ABCITC* had the shortest median time to a first solution in all 12 conditions among the four planners in the primary comparison.',
    selectCase: 'Show results for',
    scene: 'Environment', dimension: 'Dimension', runs: '100 runs per planner', budget: 'time budget',
    success: 'Planning success', cost: 'Solution cost', successAxis: 'Runs with a solution (%)', costAxis: 'Median solution cost',
    timeAxis: 'Computation time (s, log scale)', all: 'All 8', pair: 'Head to head', compare: 'Shown planners',
    baseline: 'Compare with', first: 'Time to first solution', firstShort: 'First solution',
    firstBody: 'shorter median time to a first solution', none: 'The baseline had no finite median first-solution time at the deadline.',
    original: 'Open paper figure', details: 'All 8 planners', medians: 'Upper medians over 100 runs. Unsolved runs count as infinity.',
    planner: 'Planner', firstTime: 'First time (s)', firstCost: 'First cost', finalCost: 'Final cost',
    sourceNote: 'The paper figure includes uncertainty intervals.', successHint: 'Each step marks another trial finding its first feasible path.',
    costHint: 'Dots mark median first solutions. Cost curves begin when a finite median is available.', rrtNote: 'RRT-Connect is represented by its first-solution dot.',
    inspect: 'Inspect time', at: 'at', lower: 'Lower is better', higher: 'Higher is better', full: 'PDF',
  },
  zh: {
    title: '仿真基准探索', section: '仿真实验',
    intro: '从 4 维到 32 维，8 种规划器在 12 组条件下各运行 100 次，共计 9,600 次仿真试验。',
    matrix: '全部 12 组实验', gainMetric: '相对 FIT* 的首解时间中位数降幅', chooseCell: '选择任一格，同时查看该条件下的成功率与代价。',
    matrixNote: '在主要比较的四种规划器中，ABCITC* 在全部 12 组条件下的首解时间中位数均最短。',
    selectCase: '查看实验结果',
    scene: '实验环境', dimension: '空间维数', runs: '每个规划器 100 次试验', budget: '规划时限',
    success: '规划成功率', cost: '路径代价', successAxis: '获得可行路径的试验比例 (%)', costAxis: '路径代价中位数',
    timeAxis: '计算时间（秒，对数坐标）', all: '全部 8 种', pair: '双算法对照', compare: '显示的规划器',
    baseline: '对比基线', first: '获得首解的时间', firstShort: '首解',
    firstBody: '首解时间中位数降幅', none: '该基线在时限内的首解时间中位数为无穷大。',
    original: '打开论文原图', details: '全部 8 种规划器', medians: '表中为 100 次试验的上中位数。时限内无解的试验记为无穷大。',
    planner: '规划器', firstTime: '首解时间（秒）', firstCost: '首解代价', finalCost: '最终代价',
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

function costAt(series, index, time) {
  // RRT-Connect returns its first solution and has no improvement curve.
  return valueAt(index === rrtConnect && series.first ? [series.first] : series.c, time);
}

function summaryRow(benchmark, index) {
  if (benchmark.rows[index]) return benchmark.rows[index];
  const series = benchmark.series[index];
  const [firstTime, firstCost] = series.first ?? [null, null];
  return [firstTime, firstCost, costAt(series, index, benchmark.deadline)];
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
    const tableOpen = section.querySelector('.bm-table')?.open ?? false;
    const matrixOpen = section.querySelector('.bm-matrix')?.open ?? false;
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
    const matrixRows = ['WG', 'DW', 'RR'].map(code => `<tr><th scope="row"><img alt="" src="${asset(code+'.png')}" width="36" height="36"><span>${sceneNames[lang][code]}</span></th>
      ${[4,8,16,32].map(d => {
        const id = code + d;
        const gain = benchmarks[id].gain;
        const strength = (.055 + gain / 210).toFixed(2);
        return `<td><button type="button" data-bm-action="case" data-bm-value="${id}" aria-pressed="${key()===id}"
          aria-label="${t.selectCase} · ${sceneNames[lang][code]} · ${d}D · ${gain.toFixed(2)}%" style="--bm-strength:${strength}">
          ${gain.toFixed(2)}<small>%</small></button></td>`;
      }).join('')}</tr>`).join('');
    const tableRows = rows.map((row, i) => `<tr><th scope="row"><i style="--planner:${planners[i][1]}"></i>${planners[i][0]}</th>
      <td>${median(row[0], 4)}</td><td>${current.series[i].s.at(-1)?.[1] ?? 0}%</td><td>${median(row[1], 4)}</td><td>${median(row[2], 4)}</td></tr>`).join('');
    resize?.disconnect();
    section.innerHTML = `<div class="wrap bm-wrap">
      <header class="bm-heading section-heading"><div><p class="section-label">${t.section}</p><h2 id="bm-heading">${t.title}</h2></div><p class="section-summary">${t.intro}</p></header>
      <details class="bm-matrix" ${matrixOpen ? 'open' : ''}><summary id="bm-matrix-toggle">${t.matrix}<span>${t.gainMetric}</span></summary>
        <div class="bm-matrix-inner"><table aria-label="${t.gainMetric}"><thead><tr><th scope="col">${t.scene}</th>
          ${[4,8,16,32].map(d=>`<th scope="col">${d}D</th>`).join('')}</tr></thead><tbody>${matrixRows}</tbody></table><p><strong>${t.chooseCell}</strong> ${t.matrixNote}</p></div>
      </details>
      <div class="bm-filters">
        <div class="bm-scenes" role="group" aria-label="${t.scene}">
          ${['WG', 'DW', 'RR'].map(s => button('scene', s, state.scene === s,
            `<img src="${asset(s + '.png')}" width="42" height="42" alt=""><span>${sceneNames[lang][s]}</span>`)).join('')}
        </div>
        <div class="bm-dimensions"><span>${t.dimension}</span><div class="bm-toggle" role="group" aria-label="${t.dimension}">
          ${[4, 8, 16, 32].map(d => button('dim', d, state.dim === d, d + 'D')).join('')}
        </div></div>
      </div>
      <div class="bm-board">
        <div class="bm-board-main">
          <div class="bm-board-head"><div><div class="bm-context">${title} <span>/</span> ${state.dim}D</div>
            <p>${t.runs} <b>·</b> ${shortNumber(current.deadline)} s ${t.budget}</p></div>
            <a class="bm-figure-link" href="${asset(key() + '.pdf')}" target="_blank" rel="noopener">${t.original}<span>PDF</span></a>
          </div>
          <div class="bm-chart-nav">
            <span>${t.compare}</span>
            <div class="bm-toggle bm-scope" role="group" aria-label="${t.compare}">
              ${button('mode', 'all', state.mode === 'all', t.all)}${button('mode', 'pair', state.mode === 'pair', t.pair)}
            </div>
          </div>
          <div class="bm-legend">${activeIndices().map(i => `<span><i style="--planner:${planners[i][1]}"></i>${planners[i][0]}</span>`).join('')}</div>

          <div class="bm-panels">${metrics.map(metric => `<figure class="paired-figure"><h3 id="bm-heading-${metric}">${t[metric]}</h3>
            <div class="bm-plot" tabindex="0" data-metric="${metric}" id="bm-plot-${metric}"></div>
            <figcaption class="bm-chart-note">${metric==='success'?t.successHint:t.costHint+(activeIndices().includes(rrtConnect)?' '+t.rrtNote:'')}</figcaption></figure>`).join('')}</div>
          <p class="bm-chart-note">${t.sourceNote}</p>
        </div>
        <aside class="bm-insight" aria-label="${t.details}">
  <div class="compare-head"><h3>${lang==='zh'?'算法对比':'Planner comparison'}</h3><output id="sample-time"></output></div>
  <p class="guide">${lang==='zh'?'移动指针同步查看两张图上的数值。':'Move across either chart to inspect a time point.'}</p>
  <div class="data-box"><table class="live-data">
    <thead><tr><th>${t.planner}</th><th>${lang==='zh'?'首解 (s)':'First path (s)'}</th><th>${lang==='zh'?'成功率':'Success'}</th><th>${lang==='zh'?'代价':'Cost'}</th></tr></thead>
    <tbody>${rows.map((r,i)=>`<tr class="${i===0?'ours':state.mode==='pair' && state.baseline===i?'chosen':''}"><th scope="row"><button data-compare="${i}" style="--planner:${planners[i][1]}" aria-pressed="${activeIndices().includes(i)}"><i></i>${planners[i][0]}</button></th><td>${median(r[0],4)}</td><td class="live-success"></td><td class="live-cost"></td></tr>`).join('')}</tbody>
  </table></div>
  <div class="gain-box"><div><label for="bm-baseline">${t.baseline}</label><div class="bm-select"><select id="bm-baseline">${options}</select></div></div>
  ${allBaselines?'':`<div class="delta"><b>${gain===null?'∞':gain.toFixed(2)+'%'}</b><span>${gain===null?t.none:t.firstBody}</span></div>`}</div>
  <p class="guide">${lang==='zh'?'首解时间取 100 次试验的上中位数。∞ 表示时限内中位数不为有限值，— 表示当前时刻暂无代价。':'First path shows the upper median of 100 runs. ∞ means no finite median by the deadline. A dash marks unavailable cost at the selected time.'}</p>
</aside>
      </div>
      <details class="bm-table" ${tableOpen ? 'open' : ''}><summary id="bm-table-toggle">${t.details}</summary>
        <div class="bm-table-body"><table><thead><tr><th scope="col">${t.planner}</th><th scope="col">${t.firstTime}</th><th scope="col">${t.success}</th><th scope="col">${t.firstCost}</th><th scope="col">${t.finalCost}</th></tr></thead>
          <tbody>${tableRows}</tbody></table><p>${t.medians}</p></div>
      </details>
    </div>`;
    {
      const el=s=>section.querySelector(s);
      const figures=section.querySelectorAll('.paired-figure');
      const title=el('.bm-board-head');
      title.append(el('.bm-chart-nav'));
      el('.bm-insight').append(el('.bm-figure-link'));

      el('.bm-table').before(el('.bm-matrix'));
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
    const redraw = animate => {
      for (const plot of plots) draw(plot, animate);
      updateCursor();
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
    const height = success ? 168 : 204;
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
    const indices = [...activeIndices()].reverse();
    const paths = indices.map(i => {
      const series = current.series[i];
      const pts = success ? series.s : series.c;
      let d = success ? `M${left} ${f(y(0))}` : '';
      for (const [time, v] of pts) {
        d += d ? `H${f(x(time))}V${f(y(v))}` : `M${f(x(time))} ${f(y(v))}`;
      }
      if (d) d += 'H' + right;
      const marker = !success && series.first ? `<circle cx="${f(x(series.first[0]))}" cy="${f(y(series.first[1]))}" r="${i ? 3.1 : 4}" fill="${planners[i][1]}" stroke="white" stroke-width="1.2"/>` : '';
      return `<g><title>${planners[i][0]}</title><path d="${d}" fill="none" stroke="${planners[i][1]}" stroke-width="${i ? 1.65 : 3.2}" opacity="${i ? .87 : 1}" stroke-linejoin="round"/>${marker}</g>`;
    }).join('');
    const axis = success ? t.successAxis : t.costAxis;
    plot.innerHTML = `<svg width="100%" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${sceneNames[language()][state.scene]} ${state.dim}D — ${axis}">
      <text class="bm-axis-title" x="${left}" y="15">${axis}</text>
      <g class="bm-grid">${xLabels}${yLabels}</g>
      <g class="${animate?'bm-traces':''}">${paths}</g><line class="bm-cursor" y1="${top}" y2="${bottom}"/>
      <text class="bm-axis-title" x="${(left+right)/2}" y="${height-3}" text-anchor="middle">${t.timeAxis}</text></svg>`;
    axes.set(plot.dataset.metric, {low,high,left,right,x,logRange});
  }

  function updateCursor() {
    const g = axes.get('success');
    const time = state.time === 1000 ? g.high : g.low * Math.exp(g.logRange * state.time / 1000);
    const at = shortNumber(time) + ' s';

    const t = copy();
    for (const metric of metrics) {
      const success = metric === 'success';
      const cursor = section.querySelector('#bm-plot-'+metric+' .bm-cursor');
      const x = axes.get(metric).x(time);
      cursor.setAttribute('x1',x);
      cursor.setAttribute('x2',x);
      section.querySelector('#sample-time').textContent='t = '+at;
      section.querySelectorAll('.live-'+metric).forEach((cell,i)=>{
        const p=current.series[i];
        const value=success?valueAt(p.s,time):costAt(p,i,time);
        cell.textContent=success?(value??0)+'%':value==null?'—':value.toFixed(2);
      });
    }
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
