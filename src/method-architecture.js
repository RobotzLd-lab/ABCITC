import {connectionOutcomes} from './colony-film.js';

// The graph shares stage indexes with the motion illustration. Dotted edges return
// work to a later batch; solid edges denote control flow within the current pass.
const en={
  title:'Planner architecture', help:'Select a node to inspect the corresponding animation and pseudocode.',
  query:'Query', input:'start, goals, space, cost and validators', init:'Initialize graph', connect:'optional time-limited connection',
  connected:'Path verified?', budget:'within the time budget', timeout:'timeout', importPath:'Set incumbent', improve:'continue optimizing the path', reuse:'Reuse tree branches', guidance:'separated, full ancestor chains',
  search:'Search the current graph', reverse:'Reverse', estimate:'goal · estimate', forward:'Forward', check:'start · verify',
  stop:'stop', out:'Output', best:'best verified σ★', empty:'∅ if unsolved',
  boundary:'new batch', mature:'Eligible feedback?', gate:'earlier batch + forward use', no:'no', yes:'yes',
  pending:'Keep pending', revisit:'later batch', quality:'Settle and update Qᵢ',
  forEach:'Employed-bee center trial',
  current:'Current center μ', currentSub:'current sampling location',
  candidate:'Candidate center ν', candidateSub:'proposed trial location',
  equal:'Have both center trials finished?', equalSub:'b samples each, with feedback settled',
  compare:'Compare mean rewards', migrate:'move if better and separated',
  wait:'Keep the trial', waitSub:'continue in later batches',
  stalled:'Stalled?', limit:'aᵢ ≥ L', scout:'Scout bee', replace:'replace if seed exists', keep:'no · keep region',
  sources:'Plan the batch', base:'Base', reserve:'reserved Bₜ', trial:'Trial', paired:'matched quotas', onlooker:'Onlooker', weighted:'δ + max(0,Qᵢ)',
  shared:'trial + recruitment share cap Cₜ', admit:'Sample and filter', admitSub:'valid, distinct, in domain',
  partial:'Save partial', resume:'resume this plan', incomplete:'partial', full:'batch complete',
  insert:'Add batch to graph', restart:'resume graph search',
  archStages:['Initialization and optional bidirectional connection','Reverse estimates and forward validation','Settle eligible search feedback','Compare the employed-bee center trial','Replace a stalled region with a scout','Reserve base slots and recruit onlookers','Admit samples and resume the graph search']
};
const zh={
  title:'规划器架构', help:'选择流程节点，查看对应动画和伪代码。',
  query:'查询输入', input:'起点、目标、空间、代价与验证器', init:'初始化搜索图', connect:'可选的限时双向连接',
  connected:'已验证连通？', budget:'连接时限内', timeout:'超时未连通', importPath:'设为当前解', improve:'继续优化路径代价', reuse:'复用两棵树的分支', guidance:'空间分离 · 祖先链完整',
  search:'搜索当前图', reverse:'反向搜索', estimate:'目标端 · 估计', forward:'前向搜索', check:'起点端 · 验证',
  stop:'终止', out:'输出', best:'最优已验证 σ★', empty:'无解返回 ∅',
  boundary:'新批边界', mature:'反馈已成熟？', gate:'来自早先批次且已前向使用', no:'否', yes:'是',
  pending:'保留待结算', revisit:'后续批次', quality:'结算并更新 Qᵢ',
  forEach:'雇佣蜂的中心试验',
  current:'当前中心 μ', currentSub:'区域当前使用的采样位置',
  candidate:'候选中心 ν', candidateSub:'雇佣蜂提出的试探位置',
  equal:'两个中心的试验都完成了吗？', equalSub:'各接纳 b 个样本，且反馈均已结算',
  compare:'比较平均奖励', migrate:'候选更好且满足间距时才迁移',
  wait:'保留试验', waitSub:'后续批次继续收集样本或反馈',
  stalled:'区域停滞？', limit:'aᵢ ≥ L', scout:'侦察蜂', replace:'有合格种子时替换', keep:'否 · 保留区域',
  sources:'分配本批槽位', base:'基础来源', reserve:'预留 Bₜ', trial:'中心试验', paired:'两侧等配额', onlooker:'观察蜂', weighted:'δ + max(0,Qᵢ)',
  shared:'试验与招募共享单区域上限 Cₜ', admit:'采样并筛选', admitSub:'有效、不重复、满足准入域',
  partial:'保留未满批次', resume:'恢复原计划', incomplete:'未满', full:'批次已满',
  insert:'整批入图', restart:'继续搜索当前图',
  archStages:['初始化及可选双向连接','反向估计与前向验证','结算满足条件的前向搜索反馈','比较雇佣蜂的等额中心试验','由侦察蜂替换停滞区域','预留基础槽位并按质量招募观察蜂','接纳样本并继续图搜索']
};

