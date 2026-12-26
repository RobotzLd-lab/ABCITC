// Fig. 1 artwork, Fig. 2C–D sequence. All motion uses the same clock.
const root=document.querySelector('#inspiration');
const get=s=>root.querySelector(s);
const canvas=get('canvas'), ctx=canvas.getContext('2d');
const sheet=new Image();
sheet.src=new URL('../assets/foraging/foraging-purple.png',import.meta.url);
const video=get('video'), toggle=get('.bio-toggle'), tooltip=get('.bio-tip');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const mobile=matchMedia('(max-width:760px)');
const en=[
  ['Food sources','Foragers visit different flower patches. A patch may stay profitable across many visits.','Each patch represents a region of robot configurations. HBT* can sample that region again in later batches.'],
  ['Employed bee','A forager explores nearby flowers. Could a short move from A to A′ yield more nectar?','HBT* gives both centers equal trial quotas. It waits for search feedback before comparing their mean rewards.'],
  ['Delayed credit','A bee visits a patch before returning to the hive. Nestmates learn about the patch only after that visit.','Sample x comes from A′ in batch b. In batch k, forward search verifies a path from S to x. At the start of k + 1, its original region receives credit.'],
  ['Onlooker bee','A returning forager dances to recruit nestmates. More bees tend to visit richer patches.','The better center A′ passes the separation check. Higher quality gives it a greater chance of receiving each available guided sample.'],
  ['Scout bee','When a patch stops yielding nectar, a scout searches elsewhere. A new source can replace the depleted one.','If B stagnates, a valid, well-separated seed can replace it with C. The planner retains existing graph states and continues the search.']
];
const zh=[
  ['食源','采集蜂往返于不同花丛。只要花蜜依然充足，一片花丛就值得多次探访。','花丛对应机器人构型空间中的采样区域。规划器会保留有潜力的区域，供后续批次继续采样。'],
  ['雇佣蜂','采集蜂在花丛附近试探。从 A 移到邻近的 A′，能否采到更多花蜜？','雇佣蜂为当前中心 A 和候选中心 A′ 安排等额试验，等两边的搜索反馈都结算后，再比较平均奖励。'],
  ['延迟评价','采集蜂先访问花丛，回巢后才能向同伴传递食源信息。','样本 x 在第 b 批产生于 A′，第 k 批前向搜索才验证了从 S 到 x 的路径。第 k + 1 批开始时，贡献才记回原区域。'],
  ['观察蜂','采集蜂回巢后通过摇摆舞招募同伴。花蜜越丰富的花丛，通常能吸引越多蜜蜂。','A′ 的平均奖励更高且满足间距要求，中心迁至 A′。观察蜂逐个分配剩余引导名额，质量高的区域更容易被选中。'],
  ['侦察蜂','原花丛的花蜜逐渐耗尽，侦察蜂转向其他位置，寻找新食源。','当区域 B 停滞时，侦察蜂可用满足间距要求的有效档案种子建立区域 C。已有图节点保留，搜索继续。']
];
const ink='#26392f',gold='#a46912',purple='#8052a0',green='#197966',orange='#c47710';
const colors=[gold,purple,'#486d83',orange,green],cuts=[0,5,11,17,23];
const beeIcon='<path stroke="none" d="M10 8Q0 0 2 10Q3 14 10 12Q0 19 5 20L10 16Q12 26 14 16L20 20Q24 18 14 12Q22 14 22 9Q23 1 14 8Q14 3 12 3Q10 3 10 8"/><path d="M10 6L8 1M14 6L16 1" fill="none"/>';
const icons=['<g stroke="none">'+[0,60,120,180,240,300].map(a=>'<circle cx="12" cy="5" r="4" transform="rotate('+a+' 12 12)"/>').join('')+'</g>',beeIcon,'<g stroke-width="2" fill="none"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l5 3"/></g>',beeIcon,beeIcon];
const choices=colors.map((color,i)=>{
  const b=document.createElement('button');
  b.type='button'; b.style.setProperty('--tone',color);
  b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[i]+'</svg><span></span>';
  b.onclick=()=>{time=cuts[i]+(reduced.matches?[3,4,4,4,4][i]:0);run(!reduced.matches);draw()};
  get('.bio-choices').append(b);return b;
});
let lang=window.siteLang==='zh',time=reduced.matches?3:0,frame=0,last=0,visible=false,paused=reduced.matches;
let W,H,r,stage=-1,hover='',ready=false;
const tr=(a,b)=>lang?b:a;
const spots=['A','A′','B','C'];
const targets=spots.map(name=>{
  const b=document.createElement('button');b.type='button';
  b.onpointerenter=b.onfocus=b.onclick=()=>{hover=name;draw()};
  b.onpointerleave=b.onblur=()=>{hover='';tooltip.hidden=true};
  get('.bio-targets').append(b);return b;
});
function copy(i){
  const lines=lang?zh:en;
  get('.bio-choices').setAttribute('aria-label',tr('Explore the five stages','选择仿生阶段'));
  choices.forEach((b,j)=>{b.lastChild.textContent=lines[j][0];b.setAttribute('aria-pressed',i===j)});
  const p=root.querySelectorAll('#bio-explain p');
  p[0].textContent=lines[i][1];p[1].textContent=lines[i][2];
  canvas.setAttribute('aria-label',lines[i][0]);
  stage=i;
}
function resize(){
  [W,H,r]=mobile.matches?[760,520,76]:[1200,420,85];
  canvas.width=2*W;canvas.height=2*H;
  ctx.setTransform(2,0,0,2,0,0);
  ctx.lineCap=ctx.lineJoin='round';draw();
}
const mix=(a,b,t)=>a+(b-a)*t;
const ramp=(a,b)=>Math.max(0,Math.min(1,(time-a)/(b-a)));
const smooth=t=>t*t*(3-2*t);
const arc=(a,b,t,h)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)-h*Math.sin(t*Math.PI)];
function layer(alpha,paint){
  if(alpha<=0)return;
  ctx.save();ctx.globalAlpha*=alpha;paint();ctx.restore();
}
function line(points,color,width=2,dashed=false){
  ctx.beginPath();for(const [x,y] of points)ctx.lineTo(x,y);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dashed?[4,8]:[]);ctx.stroke();ctx.setLineDash([]);
}
function circle([x,y],radius,color,width=0){
  ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);
  if(width){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}
  else{ctx.fillStyle=color;ctx.fill()}
}
function tag(text,[x,y],color=ink,solid=false){
  const size=mobile.matches?25:18;
  ctx.font='600 '+size+'px Inter,"Microsoft YaHei",sans-serif';
  const w=ctx.measureText(text).width+24,h=size+14;
  x=Math.max(w/2+5,Math.min(W-w/2-5,x));
  ctx.fillStyle=solid?color:'#fffdf5';ctx.beginPath();ctx.roundRect(x-w/2,y-h/2,w,h,9);ctx.fill();
  ctx.fillStyle=solid?'#fff':color;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,x,y+1);
}
// Select individual illustrations from the original watercolor sheet.
const masks={
  10:'M10 166H255L276 260L310 290L347 314V478H10Z',
  444:'M444 267L532 267L547 196H759V474H444Z',
  1190:'M1190 763H1290V616H1535V997H1190Z',
  1150:'M1150 453L1195 426L1210 370L1255 357L1258 305L1266 145L1400 64H1530V478H1150Z',
  262:'M262 58H542V249H442L415 300H314L273 248L262 225Z',
  772:'M772 685H970L1033 804V997H772Z',
  777:'M777 176H960L1010 247L1056 320V477H777Z'
};
function sprite(box,[x,y],width){
  const [sx,sy,sw,sh]=box,h=width*sh/sw;
  ctx.save();ctx.globalCompositeOperation='multiply';
  ctx.translate(x-width/2,y-h/2);ctx.scale(width/sw,width/sw);ctx.translate(-sx,-sy);
  ctx.clip(new Path2D(masks[sx]));
  ctx.drawImage(sheet,sx,sy,sw,sh,sx,sy,sw,sh);ctx.restore();
}
function bee([x,y],size,dir=1,phase=0,landed=false){
  ctx.save();ctx.translate(x,y+(landed?0:4*Math.sin(time*4+phase)));ctx.scale(dir*size/280,size/280);
  ctx.rotate(landed?.25:.06*Math.sin(time*6+phase));
  // Separate the wing at its thorax joint so the head and legs stay steady.
  const boundary=new Path2D('M-144 -132H8L27 -44L-28 -18L-144 1Z');
  ctx.save();const body=new Path2D();body.rect(-145,-135,290,260);body.addPath(boundary);ctx.clip(body,'evenodd');
  sprite([262,58,280,242],[0,0],280);ctx.restore();
  ctx.translate(12,-29);ctx.rotate(landed?-.28:.22*Math.sin(time*40+phase));ctx.translate(-12,29);
  ctx.clip(boundary);sprite([262,58,280,242],[0,0],280);ctx.restore();ctx.restore();
}
function flight(a,b,f,lift,color,size=64,phase=0){
  const curve=t=>arc(a,b,t,lift);
  const pts=Array.from({length:45},(_,j)=>curve(j/44*f));
  line(pts,color,2,true);bee(curve(f),size,b[0]<a[0]?-1:1,phase,f===1);
}
function diamond([x,y],color){
  ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.fillStyle=color;ctx.fillRect(-7,-7,14,14);ctx.restore();
}

