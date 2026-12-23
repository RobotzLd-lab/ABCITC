// Original vector illustration. Rectangle positions follow the two-dimensional
// view in the Random Rectangles recording. The tree, batches and credits are
// constructed for this explanation and do not replay measured planner events.
const cuts = [0, 16, 33, 40, 48, 56, 64, 76];
const connectionExtra = cuts[1]-7;
const totalExtra = cuts[2]-15;
export const connectionOutcomes = {success: 6.35, timeout: 11};
const {success: connectionSuccessAt, timeout: timeoutExampleAt} = connectionOutcomes;
export const FILM_STAGES = cuts.slice(0, -1).map((start, id) => ({id, start, end: cuts[id + 1]}));
export function filmPhase(stage,time){
  const {start,end}=FILM_STAGES[stage];
  const [second,third]=stage===0?[connectionSuccessAt,timeoutExampleAt]:
    stage===1?[11+connectionExtra,16+connectionExtra]:[start+(end-start)/3,start+2*(end-start)/3];
  return time<second?0:time<third?1:2;
}

const ZH = {
  header: '蜂群如何分配下一批样本', mark: '二维机制示意', map: '随机矩形场景', legend: ['基础样本','雇佣蜂试验','观察蜂招募'],
  steps: ['限时双向连接','建立采样区域 A、B','结算成熟反馈','比较两个中心','替换停滞区域','分配下一批槽位','按槽填批并入图'],
  roles: ['双向连接','选择区域中心','批次边界','雇佣蜂','侦察蜂','观察蜂','区域采样器'],
  small: ['成功或未连通后的处理','从首批样本到第二批中心','按生命周期记账','等额试探','停滞替换','按质量招募','批量接纳'],
  body: [
    ['在预算内，从起点和目标各扩展一棵树，尝试连通两端。','连接成功时，将已验证路径作为当前解交给图搜索。后续继续寻找代价更低的路径。','超时未连通时，从两棵树复用空间上有间隔的分支。每个保留节点的祖先链完整，供后续搜索使用。'],
    ['第一批全部用于基础采样。方点是接纳的样本，此时还没有局部采样圈。','前向搜索验证从起点到样本的连接。一条边受阻后，将它已验证可达的源点存入种子档案。','进入第二批。可达候选先按来源批次由新到旧，再按反向估计排序。示例选中 A，并从种子档案选出 B。'],
    ['区域开始采样后，图搜索为这些样本记录反馈。后续批次边界结算已获前向机会的样本。','累计成熟反馈，更新区域质量。','尚未获前向机会的样本继续等待。'],
    ['回看已接纳的试探点，旧中心和候选中心各两个。','两侧均已结算，可以比较平均收益。','候选收益更高，分离检查通过后迁移中心。'],
    ['区域 B 的停滞计数达到阈值。','从档案中选取有效且充分分离的种子。','在新位置启用区域 B；旧图节点仍留在原处。'],
    ['为基础覆盖保留预算，再安排等额试探槽。','按质量和剩余容量将槽位分给区域。','计划已确定，空间中的新样本尚未生成。'],
    ['依照槽位来源逐颗生成并接纳有效样本。','颜色记录实际来源，未满的批次暂不入图。','整批接纳后入图，继续验证新连接。']
  ],
  firstBatch:'第 1 批', secondBatch:'第 2 批', reachablePoint:'已验证可达', savedSeed:'源点入档',
  successExample:'连接成功', timeoutExample:'另一种结果 · 超时未连通', incumbent:'当前解',
  usePath:'交给图搜索优化', useHints:'复用两棵树的连续分支', reuseLimit:'默认每棵树至多 64 个非根状态', continueExample:'下阶段沿成功分支演示',
  reachableCenter:'可达点建区', archiveCenter:'档案种子建区', centers:'区域中心',
  candidateLabel:'候选中心', adopted:'采纳候选，中心迁移',
  source: '起点',goal:'目标', blocked:'受阻', joined:'连通',existing:'已有图点', reached:'已获机会', waiting:'待反馈',
  credit:'归因',quality:'区域质量', settled:'已结算',stay:'保持待定', old:'当前中心',candidate:'候选中心',mean:'平均收益', higher:'较高', lower:'较低',
  stalled:'已停滞',seed:'档案种子',renewed:'新生命周期',slots:'槽位',accepted:'已接纳',ready:'整批入图',origin:'实际来源',example:'示例批次', batch:'采样批次',
};
const EN = {
  header:'How the colony allocates a batch',mark:'2D mechanism illustration',map:'Random Rectangles',legend:['Base sample','Employed-bee trial','Onlooker recruitment'],
  steps:['Connect the endpoints','Establish regions A and B','Settle mature evidence','Compare two centers','Replace a stalled region','Allocate the next slots','Fill and insert the batch'],
  roles:['Bidirectional link','Select centers','Batch boundary','Employed bee','Scout bee','Onlooker bee','Regional sampler'],
  small:['Two connection outcomes','From samples to region centers','Lifetime-specific credit','Matched trials','Source replacement','Quality-based recruitment','Batch admission'],
  body:[
    ['Within the time budget, grow a tree from each endpoint and try to connect them.','On success, pass the verified path to graph search as the incumbent. Search continues for a lower-cost path.','On timeout, reuse spatially separated branches of both trees. Each retained node keeps its full chain of ancestors for later search.'],
    ['The first batch uses base sampling throughout. Squares show accepted samples. Local regions have yet to form.','Forward search verifies connections from the start. When an edge is blocked, its verified source is saved as a seed.','In batch 2, rank reachable candidates by newest batch first, then by reverse estimate. The example picks A and takes B from the seed archive.'],
    ['Once the regions produce samples, search records feedback. At a later batch boundary, settle samples used by forward search.','Mature feedback updates regional quality.','A sample without a forward opportunity remains pending.'],
    ['Review two accepted trials for each center.','Both sides have settled. Compare their mean rewards.','The candidate earns a higher mean reward and passes the separation check. Move the center to the candidate.'],
    ['Region B reaches its stagnation limit.','Select a valid, separated seed from the archive.','Restart B at the new seed. Existing graph states remain in place.'],
    ['Reserve base coverage, then schedule matched trials.','Recruit regions by quality and remaining capacity.','The slots are assigned. New spatial samples have yet to be drawn.'],
    ['Draw valid, distinct states one slot at a time.','Record each actual origin. Keep a partial batch pending.','Insert the full batch and resume forward validation.']
  ],
  firstBatch:'Batch 1', secondBatch:'Batch 2', reachablePoint:'Verified reachable', savedSeed:'Source saved as seed',
  successExample:'Connection succeeds', timeoutExample:'Alternate outcome · timeout', incumbent:'Incumbent',
  usePath:'Improve in graph search', useHints:'Reuse branches of both trees', reuseLimit:'Default: 64 non-root states per tree', continueExample:'Next: the successful branch',
  reachableCenter:'From a reachable state', archiveCenter:'From the seed archive', centers:'Region centers',
  candidateLabel:'Candidate center', adopted:'Candidate accepted · center shifts',
  source:'Start',goal:'Goal',blocked:'Blocked',joined:'Connected',existing:'Graph state',reached:'Used',waiting:'Pending',
  credit:'Origin',quality:'Region quality',settled:'Settled',stay:'Pending',old:'Current',candidate:'Candidate',mean:'Mean reward',higher:'Higher',lower:'Lower',
  stalled:'Stalled',seed:'Archive seed',renewed:'New lifetime',slots:'Slots',accepted:'Accepted',ready:'Batch inserted',origin:'Actual origin',example:'Example batch',batch:'Sampling batch',
};