const rect=(x,y,w,h,cls='bma-node-shape',rx=3)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" class="'+cls+'"/>';
const line=(d,cls='bma-edge',arrow=true)=>'<path d="'+d+'" class="'+cls+'" '+(arrow?'marker-end="url(#bma-arrow)"':'')+'/>';
const label=(x,y,t,kind='bma-nodetext',anchor='middle')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" class="'+kind+'">'+t+'</text>';
function panel(x,y,w,h,a,b,kind='bma-node-shape'){
  return rect(x,y,w,h,kind)+label(x+w/2,y+h/2-(b?2:-4),a)+
    (b?label(x+w/2,y+h/2+12,b,'bma-node-sub'):'');
}
function condition(x,y,w,h,a,b){
  const v=9;
  return '<path class="bma-node-shape bma-decision" d="M'+(x+v)+' '+y+'h'+(w-v*2)+'l'+v+' '+h/2+' -'+v+' '+h/2+'H'+(x+v)+'l-'+v+' -'+h/2+'Z"/>'+
    label(x+w/2,y+16,a)+label(x+w/2,y+30,b,'bma-node-sub');
}
function button(stage,art,t,primary=false,outcome) {
  return '<g role="button" tabindex="-1" data-arch-stage="'+stage+'" '+(primary?'id="bml-node-'+stage+'" data-primary="true"':'')+
    (outcome?' data-arch-time="'+connectionOutcomes[outcome]+'" data-arch-part="'+(outcome==='success'?1:2)+'"':'')+
    ' aria-label="'+(outcome==='success'?t.importPath:outcome==='timeout'?t.reuse:t.archStages[stage])+'" aria-pressed="false" class="bma-hot">'+art+'</g>';
}

