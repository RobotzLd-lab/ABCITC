import data from '../assets/benchmark/series.js?v=abcitc1';

export function initBenchmark(){
  const root=document.getElementById('benchmark');
  let scene='DW',dim=32;
  function render(){
    const t=(en,zh)=>window.siteLang==='zh'?zh:en;
    const names={WG:t('Wall Gap','墙体缺口'),DW:t('Dividing Walls','分隔墙'),RR:t('Random Rectangles','随机矩形')};
    const {deadline,median,success}=data[scene+dim];
    const x=time=>52+540*time/deadline, y=rate=>235-rate*2;
    const draw=success.map(([time,rate])=>'H'+x(time)+'V'+y(rate)).join('')+'H592';
    const btn=(id,name,active)=>`<button data-key="${id}" aria-pressed="${active}">${name}</button>`;
    root.innerHTML=`<div class="wrap trial">
      <div class="section-kicker">ABCITC* / ${t('Simulation','仿真实验')}</div>
      <h2>${t('Time to the first feasible path','找到首条可行路径需要多久？')}</h2>
      <div class="trial-options">${Object.entries(names).map(([k,n])=>btn(k,n,scene===k)).join('')}</div>
      <div class="trial-options">${[4,8,16,32].map(n=>btn(n,n+'D',dim===n)).join('')}</div>
      <div class="trial-stats"><div><b>${median.toFixed(4)} s</b>${t('Median time','首解时间中位数')}</div><div><b>${success.at(-1)[1]}%</b>${t('Success by deadline','时限内成功率')}</div><div><b>${deadline} s</b>${t('Time limit','时限')}</div></div>
      <div class="sim-plot"><img src="./assets/benchmark/${scene}.png" alt="${names[scene]}">
      <div><svg viewBox="0 0 620 272" role="img" aria-label="${t('Cumulative planning success','累计规划成功率')}">
      ${[0,25,50,75,100].map(n=>`<path stroke="#d8dbcd" d="M52 ${y(n)}H592"/><text x="45" y="${y(n)+5}" text-anchor="end">${n}%</text>`).join('')}
      ${[0,.25,.5,.75,1].map(n=>`<text x="${x(deadline*n)}" y="258" text-anchor="middle">${+(deadline*n).toFixed(4)}</text>`).join('')}
      <path d="M52 235${draw}" stroke="#ad5a18" fill="none" stroke-width="3"/>
      <path d="M${x(median)} 35V235" stroke="#264a3a" stroke-dasharray="5 4"/>
      <line id="time-line" x1="592" x2="592" y1="35" y2="235" stroke="#1f4837" stroke-width="2"/></svg>
      <input type="range" min="0" max="1000" value="1000" aria-label="${t('Elapsed time','已用时间')}"><output></output></div></div>
      <p class="trial-note">${t('Drag the slider to see how many of the 100 runs have found a path. The dashed line marks the upper median. The illustration shows a 2D view of the environment.','拖动滑块查看 100 次试验中已找到路径的次数。虚线标记首解时间的上中位数，示意图为环境的二维表示。')}</p></div>`;
    const slider=root.querySelector('input');
    function update(){
      const time=deadline*slider.value/1000;
      const n=success.filter(p=>p[0]<=time).at(-1)?.[1]??0;
      for(const attr of ['x1','x2'])root.querySelector('#time-line').setAttribute(attr,x(time));
      root.querySelector('output').textContent=time.toFixed(4)+' s  ·  '+n+' / 100 '+t('solved','次已找到路径');
    }
    slider.oninput=update;update();
  }
  root.onclick=e=>{
    const k=e.target.dataset.key;
    if(!k)return;
    if(Number(k))dim=Number(k);else scene=k;
    render();root.querySelector('[data-key="'+k+'"]').focus({preventScroll:true});
  };
  window.addEventListener('site:language',render);
  render();
}