function draw(){
  if(!ready)return;
  const i=cuts.findLastIndex(c=>time>=c);
  if(i!==stage)copy(i);
  const hive=[W*.11,H*.53], A=[W*.335,H*.575],N=[W*.50,H*.29],B=[W*.83,H*.57],C=[W*.68,H*(mobile.matches?.39:.32)];
  const S=[W*.07,H*.7],G=[W*.758,H*.53],sample=[N[0]-23,N[1]+6];
  // The credit example and the final path share the same start-rooted branch.
  const trunk=[S,[W*.16,H*.54],[W*.27,H*.42],[W*.363,H*.265]];
  const branches=[
    [trunk[1],[W*.115,H*.33],13,13.32],
    [trunk[1],[W*.215,H*.71],13,13.45],
    [trunk[2],[W*.278,H*.21],13.36,13.75]
  ];
  const tree=ramp(12.35,12.75)*(1-ramp(16.1,16.55));
  const plan=ramp(25.7,27.6), bloom=ramp(4.2,5.7), faded=ramp(23,24.6), found=ramp(24.6,25.9);
  const settle=ramp(15.5,16.2), checked=ramp(13.85,14.9);
  const regions=[A,N,B,C],alpha=[1,bloom,1-plan,found],tones=[green,purple,orange,green];
  const quality=[time>=17?tr('Previous center','原中心'):tr('Current center','当前中心'),settle?tr('Higher mean reward','平均奖励更高'):tr('Candidate center','候选中心'),
    time>23?tr('Stagnant','已停滞'):tr('Lower quality','质量较低'),tr('New center','新中心')];
  ctx.clearRect(0,0,W,H);
  layer(.13+.26*plan,()=>{
    for(let x=16;x<W;x+=32)for(let y=16;y<H;y+=32)circle([x,y],1.35,'#94a28b');
  });
  layer((1-plan)*(1-tree),()=>{
    ctx.save();ctx.translate(0,H);ctx.scale(-1,1);
    sprite([1150,64,380,414],[-W*.104,-W*.113],W*.208);ctx.restore();
    tag(tr('Hive','蜂巢'),[hive[0]-.037*W,H-33],gold,true);
  });
  const obstacles=[[.18,0,.067,.4],[.413,.66,.095,.34],[.57,.55,.052,.45],[.71,0,.05,.10]];
  layer(plan,()=>{
    ctx.fillStyle='#343d36';
    for(const [x,y,w,h] of obstacles)ctx.fillRect(W*x,H*y,W*w,H*h);
    const path=[...trunk,sample,[.59*W,.37*H],C,G];
    for(const [start,end] of branches){
      line([start,end],'#92ab9b');circle(end,4,'#7e9b89');
    }
    path.forEach(([x,y],j)=>{
      if(j<trunk.length)return;
      const end=[x+34*Math.cos(j*2),y+43*Math.sin(j*2)];
      line([[x,y],end],'#92ab9b');circle(end,4,'#7e9b89');
    });
    line(path,'#829a88',2);
    for(const p of path)circle(p,5,green);
    const n=ramp(27.3,29.5)*(path.length-1);
    for(let j=0;j<n;j++)line([path[j],arc(path[j],path[j+1],Math.min(n-j,1),0)],green,5);
    tag('S',S,green,true);tag('G',G,orange,true);
  });
  tooltip.hidden=true;
  regions.forEach((p,j)=>{
    const [x,y]=p,name=spots[j],button=targets[j],color=tones[j];
    const show=alpha[j]>.4;
    if(!show&&hover===name)hover='';
    if(button.hidden===show)button.hidden=!show;
    if(show){
      const left=100*x/W+'%',top=100*y/H+'%';
      if(button.dataset.width!==String(W)){
        button.dataset.width=String(W);button.style.left=left;button.style.top=top;button.style.width=2*r/W*100+'%';
      }
      const hint=name+' · '+quality[j];
      if(button.getAttribute('aria-label')!==hint)button.setAttribute('aria-label',hint);
      if(hover===name){
        tooltip.hidden=false;tooltip.textContent=hint;tooltip.style.left=Math.max(24,Math.min(76,x/W*100))+'%';
        tooltip.style.top=100*(y-r-35)/H+'%';
      }
    }
    layer(alpha[j],()=>{
      const focus=(j===1?settle:j===3?found:0);
      circle(p,r,color+'10');circle(p,r,color,hover===name?4:2);
      if(focus)layer(focus,()=>circle(p,r+6,color,1.5));
      const flower=[[10,166,337,312],[444,196,315,278],[1190,616,345,381],[777,176,279,301]][j];
      const field=j<2?1-.84*ramp(6.1,8):1-.7*plan;
      layer(field*(j===2?1-faded:1)*(1-plan),()=>sprite(flower,p,1.46*r));
      if(j===2)layer(faded*(1-plan),()=>sprite([772,685,261,312],p,1.28*r));
      const high=j===1&&time>=16.3&&time<23;
      const text=high?tr('A′ · Higher reward','A′ · 更高奖励'):j===2&&time>=23?tr('B · Stalled','B · 停滞'):name;
      tag(text,[x+(high?W*.046:0),y+r+19],color,true);
    });
  });
  if(time<5){
    flight([hive[0]+16,hive[1]-25],[A[0]-16,A[1]-49],smooth(ramp(-.8,3.6)),H*.32,gold,77);
    flight([W*.51,H*.18],[B[0]-20,B[1]-42],smooth(ramp(.3,4.2)),H*.13,gold,62,1);
    layer(1-bloom,()=>tag(tr('Flower patch  →  Sampling region','花丛  →  采样区域'),[.55*W,H-40],green));
  }
  if(time>=5&&time<11){
    const f=smooth(ramp(5,7.8));
    flight([A[0]-16,A[1]-49],[N[0]+11,N[1]-42],f,H*.19,purple,66);
  }
  if(time>=7.5){
    for(const region of [A,N]){
      for(const [dx,dy] of [[-23,6],[15,-15],[19,24]]){
        const point=[region[0]+dx,region[1]+dy];
        layer(ramp(7.5,8.2)*(1-.65*plan),()=>diamond(point,purple));
      }
    }
    if(time<11)tag(tr('3 trials at each center','两个中心各试探 3 次'),[W*.55,H-38],purple);
  }
  if(time>=11&&time<17){
    layer(1-tree,()=>flight([N[0]+11,N[1]-42],hive,smooth(ramp(11,12.35)),H*.16,gold,64));
    layer(tree,()=>{
      const edge=(a,b,f,main=false)=>{
        if(!f)return;
        const end=arc(a,b,f,0);
        line([a,end],main?green:'#729c86',main?4:2.5);
        if(f===1)circle(b,main?6:4,main?green:'#729c86');
      };
      const [,first,second,parent]=trunk;
      edge(S,first,ramp(12.65,13),true);
      for(const [a,b,start,end] of branches)edge(a,b,ramp(start,end));
      edge(first,second,ramp(13,13.36),true);
      edge(second,parent,ramp(13.36,13.76),true);
      tag('S',S,green,true);
      if(time>=13.76){
        const valid=checked===1;
        line([parent,sample],valid?green:gold,valid?4:3,!valid);
        if(!valid)circle(arc(parent,sample,checked,0),5,gold);
        circle(parent,7,green);circle(parent,3,'#fffdf5');
      }
    });
    circle(sample,14,checked===1?green:gold,3);
    tag('x',[sample[0]-12,sample[1]-37],ink);
    const marks=[tr('b   Pending','b   待评价'),checked===1?tr('k   Verified','k   已验证'):tr('k   Check','k   验证'),tr('k + 1   Credit A′','k + 1   记回 A′')];
    const active=settle>0?2:time>=13.76?1:0;
    line([[W*.28,H-34],[W*.86,H-34]],'#b6bba8');
    marks.forEach((text,j)=>tag(text,[W*(.30+.261*j),H-34],active===j?green:'#65705f',active===j));
  }
  if(time>=16.25&&time<23){
    const pick=smooth(ramp(16.25,17.3));
    const from=arc(A,N,.22,0),to=arc(A,N,mix(.22,.8,pick),0);
    line([from,to],purple,3);
    if(pick>.2){
      ctx.save();ctx.translate(...to);ctx.rotate(Math.atan2(N[1]-A[1],N[0]-A[0]));
      line([[-12,-7],[0,0],[-12,7]],purple,3);ctx.restore();
    }
  }
  if(time>=17&&time<23){
    const angle=ramp(17,19.65)*Math.PI*4,loop=a=>[hive[0]+Math.sin(a)*46,hive[1]+Math.sin(2*a)*28];
    line(Array.from({length:90},(_,j)=>loop(j*Math.PI/44.5)),gold,2.7,true);
    bee(loop(angle),54,Math.cos(angle)<0?-1:1);
    const recruits=[[-44,-24],[38,-43],[47,9],[-34,42],[7,54],[-32,-16],[29,13]];
    recruits.forEach(([dx,dy],j)=>{
      const end=j<5?N:B, f=smooth(ramp(19.45+j*.09,22.1+j*.09));
      const start=[hive[0]+74*Math.cos(j*2*Math.PI/7),hive[1]-101+49*Math.sin(j*2*Math.PI/7)];
      if(f<1)flight(start,[end[0]+dx,end[1]+dy],f,H*(.09+.017*j),orange,35,j);
      else circle([end[0]+dx,end[1]+dy],8,orange);
    });
    tag(time<19.6?tr('Waggle dance','摇摆舞招募'):tr('More samples near A′','更多样本分给 A′'),[W*.56,H-37],orange);
  }
  if(time>=23){
    for(const [dx,dy] of [[-44,-24],[38,-43],[47,9],[-34,42],[7,54]])circle([N[0]+dx,N[1]+dy],7,orange);
    layer(1-plan,()=>{
      flight([B[0]+26,B[1]-15],C,smooth(ramp(23.55,25.65)),H*.26,green,57);
      tag(tr('A new seed for B','为 B 寻找新种子'),[W*.58,H-36],green);
    });
    layer(plan,()=>diamond(C,green));
    if(time>=29.5)tag(tr('Verified path','已验证路径'),[.21*W,H-37],green,true);
  }
  const robot=get('.bio-robot');
  robot.style.opacity=plan;
  if(plan>0&&time<30&&!paused&&visible&&!document.hidden){
    if(video.paused&&!video.error)video.play().catch(()=>{});
  }else if(!video.paused) video.pause();
}