const C = {paper:'#fff',ink:'#181c20',muted:'#4b5359',line:'#c7cacf',field:'#fff', obstacle:'#17191b',
  teal:'#168775',amber:'#bd6b12',gold:'#eda637',purple:'#865aad',blue:'#356c91',red:'#b94838',base:'#60746a'};
const clamp = (n,a=0,b=1) => Math.min(b,Math.max(a,n));
const ramp = (n,a,b) => clamp((n-a)/(b-a));
const ease = n => n*n*(3-2*n);
const blend = (a,b,f) => [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const obstacles = [
  [44,0,71,12],[42,7,61,19],[56,16,70,29],[46,21,60,35],[66,23,81,39],[60,23,66,30],
  [32,34,48,53],[46,32,64,36],[50,35,75,46],[43,43,64,49],[45,46,55,59],[14,16,28,36],
  [17,22,30,40],[83,25,96,43],[2,47,19,65],[56,50,76,67],[37,61,50,75],[25,67,44,84],
  [16,84,30,96],[4,87,25,98],[48,80,66,92],[40,87,53,100],[76,90,88,94],[73,93,90,100]
];
const S=[40,60], G=[90,10], A=[53.6,72.5], AD=[58.5,72.5], B=[23.5,54.5], BN=[85,52], BT=[88.2,52];
const unused=[26.7,57.6];
const ROUTE=[S,[44.1,60.1],[49.8,60.1],[52.7,61.4],[53.6,67.9],[54,73.8],[62.5,73.7],[74.5,71.4],
  [80.4,68.3],[85.3,62.4],BN,[90.7,47.2],[97.6,44.6],[97.6,24],[94.9,18.6],G];
const trialPoints=[[51.8,72.2],[54.3,75.7],[57.4,69.5],[60.2,72.9]];

// Slab intersection also handles parallel and tangent segments. All graph
// edges are tested with clearance before they enter a frame.
function firstHit(a,b,pad=0) {
  let hit=Infinity;
  for(const rect of obstacles){
    let enter=0,exit=1;
    for(let d=0;d<2;d++){
      const dx=b[d]-a[d],lo=rect[d]-pad,hi=rect[d+2]+pad;
      if(Math.abs(dx)<1e-9){if(a[d]<lo||a[d]>hi){enter=2;break;}continue;}
      const t0=(lo-a[d])/dx,t1=(hi-a[d])/dx;
      enter=Math.max(enter,Math.min(t0,t1));exit=Math.min(exit,Math.max(t0,t1));
    }
    if(enter<=exit&&enter<=1&&exit>=0)hit=Math.min(hit,enter);
  }
  return hit;
}
const clear=(a,b,pad=.23)=>!Number.isFinite(firstHit(a,b,pad));
const valid=p=>p[0]>1&&p[0]<99&&p[1]>1&&p[1]<99&&clear(p,p,.4);
const verified=(a,b)=>{if(!clear(a,b))throw new Error("Illustration edge touches obstacle");return [a,b];};
const routeEdges=ROUTE.slice(1).map((p,i)=>verified(ROUTE[i],p));
const directStop=blend(S,G,firstHit(S,G,.1));
let seed=642047;
function random(){ seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296; }
const treeNodes=[...ROUTE],branches=[];
for(let attempt=0;attempt<16000 && branches.length<116;attempt++){
  const q=[2+random()*96,2+random()*96];
  if(!valid(q))continue;
  let near=treeNodes[0];
  for(const p of treeNodes)if(dist(q,p)<dist(q,near))near=p;
  const distance=dist(q,near);
  if(distance<2.7)continue;
  const p=blend(near,q,Math.min(1,(3.5+random()*3)/distance));
  if(!valid(p)||!clear(near,p,.45))continue;
  treeNodes.push(p);branches.push(verified(near,p));
}
const firstSearchEdges=[verified(ROUTE[4],A),verified(S,[34.2,58.5]),
  verified([34.2,58.5],[28.3,55.7]),verified([28.3,55.7],B)];
const firstSamples=[...firstSearchEdges.map(([,p])=>p),...branches.slice(8,26).map(([,p])=>p)];
const blockedMove=[B,blend(B,[13.5,55],firstHit(B,[13.5,55],.1))];
const historical=[verified([28.3,55.7],unused),...trialPoints.map((p,i)=>verified(i<2?A:ROUTE[6],p))];
const plan=['trial','base','guided','base','trial','guided','base','base','guided','trial','base','guided','base','trial','guided','base','base','guided','base','base'];
const trialNext=[[83.1,50.8],[87.3,53.7],[86.1,54.7],[89.9,50.4]];
const guided=[[57.4,75.6],[60.1,70.2],[55.7,70.4],[61.4,75.3],[56.8,73.6],[84,54.1]];
const accepted=[];let trialN=0,guidedN=0;
const routeLength=routeEdges.reduce((n,[a,b])=>n+dist(a,b),0);
for(const source of plan){
  let p;
  if(source==='trial')p=trialNext[trialN++];
  else if(source==='guided')p=guided[guidedN++];
  else{
    // A baseline draw lies inside the example's improving domain.
    do{p=[3+random()*94,3+random()*94];}while(!valid(p)||dist(S,p)+dist(p,G)>=routeLength||[...treeNodes,...accepted.map(a=>a.p)].some(q=>dist(q,p)<1.5));
  }
  if(!valid(p))throw new Error("Invalid example sample");
  accepted.push({source,p});
}
const newEdges=[];
accepted.forEach(({p},i)=>{
  const options=[...treeNodes,...accepted.slice(0,i).map(a=>a.p)].filter(q=>clear(p,q,.3)&&dist(q,p)<18).sort((a,b)=>dist(a,p)-dist(b,p));
  options.slice(0,2).forEach(q=>newEdges.push(verified(q,p)));
});

const map={x:24,y:96,w:621,h:435};
const project=p=>[map.x+map.w*p[0]/100,map.y+map.h*p[1]/100];
const originColor=s=>s==='trial'?C.purple:s==='guided'?C.amber:C.base;
function stroke(ctx,a,b,color,width=1,dash=[]){
  ctx.save();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();ctx.restore();
}
function dot(ctx,p,r,color,outline=null){
  ctx.beginPath();ctx.arc(p[0],p[1],Math.max(.1,r),0,Math.PI*2);if(color){ctx.fillStyle=color;ctx.fill();}
  if(outline){ctx.lineWidth=1.5;ctx.strokeStyle=outline;ctx.stroke();}
}
function diamond(ctx,p,r,color){ctx.beginPath();ctx.moveTo(p[0],p[1]-r);ctx.lineTo(p[0]+r,p[1]);ctx.lineTo(p[0],p[1]+r);ctx.lineTo(p[0]-r,p[1]);ctx.closePath();ctx.fillStyle=color;ctx.fill();}
function rect(ctx,x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h);}
function txt(ctx,value,x,y,size=17,color=C.ink,bold=500,align='left'){
  ctx.font=`${bold} ${size}px "Segoe UI","Microsoft YaHei",Arial,sans-serif`;ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='alphabetic';ctx.fillText(value,x,y);
}
function wrapped(ctx,s,x,y,w,size,leading,color,bold=500){
  txt(ctx,'',x,y,size,color,bold);
  const words=/[\u3400-\u9fff]/.test(s)?[...s]:s.split(/(?<=\s)/);let line='';
  for(const word of words){if(line&&ctx.measureText(line+word).width>w){ctx.fillText(line.trimEnd(),x,y);line='';y+=leading;}line+=word;}
  if(line)ctx.fillText(line.trimEnd(),x,y);return y;
}
function mline(ctx,a,b,color,width=1,progress=1,dash=[]){if(progress>0)stroke(ctx,project(a),project(blend(a,b,clamp(progress))),color,width,dash);}
function halo(ctx,p,r,color,alpha=1,dashed=false){
  ctx.save();ctx.globalAlpha*=alpha;const [x,y]=project(p);ctx.beginPath();ctx.ellipse(x,y,r*map.w/100,r*map.h/100,0,0,Math.PI*2);
  ctx.fillStyle=color+'18';ctx.fill();ctx.setLineDash(dashed?[4,4]:[]);ctx.lineWidth=2;ctx.strokeStyle=color;ctx.stroke();ctx.restore();
}
function tag(ctx,p,label,color,dx=8,dy=-10){
  const [x,y]=project(p);txt(ctx,'',x,y,15,color,650);const w=ctx.measureText(label).width+12;
  const tx=clamp(x+dx,map.x+3,map.x+map.w-w-3);const ty=clamp(y+dy,map.y+20,map.y+map.h-2);
  rect(ctx,tx,ty-16,w,21,C.paper);txt(ctx,label,tx+6,ty,15,color,650);
}
function ping(ctx,p,color,seconds){
  if(seconds<0||seconds>1)return;
  ctx.save();ctx.globalAlpha*=1-seconds;dot(ctx,project(p),4+15*seconds,null,color);ctx.restore();
}
function paintMap(ctx){
  rect(ctx,map.x,map.y,map.w,map.h,C.field);
  for(let x=0;x<=100;x+=5)for(let y=0;y<=100;y+=5)dot(ctx,project([x,y]),.83,'#b5b9bd');
  for(const [x1,y1,x2,y2] of obstacles){
    const a=project([x1,y1]),b=project([x2,y2]);rect(ctx,a[0],a[1],b[0]-a[0],b[1]-a[1],C.obstacle);
  }
  ctx.strokeStyle=C.line;ctx.lineWidth=1;ctx.strokeRect(map.x,map.y,map.w,map.h);
}
function sourceShape(ctx,source,p,r){
  const col=originColor(source);
  if(source==='trial')diamond(ctx,p,r+1,col);
  else if(source==='guided')dot(ctx,p,r,col);
  else{rect(ctx,p[0]-r,p[1]-r,r*2,r*2,col);}
}

