const robots = {
  r1pro: ['Galaxea R1 Pro',18,3,46,'Cabinet transfer','柜格取放','Both arms withdraw objects at different heights and lift them past the shelf partitions.','双臂从不同高度的柜格中取出物品，避开隔板放到顶层。'],
  g1: ['Unitree G1',14,2,50,'Display gap','屏间取物','The grippers pass between two displays, then bring both objects back through the gap.','夹爪从两块显示屏之间伸入，再带着物体经同一缝隙撤出。'],
  agilex_dual_arm: ['AgileX Dual-Arm',12,2,45,'Loading box','半开箱装载','The grippers and their payloads must clear the rim and a lid held open at 40°.','夹爪与物体都要避开箱沿和开启 40° 的箱盖。']
};
export function initHardware(){
  const root=document.getElementById('hardware');
  let key='r1pro';
  function render(){
    const zh=window.siteLang==='zh', t=(en,cn)=>zh?cn:en;
    const [name,d,budget,wins,en,cn,detail,description]=robots[key];
    const src='./assets/hardware/'+key;
    root.innerHTML=`<div class="wrap trial">
      <div class="section-kicker">ABCITC* / ${t('Physical robots','实机实验')}</div>
      <h2>${t('Planning in confined spaces','受限空间中的运动规划')}</h2>
      <div class="trial-options">${Object.entries(robots).map(([id,r])=>`<button class="hw-robot-card" data-platform="${id}" aria-pressed="${key===id}">${r[0]}</button>`).join('')}</div>
      <div class="trial-layout">
        <video controls muted playsinline loop preload="metadata" poster="${src}-hero.webp" src="${src}-single.mp4" aria-label="${name}"></video>
        <div><p class="hw-platform-name">${name} · ${d}D</p><h3>${t(en,cn)}</h3><p>${t(detail,description)}</p>
        <div class="trial-stats"><div><b>${wins*2}%</b>${t('Planning success','规划成功率')}</div><div><b>${wins}/50</b>${t('Paths found','找到路径的次数')}</div><div><b>${budget} s</b>${t('Time per trial','单次时限')}</div></div>
        <p class="trial-note">${t('Each trial counts as successful if ABCITC* finds a feasible path within the time limit. The video shows one execution.','每轮在时限内找到可行路径即记为规划成功。视频展示一次执行过程。')}</p></div>
      </div></div>`;
  }
  root.addEventListener('click',e=>{
    const b=e.target.closest('[data-platform]');
    if(b){key=b.dataset.platform;render();root.querySelector('[aria-pressed=true]').focus({preventScroll:true});}
  });
  window.addEventListener('site:platform',e=>{if(robots[e.detail]){key=e.detail;render();}});
  window.addEventListener('site:language',render);
  render();
}
