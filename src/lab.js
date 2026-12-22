// Deterministic teaching examples. No recorded measurements are synthesized.
const colors=['#b47310','#287963','#6978a4'];
const regions=[[119,110],[348,80],[258,210]];
const obstacles=[[186,0,35,137],[54,194,101,31],[312,153,43,132],[419,110,61,35]];
const bee=(x,y)=>`<g class="lab-bee" style="transform:translate(${x}px,${y}px)"><g transform="rotate(-25)" stroke="#243931" stroke-width="1.5"><ellipse cx="-4" cy="-8" rx="5" ry="8" fill="white"/><ellipse cx="4" cy="-8" rx="5" ry="8" fill="white"/><ellipse rx="11" ry="7" fill="#ffbf47"/><path d="M-5 -6v12 M1 -7v14" stroke-width="3"/><circle cx="10" r="4" fill="#243931"/></g></g>`;
const dot=(x,y,r,fill,stroke='none')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
function scene(content,id){
  return `<svg viewBox="0 0 480 285" class="lab-scene" aria-hidden="true"><defs><pattern id="${id}" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="1" fill="#ccd0bd"/></pattern></defs>
  <rect width="480" height="285" fill="url(#${id})"/>${obstacles.map(([x,y,w,h])=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#c7cfc3" stroke="#93a496"/>`).join('')}${content}</svg>`;
}
function recruit(quality){
  // Eq. 13–14. 40 slots, 16 base, four matched trial slots in A.
  const w=quality.map(q=>.05+Math.max(0,q)),sum=a=>a.reduce((x,y)=>x+y,0);
  const counts=[4,0,0],draws=[];
  let seed=137;
  for(let n=0;n<20;n++){
    const eligible=w.map((v,i)=>counts[i]<9?v:0);
    if(!sum(eligible))break;
    seed=seed*16807%2147483647;
    let u=seed/2147483647*sum(eligible);
    const i=eligible.findIndex(v=>(u-=v)<0);
    counts[i]++;draws.push(i);
  }
  return {w,p:w.map(v=>v/sum(w)),counts,draws};
}
export function initLab(root){
  const t=(a,b)=>window.siteLang==='zh'?b:a;
  const button=(s,k,v,on)=>`<button data-${k}="${v}" aria-pressed="${on}">${s}</button>`;
  const lab=document.createElement('div');
  lab.className='lab-lessons';root.append(lab);
  const q=s=>lab.querySelector(s);
  let role=1,values=[.72,.8,28],separated=true,settled=true,available=true,index=0,expired=false;
  let sweep=0,loop=0;
  const titles=()=>[t('Employed','雇佣蜂'),t('Onlooker','观察蜂'),t('Scout','侦察蜂')];
  function layout(){
    stop();
    lab.innerHTML=`<section id="sampling" class="lab-unit wrap">
    <header><div><div class="lab-label">ABC Sampling Explorer · 02</div><h2>${t('How do bees guide sampling?','蜂群如何引导采样？')}</h2></div>
    <div class="lab-switch">${titles().map((s,i)=>button(s,'role',i,role===i)).join('')}</div></header>
    <div class="lab-columns"><div><div class="lab-mapview"></div>
    <label class="lab-input"><span></span><output></output><input type="range" min="${role===1?-.2:0}" max="${role===2?32:1}" step="${role===2?1:.01}" value="${values[role]}"></label>
    <div class="lab-actions"><button class="lab-sweep"></button><button class="lab-reset">${t('Reset','重置')}</button></div></div>
    <div class="lab-results"></div></div></section>
    <section id="feedback" class="lab-unit wrap"><header><div><div class="lab-label">Search–Sampling Feedback · 03</div><h2>${t('How search guides the next batch','搜索如何引导下一批采样？')}</h2></div>
    <div class="lab-switch">${[t('Same source','原食源'),t('Replaced source','食源已替换')].map((s,i)=>button(s,'case',i,expired===!!i)).join('')}</div></header>
    <div class="lab-columns"><div><div class="lab-path"></div><div class="lab-timeline"></div>
    <input class="lab-time" aria-label="${t('Teaching step','教学步骤')}" type="range" min="0" max="5" step="1" value="${index}">
    <div class="lab-actions"><button class="lab-play"></button><output></output></div></div>
    <div class="lab-events"><div class="lab-label"></div><h3></h3><p></p><strong></strong><div class="lab-chain"></div><div class="lab-route"></div></div></div></section>`;
    q('.lab-input span').textContent=[t('Candidate mean reward','候选中心平均奖励'),t('Region A quality · Qₐ','区域 A 质量 · Qₐ'),t('Stagnation count · aᵢ','停滞计数 · aᵢ')][role];
    q('.lab-input input').oninput=e=>{stop();delete q('.lab-sweep').dataset.resume;values[role]=+e.target.value;sample()};
    q('.lab-time').oninput=e=>{stop();index=+e.target.value;feedback()};
    sample();feedback();controls();
    observer.disconnect();lab.querySelectorAll('.lab-unit').forEach(el=>observer.observe(el));
  }
  function sample(){
    const v=values[role],out=q('.lab-results');
    q('.lab-input output').textContent=role===2?v+' / 32':v.toFixed(2);
    const {p,w,counts,draws}=recruit([v,.42,.18]);
    const move=role===0?settled&&separated&&v>.48:role===2&&v>=32&&available;
    const target=role===0?[124,49]:[408,222];
    const bars=(labels,fracs,labels2)=>labels.map((s,i)=>`<div class="lab-bar"><b>${s}</b><div><i style="background:${colors[i]};width:${100*fracs[i]}%"></i></div><span>${labels2[i]}</span></div>`).join('');
    const check=(k,val,s)=>`<label><input type="checkbox" data-check="${k}" ${val?'checked':''}> ${s}</label>`;
    if(role===1){
      if(!out.firstChild)out.innerHTML=`<div class="lab-label">${t('Next draw · Eq. 14','下一次招募 · 式 14')}</div><h3>${t('Which region gets the next slot?','下一个名额分给哪个区域？')}</h3><div class="lab-bars"></div><div class="lab-formula"></div><div class="lab-rule"></div><div class="lab-label">${t('One simulated batch · 40 slots','单批模拟 · 40 个名额')}</div><div class="lab-slots"></div><p></p><small></small>`;
      const labels=['A','B','C'].map((s,i)=>s+' · '+w[i].toFixed(2));
      if(!out.querySelector('.lab-bar'))q('.lab-bars').innerHTML=bars(labels,p,p);
      q('.lab-bars').querySelectorAll('.lab-bar').forEach((el,i)=>{
        el.querySelector('b').textContent=labels[i];el.querySelector('i').style.width=p[i]*100+'%';el.querySelector('span').textContent=(p[i]*100).toFixed(1)+'%';
      });
      q('.lab-formula').textContent='wᵢ = 0.05 + max(0, Qᵢ)     ·     pᵢ = wᵢ / ∑ wⱼ';
      q('.lab-slots').innerHTML=[...Array(16).fill(-1),...Array(4).fill(3),...draws].map(i=>`<i style="background:${i===3?'repeating-linear-gradient(45deg,#efbc57 0 3px,#8d5707 3px 5px)':colors[i]||'#cbd0c4'}"></i>`).join('');
      out.querySelector('p').textContent=t('16 base · 4 trials in A · 20 recruitment draws','16 个基础名额 · A 区 4 个试验名额 · 20 次招募')+'  —  '+counts.map((v,i)=>'ABC'[i]+' '+v).join('  /  ');
      out.querySelector('small').textContent=t('Labels show weights. B and C have fixed quality 0.42 and 0.18. Each draw updates eligibility. At 9 slots, including trials, a region drops out. The random seed stays fixed.','左列显示权重。B、C 质量固定为 0.42、0.18。每次抽取后更新概率。含试验在内达到 9 个名额的区域退出招募。模拟采用固定随机种子。');
    }else if(role===0){
      out.innerHTML=`<div class="lab-label">${t('Paired trials · Eq. 12','配对试验 · 式 12')}</div><h3>${!settled?t('Waiting for feedback','等待反馈'):move?t('Move to the candidate','迁移到候选中心'):t('Keep the current center','保留原中心')}</h3>
      ${bars([t('Current','当前'),t('Candidate','候选')],[.48,v],['0.48',v.toFixed(2)])}
      <strong>${v.toFixed(2)} ${v>.48?'>':v===.48?'=':'<'} 0.48</strong>
      <p>${t('Move only when the paired trials have settled, the candidate earns a strictly higher mean reward and separation holds.','两侧等额试验都已结算、候选平均奖励严格更高且满足间距要求，才会迁移中心。')}</p>
      ${check('settled',settled,t('Two accepted and settled samples per side','两侧各有两个已接纳且已结算的样本'))}
      ${check('separation',separated,t('Separation check passed','区域间距检查通过'))}`;
    }else{
      out.innerHTML=`<div class="lab-label">${t('Source lifetime · Algorithm 2','食源生命周期 · 算法 2')}</div><h3>${v<32?t('Monitor the region','监测当前区域'):move?t('Replace the stalled source','替换停滞食源'):t('No eligible seed','没有可用种子')}</h3>
      ${bars([t('Stagnation','停滞计数')],[v/32],[v+'/32'])}
      <strong>${move?'ℓ → ℓ + 1':'aᵢ '+(v<32?'<':'≥')+' 32'}</strong><p>${move?t('The scout selects a separated seed, resets quality and clears the trial. Existing graph vertices stay in place.','侦察蜂选中满足间距的种子，重置质量并清空试验。已有图节点保持原位。'):t('At 32 unsuccessful evaluations or exhausted slots, look for an admissible seed. Pending samples do not count. Without a seed the center stays in place.','停滞计数达到 32 时寻找合格种子。等待反馈的样本不计入停滞。没有合格种子时保留原中心。')}</p>
      ${check('available',available,t('A separated archive seed is available','档案中有满足间距要求的种子'))}`;
    }
    let layers=regions.map(([x,y],i)=>{
      const r=role===1?43:32;
      const pts=Array.from({length:role===1?counts[i]:6},(_,j)=>{
        const d=8+2.9*j,a=j*2.4+i;
        return dot(x+d*Math.cos(a),y+d*Math.sin(a),3.5,colors[i]);
      }).join('');
      return `<circle cx="${x}" cy="${y}" r="${r}" fill="${colors[i]}" fill-opacity="${role===1?.055+.24*p[i]:.11}" stroke="${colors[i]}" stroke-dasharray="${i===0&&move?'5 5':'none'}"/>${pts}<text x="${x-45}" y="${y-32}" fill="${colors[i]}">${'ABC'[i]}</text>`;
    }).join('');
    if(role!==1)layers+=`<path d="M119 110 L${target.join(' ')}" stroke="#936014" stroke-dasharray="4 5"/>${dot(...target,27,move?'#f3d89b':'#fffc','#b47310')}${dot(...target,4,'#b47310')}`;
    const map=q('.lab-mapview');
    if(!map.firstChild)map.innerHTML=scene('<g class="lab-layers"></g>'+[0,1,2].map(()=>bee(119,110)).join(''),'sampleGrid');
    const field=q('.lab-layers');
    if(field.dataset.counts!==counts.join(',')||role!==1){
      field.innerHTML=layers;
      field.dataset.counts=counts.join(',');
    }
    if(role===1)field.querySelectorAll('circle[fill-opacity]').forEach((c,i)=>c.setAttribute('fill-opacity',.055+.24*p[i]));
    map.querySelectorAll('.lab-bee').forEach((el,i)=>{
      const [x,y]=role===1?regions[i]:move?target:regions[0];
      el.style.display=role!==1&&i?'none':'';
      el.style.transform='translate('+(x+(role===1?56-62*p[i]:0))+'px,'+(y-(role===1?22:0))+'px)';
    });
  }
  function feedback(){
    const names=[t('Insert','入图'),t('Wait','等待'),t('Validate','验证'),t('Settle','结算'),t('Recruit','招募'),t('Restart','重启')];
    const titles=[t('Follow one guided sample','追踪一个引导样本'),t('Keep its feedback pending','保留待结算状态'),t('Forward search uses the sample','前向搜索使用该样本'),expired?t('Ignore the old source’s credit','隔离旧食源反馈'):t('Update regional quality','更新区域质量'),t('Recruit for the next batch','为下一批招募'),t('Resume graph search','恢复图搜索')];
    const notes=[t('The gold sample enters the graph with its region ID and source lifetime.','金色样本入图时记录了区域编号和食源生命周期。'),t('The sample has not had a forward-search opportunity. It crosses a batch boundary without increasing stagnation.','样本还没有获得前向搜索机会。跨过批次边界时继续等待，停滞计数保持不变。'),t('A forward edge is checked. The example accumulates 0.60 in reward for one evaluation. Settlement waits for the next boundary.','前向搜索检查连接边。示例中一次评价累计奖励为 0.60，等待下一个批次边界结算。'),expired?t('A scout has replaced this source. Feedback from its previous lifetime cannot update the new center.','侦察蜂已替换该食源。旧生命周期的反馈不能更新新中心。'):t('At the boundary, blend the old quality with the settled reward. The smoothing factor is 0.30.','在批次边界将原质量与本次结算的奖励加权合并，平滑系数为 0.30。'),t('Use the current quality to assign guided slots. The positive floor keeps eligible regions in the draw.','依据当前质量分配引导名额。正权重下限让可用区域都保有被招募的机会。'),t('Only a complete batch enters the graph. The search can now use the new vertices.','整批样本填满后才一起入图，搜索现在可以使用新节点。')];
    const metrics=['x ∈ A  ·  ℓ = 1','Eₐ = 0','ΔRₐ = 0.60',expired?'ℓ = 1 ≠ 2':'0.7 × 0.40 + 0.3 × 0.60 = 0.46',expired?'wₐ = 0.05 + max(0, Qₐ)':'wₐ = 0.05 + 0.46 = 0.51','|B.X| = Nₜ'];
    const path='M32 252 L47 151 L112 130 L167 163 L229 167 L268 84 L350 52 L437 43';
    const pts=[[32,252],[47,151],[112,130],[167,163],[229,167],[268,84],[350,52],[437,43]];
    const trace=q('.lab-trace');
    const start=trace?.getAttribute('stroke-dasharray');
    q('.lab-path').innerHTML=scene(`<path d="M47 151L27 103L66 54L117 72M112 130L131 94L169 103M350 52L389 81L411 50M268 84L242 31" stroke="#96a69b" fill="none" stroke-width="1.8"/>
    <path d="${path}" stroke="#84988a" fill="none" stroke-width="2" stroke-dasharray="4 5"/>
    <path class="lab-trace" d="${path}" pathLength="100" stroke="#23634e" stroke-width="4" fill="none" stroke-dasharray="${[28,28,39,39,39,100][index]} 100"/>
    ${pts.map(([x,y])=>dot(x,y,4,'#fff','#244e40')).join('')}
    ${dot(167,163,19,'#f4bc443b','#d39627')}${dot(167,163,6,'#d79919')}
    <text x="153" y="203">x</text><text x="15" y="276">Start</text><text x="399" y="27">Goal</text>
    ${index>=3&&expired?dot(384,218,25,'#f4bc443b','#d39627'):''}
    ${index>=4?Array.from({length:8},(_,j)=>dot((expired?384:167)+22*Math.cos(j*2.4),(expired?218:163)+14*Math.sin(j*2.4),3,index===4?'#b47310':'#23634e')).join(''):''}`,'feedbackGrid');
    const line=q('.lab-trace'), end=line.getAttribute('stroke-dasharray');
    if(start&&start!==end&&!matchMedia('(prefers-reduced-motion:reduce)').matches)
      line.animate([{strokeDasharray:start},{strokeDasharray:end}],{duration:850,easing:'ease-in-out'});
    const lanes=[t('Search','搜索'),t('Sampling','采样'),t('Feedback','反馈')];
    q('.lab-timeline').innerHTML=lanes.map((name,k)=>'<div><span>'+name+'</span>'+names.map((n,i)=>`<button aria-label="${n}" data-event="${i}" class="${[1,2,0,2,1,0][i]===k?'mark':''}" aria-pressed="${i===index}">${[1,2,0,2,1,0][i]===k?n:''}</button>`).join('')+'</div>').join('');
    q('.lab-time').value=index;
    q('#feedback output').textContent=t('Batch ','批次 ')+[1,2,3,4,4,4][index]+'  ·  '+(index+1)+' / 6';
    q('.lab-events .lab-label').textContent=t('Illustrated trace · Eq. 10','教学示例 · 式 10');
    q('.lab-events h3').textContent=titles[index];q('.lab-events p').textContent=notes[index];q('.lab-events strong').textContent=metrics[index];
    q('.lab-route').innerHTML=['G','x','e','Qᵢ','pᵢ','G′'].map((v,i)=>`<span class="${i===index?'active':''}">${v}</span>`).join('');
    q('.lab-chain').innerHTML=names.map((s,i)=>button('<small>0'+(i+1)+'</small>'+s,'event',i,i===index)).join('');
  }
  function controls(){
    q('.lab-sweep').textContent=sweep?t('Ⅱ Pause','Ⅱ 暂停'):t('▶ Play sweep','▶ 扫描参数');
    q('.lab-play').textContent=loop?t('Ⅱ Pause','Ⅱ 暂停'):index===5?t('↻ Replay','↻ 重播'):t('▶ Play trace','▶ 播放过程');
  }
  function stop(){clearInterval(loop);clearInterval(sweep);loop=sweep=0;if(q('.lab-play'))controls()}
  const observer=new IntersectionObserver(entries=>entries.forEach(e=>{
    if(!e.isIntersecting&&((e.target.id==='sampling'&&sweep)||(e.target.id==='feedback'&&loop)))stop();
  }));
  window.addEventListener('bee:play-film',e=>{if(e.detail!==lab)stop()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  lab.onchange=e=>{
    const k=e.target.dataset.check;
    if(!k)return;
    stop();
    if(k==='settled')settled=e.target.checked;
    if(k==='separation')separated=e.target.checked;
    if(k==='available')available=e.target.checked;
    sample();q('[data-check="'+k+'"]').focus({preventScroll:true});
  };
  lab.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    const d=b.dataset,wasLoop=loop,wasSweep=sweep;stop();
    if('role'in d){role=+d.role;layout();q('[data-role="'+role+'"]').focus({preventScroll:true})}
    if('case'in d){expired=!!+d.case;index=3;layout();q('[data-case="'+d.case+'"]').focus({preventScroll:true})}
    if('event'in d){
      const selector=b.closest('.lab-chain')?'.lab-chain button':'.lab-timeline .mark';
      index=+d.event;feedback();
      q(selector+'[data-event="'+index+'"]')?.focus({preventScroll:true});
    }
    if(b.matches('.lab-reset')){values=[.72,.8,28];available=separated=settled=true;layout()}
    if(b.matches('.lab-play')&&!wasLoop){
      window.dispatchEvent(new CustomEvent('bee:play-film',{detail:lab}));
      if(index===5){index=0;feedback()}
      loop=setInterval(()=>{index++;feedback();if(index===5)stop()},2300);
    }
    if(b.matches('.lab-sweep')&&!wasSweep){
      window.dispatchEvent(new CustomEvent('bee:play-film',{detail:lab}));
      const input=q('.lab-input input');
      let n=+b.dataset.resume||0;
      const step=()=>{input.value=+input.min+(input.max-input.min)*n/64;values[role]=+input.value;sample();b.dataset.resume=String((n+1)%65);if(n++>=64)stop()};
      step();sweep=setInterval(step,100);
    }
    controls();
  };
  window.addEventListener('site:language',layout);layout();
}