function center(ctx,p,letter,color,age=1){
  ctx.save();ctx.globalAlpha*=age;
  halo(ctx,p,6.4*age,color,1);diamond(ctx,project(p),5,color);
  tag(ctx,p,letter,color,-14,-31);ctx.restore();
}
function cross(ctx,p,color,r=5){
  const [x,y]=project(p);stroke(ctx,[x-r,y-r],[x+r,y+r],color,2.3);stroke(ctx,[x-r,y+r],[x+r,y-r],color,2.3);
}
function travel(ctx,points,t,color){
  const lengths=points.slice(1).map((p,i)=>dist(points[i],p));
  const sum=lengths.reduce((a,b)=>a+b,0);let offset=clamp(t)*sum;
  for(let i=0;i<lengths.length;i++){
    if(offset<=lengths[i]||i===lengths.length-1){dot(ctx,project(blend(points[i],points[i+1],clamp(offset/lengths[i]))),4.3,color,C.paper);break;}
    offset-=lengths[i];
  }
}
function drawFirstRegions(ctx,t,tr){
  firstSamples.forEach((p,i)=>{
    const appear=ramp(t,7.25+i*.12,7.5+i*.12);
    if(appear>0)sourceShape(ctx,'base',project(p),3*appear);
  });
  firstSearchEdges.forEach(([a,b],i)=>{
    const f=ramp(t,11+i*.48,11.48+i*.48);
    mline(ctx,a,b,i===0?C.teal:'#698c74',2.5,f);
  });
  if(t>=11.48&&t<17.2){
    dot(ctx,project(A),4.5,C.teal,C.paper);
    tag(ctx,A,tr.reachablePoint,C.teal,7,35);
  }
  const blocked=ramp(t,13.1,13.65);
  mline(ctx,...blockedMove,C.red,2,blocked,[4,3]);
  if(blocked===1)cross(ctx,blockedMove[1],C.red,4);
  if(t>=14&&t<20.6){
    diamond(ctx,project(B),5,C.amber);
    tag(ctx,B,tr.savedSeed,C.amber,-14,-27);
  }
  if(t>=17.2)center(ctx,A,'A · '+tr.reachableCenter,C.teal,ease(ramp(t,17.2,18.15)));
  if(t>=20.6)center(ctx,B,'B · '+tr.archiveCenter,C.amber,ease(ramp(t,20.6,21.55)));
}
function drawWorld(ctx,time,stage,tr){
  // Keep the later feedback and bee sequences on their original relative timing.
  const timedOut=stage===0&&time>=timeoutExampleAt;
  const t=stage>=2?time-totalExtra:stage===1?time-connectionExtra:timedOut?4.55:time;
  ctx.save();ctx.beginPath();ctx.rect(map.x,map.y,map.w,map.h);ctx.clip();paintMap(ctx);
  const leftEdges=routeEdges.slice(0,8),rightEdges=routeEdges.slice(8).reverse();
  const reach=ramp(t,1.7,6.35);
  [leftEdges,rightEdges].forEach((set,side)=>{
    set.forEach(([a,b],i)=>{
      const f=clamp(reach*set.length-i);
      if(!f)return;
      const first=side?b:a,second=side?a:b;
      const retained=timedOut&&i<3;
      const color=side?'#397a71':'#926d1d';
      ctx.save();
      if(timedOut&&!retained)ctx.globalAlpha=.25;
      mline(ctx,first,second,color,retained?3.5:stage===0?2.4:1.8,f);
      dot(ctx,project(blend(first,second,f)),retained?4.5:stage===0?3:2.2,color);
      ctx.restore();
    });
  });
  if(t<6.7){
    const f=ramp(t,.15,1.3);mline(ctx,S,directStop,C.red,2,f,[4,4]);
    if(t>1.18){cross(ctx,directStop,C.red,5);if(t<3.5)tag(ctx,directStop,tr.blocked,C.red,7,-9);}
  }
  if(t>6.35){
    const alpha=ramp(t,6.35,6.8)*(stage===0?.95:.55);
    ctx.save();ctx.globalAlpha*=alpha;
    routeEdges.forEach(([a,b])=>mline(ctx,a,b,'#3b7960',2.8));ctx.restore();
    if(t<8)ping(ctx,ROUTE[8],C.teal,clamp((t-6.1)/1.5));
  }
  if(stage===0&&time>=connectionSuccessAt){
    badge(ctx,map.x+12,map.y+26,timedOut?tr.timeoutExample:tr.successExample,timedOut?C.amber:C.teal);
  }
  if(stage===1)drawFirstRegions(ctx,t,tr);
  if(stage>=2){
    branches.forEach(([a,b])=>{mline(ctx,a,b,'#789286',1.1);dot(ctx,project(b),1.8,'#607d6f');});
    [...firstSearchEdges,...historical].forEach(([a,b])=>{mline(ctx,a,b,'#698c74',1.3);dot(ctx,project(b),2.6,C.base);});
  }
  const aNow=blend(A,AD,ease(ramp(t,28.2,29.5)));
  if(stage>=2){
    center(ctx,aNow,'A',C.teal);
    const newLife=ease(ramp(t,34.5,36.25));
    if(newLife<1)center(ctx,B,'B',stage===4?C.red:C.amber,1-newLife);
    if(t>=30.6&&t<37.1){cross(ctx,B,C.red,5);if(t<34.2)tag(ctx,B,tr.stalled,C.red,-18,40);}
    if(newLife>0)center(ctx,BN,'B′',C.amber,newLife);
    if(t>=32.7&&t<36.7){
      diamond(ctx,project(BN),5.5,C.purple);ping(ctx,BN,C.purple,(t-32.7)%1);
      if(t<34.9)tag(ctx,BN,tr.seed,C.purple,-16,-16);
    }
  }
  if(stage===2){
    dot(ctx,project(unused),4,C.paper,C.base);
    ping(ctx,unused,C.base,((t-15)/1.9)%1);
    tag(ctx,unused,tr.waiting,C.muted,-48,26);
    trialPoints.forEach((p,i)=>{const a=ramp(t,15.6+i*.35,16.6+i*.35);if(a)dot(ctx,project(p),3+a,C.purple);});
    ping(ctx,A,C.teal,((t-15)/1.8)%1);
    if(t>17.6)tag(ctx,A,tr.settled,C.teal,-8,38);
  }
  if(stage===3){
    const go=ramp(t,22.25,23.7);
    if(go>0&&t<29.4){halo(ctx,AD,5.9,C.purple,go,true);diamond(ctx,project(AD),4.3,C.purple);}
    trialPoints.forEach((p,i)=>{
      const f=ramp(t,22.7+i*.52,23.2+i*.52);
      if(f>0){sourceShape(ctx,'trial',project(p),3.6+1.4*(1-f));ping(ctx,p,C.purple,(t-22.7-i*.52)/1.1);}
    });
    if(go>0&&t<28.2){
      tag(ctx,A,'μ',C.teal,-24,38);
      tag(ctx,AD,'ν · '+tr.candidateLabel,C.purple,5,38);
    }
    if(t>=28.2)tag(ctx,aNow,tr.adopted,C.teal,5,38);
    if(t>=28.3)ping(ctx,AD,C.teal,(t-28.3)/1.4);
  }
  if(stage===5){
    // These pulses designate regions receiving slots. No new states exist yet.
    const time=t-40.6;
    if(time>=0&&time<4.6){
      const draw=Math.min(5,Math.floor(time/.72));
      ping(ctx,draw===5?BN:AD,C.amber,(time/.72)%1);
    }
  }
  if(stage===6){
    const f=ramp(t,46.4,54.1)*accepted.length;
    accepted.forEach(({p,source},i)=>{
      const life=f-i;if(life<=0)return;
      sourceShape(ctx,source,project(p),3.5+2*(1-clamp(life)));
      ping(ctx,p,originColor(source),life/1.8);
    });
    if(t>54.2){
      const edgeCount=ramp(t,54.2,57.3)*newEdges.length;
      newEdges.forEach(([a,b],i)=>mline(ctx,a,b,'#248c78',1.4,clamp(edgeCount-i)));
      accepted.forEach(({p,source})=>sourceShape(ctx,source,project(p),3.5));
      travel(ctx,ROUTE,ramp(t,54.9,57.85),C.teal);
    }
  }
  [[S,'S',C.teal],[G,'G',C.amber]].forEach(([p,letter,col])=>{
    const a=project(p);dot(ctx,a,9,C.paper,col);txt(ctx,letter,a[0],a[1]+4.3,12,col,750,'center');
  });
  ctx.restore();
}