function tick(now){
  frame=0;
  if(!visible||paused||document.hidden)return;
  if(!last||now-last>=1000/40){
    if(last)time=(time+Math.min(100,now-last)/1000)%32;
    last=now;draw();
  }
  frame=requestAnimationFrame(tick);
}
function sync(){
  cancelAnimationFrame(frame);frame=0;last=0;
  if(visible&&!paused&&!document.hidden)frame=requestAnimationFrame(tick);
  else video.pause();
  toggle.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="'+(paused?'M5 2L18 10L5 18Z':'M5 3H8V17H5ZM12 3H15V17H12Z')+'"/></svg>';
  toggle.title=paused?tr('Play','播放'):tr('Pause','暂停');
  toggle.setAttribute('aria-label',toggle.title);
}
function run(play){paused=!play;sync()}
toggle.onclick=()=>run(paused);
window.addEventListener('site:language',()=>{lang=window.siteLang==='zh';copy(stage<0?0:stage);sync();draw()});
document.addEventListener('visibilitychange',sync);
mobile.addEventListener('change',resize);
reduced.addEventListener('change',()=>run(!reduced.matches));
copy(0);resize();sync();
sheet.decode().then(()=>{
  ready=true;draw();document.fonts.ready.then(draw);
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting&&entry.intersectionRatio>=.32;sync();
  },{threshold:[0,.32]}).observe(canvas);
}).catch(()=>{
  get('.bio-stage').hidden=true;
  toggle.hidden=true;
  choices.forEach((b,i)=>b.onclick=()=>copy(i));
});