export function architecture(language) {
  const t=language==='zh'?zh:en;
  const bits=[
    '<svg class="bma-map" viewBox="0 0 398 960" role="group" aria-labelledby="bma-map-title bma-map-desc" xmlns="http://www.w3.org/2000/svg">',
    '<title id="bma-map-title">'+t.title+'</title><desc id="bma-map-desc">'+t.help+'</desc>',
    '<defs><marker id="bma-arrow" viewBox="0 0 6 6" markerWidth="5" markerHeight="5" refX="5" refY="3" orient="auto"><path d="M.3.45 5.6 3 .3 5.55 1.5 3Z" fill="#646954"/></marker></defs>',
    // Inputs, initialization and the two search directions.
    rect(26,7,353,26,'bma-terminal',13),label(40,24,t.query,'bma-tag','start'),label(213,24,t.input,'bma-node-sub'),
    line('M202.5 33V47'),button(0,panel(93.5,48,218,38,t.init,t.connect),t,true),
    line('M202.5 86V96'),button(0,condition(133.5,97,138,37,t.connected,t.budget),t),
    line('M202.5 134V155H104V171'),label(151,150,t.yes,'bma-wirelabel'),
    line('M202.5 155H288V171'),label(255,150,t.timeout,'bma-wirelabel'),
    button(0,panel(26,172,156,37,t.importPath,t.improve),t,false,'success'),
    button(0,panel(204,172,175,37,t.reuse,t.guidance),t,false,'timeout'),
    line('M104 209V221H135','bma-edge',false),line('M288 209V221H135V230'),
    '<g transform="translate(0 129)">',
    button(1,rect(26,102,226,67)+label(139,119,t.search)+line('M26 128H252','bma-part',false)+line('M139 128V169','bma-part',false)+
      label(82,144,t.reverse,'bma-branch-name')+label(82,158,t.estimate,'bma-node-sub')+
      label(196,144,t.forward,'bma-branch-name')+label(196,158,t.check,'bma-node-sub'),t,true),
    line('M252 134H282'),label(266,124,t.stop,'bma-wirelabel'),
    rect(284,108,95,52,'bma-output',5)+label(331.5,122,t.out,'bma-output-label')+
      label(331.5,138,t.best,'bma-output-text')+label(331.5,152,t.empty,'bma-output-sub'),
    // Mature search opportunities settle, while unused records return to a later boundary.
    line('M115 169V198'),label(123,188,t.boundary,'bma-wirelabel','start'),
    button(2,condition(26,200,194,37,t.mature,t.gate),t,true),
    line('M220 218H269'),label(245,212,t.no,'bma-wirelabel'),
    rect(271,204,108,29,'bma-sidebox')+label(325,223,t.pending,'bma-side-text'),
    line('M325 204V184H203V199','bma-deferred'),label(282,180,t.revisit,'bma-wirelabel'),
    line('M115 237V252'),label(124,249,t.yes,'bma-wirelabel','start'),
    button(2,panel(26,254,194,28,t.quality,''),t),
    // Incomplete trials survive this boundary. The scout test still runs for each region.
    rect(20,304,361,309,'bma-group',5),label(32,323,t.forEach,'bma-group-title','start'),
    line('M115 282V294H200V337H112V350'),line('M200 337H289V350'),
    panel(30,351,164,42,t.current,t.currentSub,'bma-center-current'),
    panel(207,351,164,42,t.candidate,t.candidateSub,'bma-center-candidate'),
    line('M112 393V407H200V419'),line('M289 393V407H200','bma-edge',false),
    button(3,condition(54,420,292,41,t.equal,t.equalSub),t,true),
    line('M200 461V477H112V491'),label(144,472,t.no,'bma-wirelabel'),
    line('M200 477H289V491'),label(257,472,t.yes,'bma-wirelabel'),
    panel(30,492,164,40,t.wait,t.waitSub),
    button(3,panel(207,492,164,40,t.compare,t.migrate,'bma-role-shape'),t),
    line('M112 532V547H115','bma-edge',false),line('M289 532V547H115V560'),
    '<g transform="translate(0 164)">',
    button(4,condition(30,397,157,37,t.stalled,t.limit),t),
    line('M187 415H225'),label(205,410,t.yes,'bma-wirelabel'),
    button(4,panel(227,397,145,37,t.scout,t.replace,'bma-role-shape'),t,true),
    line('M299 434V445H115','bma-edge',false),line('M115 434V461'),
    label(29,445,t.keep,'bma-wirelabel','start'),
    // Sources remain distinct until a slot is filled. Trial and onlooker allocations share C_t.
    rect(20,461,361,81,'bma-group',5),label(32,476,t.sources,'bma-group-title','start'),
    button(5,panel(28,484,102,36,t.base,t.reserve),t),
    button(3,panel(137,484,108,36,t.trial,t.paired),t),
    button(5,panel(252,484,121,36,t.onlooker,t.weighted,'bma-role-shape'),t,true),
    line('M140 522V526H370V522','bma-cap',false),label(256,537,t.shared,'bma-wirelabel'),
    line('M115 542V554'),
    button(6,panel(26,555,183,37,t.admit,t.admitSub),t,true),
    line('M209 574H265'),label(237,567,t.incomplete,'bma-wirelabel'),
    rect(267,555,112,37,'bma-sidebox')+label(323,571,t.partial,'bma-side-text')+label(323,585,t.resume,'bma-node-sub'),
    line('M323 592V604H174V593','bma-deferred'),
    // A complete batch enters the graph, then returns to search.
    line('M117.5 592V619'),label(125,609,t.full,'bma-wirelabel','start'),
    panel(26,620,183,37,t.insert,t.restart,'bma-return'),
    '</g>',
    line('M26 802.5H9V143H25','bma-return-edge'),
    '</g></svg>'
  ];
  return bits.join('');
}