// Bee icon is drawn from small vector ellipses and curves. During role
// phases it stays in the explanatory panel, outside configuration space.
function bee(ctx,x,y,t,stage){
  ctx.save();
  ctx.translate(x,y+Math.sin(t*3)*1.3);
  ctx.rotate(stage===4?-.23:stage===5?Math.PI/2:-.12);
  const ellipse=(a,b,rx,ry,rot,fill,line)=>{ctx.beginPath();ctx.ellipse(a,b,rx,ry,rot,0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();if(line){ctx.strokeStyle=line;ctx.lineWidth=1.2;ctx.stroke();}};
  for(const k of [-1,1]){
    const flutter=.07*Math.sin(t*18+k);
    ellipse(-2,-8,15,6,-.66+flutter,'#ecf4eacc','#739486');
    ellipse(3,-10,12,5,-1.12-flutter,'#f5f9efdd','#8ea69b');
  }
  ellipse(-8,1,15,8,-.05,'#e3ab48','#424a37');
  ctx.save();ctx.beginPath();ctx.ellipse(-8,1,15,8,-.05,0,Math.PI*2);ctx.clip();
  for(const i of [-17,-10,-3])stroke(ctx,[i,-9],[i-4,12],'#414732',3.8);ctx.restore();
  ellipse(4,0,7,7,0,'#67583d');ellipse(11,-1,5,5,0,'#3d4436');dot(ctx,[13,-2],1.4,'#efcf8e');
  stroke(ctx,[13,-4],[18,-10],C.ink,1);stroke(ctx,[16,-4],[22,-6],C.ink,1);
  for(const k of [-7,0,5]){stroke(ctx,[k,5],[k+3,10],C.ink,1.1);stroke(ctx,[k+3,10],[k+8,12],C.ink,1.1);}
  ctx.restore();
}
// Local close-up for the three roles. Bees mark trials, seed selection or
// slot assignments according to the chapter. Base samples stay as grey dots.
function drawBeeScene(ctx,t,stage,tr){
  const local=t-totalExtra;
  const zh=tr===ZH;
  ctx.save();
  ctx.beginPath();
  ctx.rect(map.x,map.y,map.w,map.h);
  ctx.clip();
  const walls=[[130,96,76,227],[454,349,77,182]];
  for(let i=0;i<49;i++){
    const x=39+(i*137)%587,y=110+(i*93)%406;
    dot(ctx,[x,y],2.8,'#abb0af');
  }
  for(const wall of walls)rect(ctx,...wall,C.obstacle);

  const ring=(point,radius,color)=>dot(ctx,point,radius,null,color);
  function region(point,radius,color,label){
    ring(point,radius,color);
    txt(ctx,label,point[0],point[1]+radius+23,18,C.ink,600,'center');
  }
  function sampleBee(point,offset=0,scale=.53){
    ctx.save();
    ctx.translate(...point);
    ctx.scale(scale,scale);
    bee(ctx,0,0,t+offset,stage);
    ctx.restore();
  }
  function arrow(first,last,color){
    const angle=Math.atan2(last[1]-first[1],last[0]-first[0]);
    stroke(ctx,first,last,color,2.5);
    for(const turn of [-.5,.5]){
      const wing=[last[0]-13*Math.cos(angle+turn),last[1]-13*Math.sin(angle+turn)];
      stroke(ctx,last,wing,color,2.5);
    }
  }
  let note=tr.small[stage],noteColor=C.muted;
  if(stage===3){
    const current=[281,338],candidate=[397,221],radius=59;
    region(current,radius,C.teal,'A');
    region(candidate,radius,C.purple,'A′');
    const trials=[[[263,315],[298,355]],[[379,198],[415,238]]];
    trials.forEach((positions,side)=>positions.forEach((point,i)=>{
      const arrival=ramp(local,22.7+(side*2+i)*.52,23.2+(side*2+i)*.52);
      if(arrival>0){
        const center=side?candidate:current;
        sampleBee(blend(center,point,ease(arrival)),i*.23+side);
      }
    }));
    if(local>=28.2){
      ring(candidate,radius+6,C.red);
      arrow(current,candidate,C.red);
      note=zh?'A′ 的平均收益更高，迁移中心':'Higher mean reward at A′ · center moves';
      noteColor=C.red;
    }else if(local>=25.3){
      note=zh?'比较两组试探的平均收益':'Compare mean rewards for the two sets of trials';
    }
  }else if(stage===4){
    const stalled=[283,207],seed=[378,389];
    region(stalled,55,C.red,'B');
    stroke(ctx,[273,197],[293,217],C.red,2.5);
    stroke(ctx,[273,217],[293,197],C.red,2.5);
    if(local>=32.7){
      const move=ease(ramp(local,32.7,36.25));
      const point=blend(stalled,seed,move);
      region(seed,54,local>=36.25?C.teal:C.purple,'B′');
      if(move>0)arrow(stalled,point,C.teal);
      sampleBee(point,0,.77);
      note=local>=36.25?(zh?'在档案种子处重启区域 B':'Restart region B at the archived seed') : tr.seed;
    }
  }else{
    const high=[385,218],low=[282,391];
    region(high,65,C.teal,zh?'A · 较高质量':'A · higher quality');
    region(low,55,C.amber,'B′');
    const targets=[[363,188],[405,185],[349,221],[389,228],[410,251],[270,378]];
    for(const [index,target] of targets.entries()){
      const progress=ramp(local,40.6+index*.72,41.15+index*.72);
      if(progress>0){
        const center=index===5?low:high;
        sampleBee(blend(center,target,ease(progress)),index*.18,.46);
      }
    }
    note=zh?'蜜蜂图标表示已分配的槽位':'Bees show assigned slots';
  }
  rect(ctx,34,483,414,33,C.paper);
  txt(ctx,note,41,505,15,noteColor,600);
  ctx.restore();
  ctx.strokeStyle='#858b91';
  ctx.lineWidth=1;
  ctx.strokeRect(map.x,map.y,map.w,map.h);
}

function badge(ctx,x,y,label,col){
  txt(ctx,'',x,y,16,col,650);const w=ctx.measureText(label).width+18;
  rect(ctx,x,y-18,w,26,col);txt(ctx,label,x+9,y+1,16,'#fff',650);
}
function widget(ctx,tr,stage,time){
  const t=stage>=2?time-totalExtra:time;
  const x=682,right=920,y=302;
  const row=(yy,label,value,color=C.ink)=>{
    txt(ctx,label,x,yy,17,C.muted,500);txt(ctx,value,right,yy,18,color,650,'right');
    stroke(ctx,[x,yy+8],[right,yy+8],'#d4d9ca');
  };
  if(stage===0){
    if(t>=timeoutExampleAt){
      row(y+50,tr.incumbent,'∅');
      badge(ctx,x,y+106,tr.useHints,C.amber);
      wrapped(ctx,tr.reuseLimit,x,y+141,233,14,18,C.muted);
    }else if(t>=connectionSuccessAt){
      row(y+50,tr.incumbent,'σ★',C.teal);
      badge(ctx,x,y+106,tr.usePath,C.teal);
    }else{
      row(y+50,'S  →  G',t<1.3?'…':tr.blocked,C.red);
      row(y+94,'S  ⇄  G','…');
    }
  }else if(stage===1){
    const elapsed=t-connectionExtra;
    row(y+52,tr.batch,elapsed<16?tr.firstBatch:tr.secondBatch);
    row(y+96,tr.centers,elapsed<17.2?'0':elapsed<20.6?'A':'A + B',C.teal);
  }else if(stage===2){
    row(y,tr.batch,'t  →  t + 1');row(y+44,tr.reached,t>17.6?tr.settled:'…',C.teal);
    row(y+88,tr.waiting,tr.stay,C.base);
  }else if(stage===3){
    const used=Math.min(4,Math.max(0,Math.floor((t-22.7)/.52)+1));
    row(y,tr.old,'μ   '+Math.min(2,used)+' / 2',C.teal);row(y+44,tr.candidate,'ν   '+Math.max(0,used-2)+' / 2',C.purple);
    if(t>25.3)row(y+88,tr.mean,'ν > μ',C.purple);
  }else if(stage===4){
    row(y,'B',tr.stalled,C.red);row(y+44,tr.seed,t>33.3?'z  ✓':'…',C.purple);
    row(y+88,tr.renewed,t>35.7?'ℓ3  →  ℓ4':'ℓ3',C.amber);
  }else{
    const n=stage===5?0:Math.min(20,Math.ceil(ramp(t,46.4,54.1)*20));
    const assigned=t>=46?20:clamp((t-38.4)/7)*20;
    const nonBase=plan.map((s,i)=>({s,i})).filter(e=>e.s!=='base').sort((a,b)=>(a.s==='trial'?0:1)-(b.s==='trial'?0:1));
    txt(ctx,tr.example+'  ·  N = 20',x,y-4,18,C.ink,600);
    plan.forEach((s,i)=>{
      const px=x+(i%10)*23.7,py=y+20+Math.floor(i/10)*25;
      const assignedRank=nonBase.findIndex(e=>e.i===i);
      const active=s==='base'||stage===6||assignedRank>=0&&assigned>3+assignedRank*1.55;
      const col=active?originColor(s):'#9ba699';
      ctx.strokeStyle=col;ctx.lineWidth=1.6;ctx.strokeRect(px,py,15,15);
      if(i<n)rect(ctx,px+2.2,py+2.2,10.6,10.6,col);
      else if(active&&s!=='base')dot(ctx,[px+7.5,py+7.5],2.3,col);
    });
    row(y+99,stage===5?tr.slots:tr.accepted,stage===5?'20':n+' / 20',n===20?C.teal:C.ink);
  }
}
export function phaseText(lang,stage,part){
  return (lang==='zh'?ZH:EN).body[stage][part];
}

export function renderStats(ctx,time,stage,lang){
  const tr=lang==='zh'?ZH:EN;
  ctx.setTransform(2,0,0,2,0,0);
  ctx.clearRect(0,0,260,148);
  const offset=stage===0?(time>=timeoutExampleAt?-22:time>=connectionSuccessAt?4:-3):stage===1?-5:stage>=5?32:38;
  ctx.translate(-671,offset-302);
  widget(ctx,tr,stage,time);
}

export function renderColonyFrame(ctx,time,{lang='zh'}={}){
  const t=clamp(Number(time)||0,0,cuts[cuts.length-1]);
  const stage=FILM_STAGES.findIndex(s=>t<s.end);
  const idx=stage<0?6:stage,tr=lang==='zh'?ZH:EN;
  const w=ctx.canvas.width,h=ctx.canvas.height,scale=Math.min(w/666,h/600);
  ctx.save();ctx.setTransform(1,0,0,1,0,0);rect(ctx,0,0,w,h,C.paper);
  ctx.translate((w-666*scale)/2,(h-600*scale)/2);ctx.scale(scale,scale);
  ctx.lineCap='round';ctx.lineJoin='round';
  txt(ctx,tr.mark,24,28,16,C.muted,550);
  txt(ctx,'ABCITC*',642,29,21,C.blue,720,'right');
  stroke(ctx,[24,40],[642,40],C.line);
  txt(ctx,String(idx+1).padStart(2,'0'),24,78,23,C.blue,650);
  txt(ctx,tr.steps[idx],70,78,tr===EN?29:32,C.ink,650);
  if(idx>=3&&idx<=5){
    drawBeeScene(ctx,t,idx,tr);
    dot(ctx,[31,555],3.1,'#abb0af');
    txt(ctx,tr.legend[0],44,561,15,C.muted,550);
    bee(ctx,183,553,0,idx);
    txt(ctx,idx===3?tr.legend[1]:idx===4?tr.roles[4]:tr.legend[2],214,561,15,C.muted,550);
  }else{
    drawWorld(ctx,t,idx,tr);
    const keys=[[31,'base'],[163,'trial'],[328,'guided']];
    keys.forEach(([x,s],i)=>{sourceShape(ctx,s,[x,555],4);txt(ctx,tr.legend[i],x+13,561,15,C.muted,550);});
    txt(ctx,'S  '+tr.source+'      G  '+tr.goal,642,561,15,C.muted,550,'right');
  }
  for(let i=0;i<7;i++){
    const x=24+i*89;rect(ctx,x,582,84,2,'#d5dce3');
    const f=ramp(t,cuts[i],cuts[i+1]);if(f>0)rect(ctx,x,582,84*f,2,C.blue);
  }
  ctx.restore();
}
