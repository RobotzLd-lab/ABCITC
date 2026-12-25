import {phaseStart} from './colony-film.js?v=code-seek';
import {architecture} from './method-architecture.js?v=branches';

const labels = {
  en:{
    kicker:'Method', title:'Inside the HBT* planner',
    intro:'Follow a query from bidirectional connection to graph search. At a batch boundary, the sampler settles feedback, updates its food sources and allocates new configurations.',
    architecture:'Planner architecture', choose:'Select a node', open:'Expand architecture', close:'Collapse architecture',
    excerpt:'Planner pseudocode', alg:'Algorithm', input:'Input', output:'Output',
    notes:[
      'Use the verified path as the incumbent. If the connection times out and reuse is enabled, reuse spatially separated, ancestor-complete branches. The default limit is 64 non-root states per tree.',
      'Reverse checks estimate cost and validation effort. Forward search verifies connections. At the second batch boundary, prepare regions from verified reachable states and archived seeds.',
      'First settlement requires an earlier birth batch and a forward-search use. Unused samples remain pending across boundaries. Credit from an old region lifetime cannot update its replacement.',
      'Each side must have b accepted samples and settled feedback. The candidate replaces the current center only if its mean reward is strictly higher and region separation still holds.',
      'At the stagnation threshold, look for a separated admissible seed at least one radius from the old center. A replacement advances the lifetime and resets the region. Existing graph states stay in place.',
      'Start with a base plan and reserve employed-bee trial slots. Recruit each remaining guided slot by a positive weight floor plus nonnegative quality. Trials and recruitment share one cap per region.',
      'Exhausted local slots return to base sampling and retain their actual origin. Save an interrupted batch for resumption. Insert and restart search only after all target slots are filled.'
    ]
  },
  zh:{
    kicker:'方法',title:'HBT* 如何规划',intro:'从双向连接和图搜索开始追踪一次规划查询。进入批次边界时，采样器结算反馈、更新食源，再分配新的构型样本。',
    architecture:'规划器架构',choose:'点击节点查看',open:'展开架构图',close:'收起架构图',
    excerpt:'规划器伪代码',alg:'算法',input:'输入',output:'输出',
    notes:[
      '连接成功则继续优化已验证路径。超时未连通且启用复用时，保留空间分离、祖先链完整的分支。默认每棵树最多复用 64 个非根状态。',
      '反向稀疏检查估计剩余代价和验证工作量，前向搜索验证连接。进入第二批时，从已验证可达点和种子档案中补充采样区域。',
      '首次结算要求样本来自早先批次，且已获前向搜索机会。尚未使用的样本跨批等待。旧生命周期的迟到反馈不能更新替换后的区域。',
      '两侧各接纳 b 个局部样本，且反馈均已结算，才比较平均奖励。仅当候选均值严格更高且仍满足区域间距要求时迁移中心。',
      '达到停滞阈值后，查找距旧中心至少一个半径且与其他区域分离的可用档案种子。替换后更新生命周期并重置区域状态，已有图节点留在原位。',
      '先建立基础采样计划，再给雇佣蜂试验预留槽位。其余引导槽位逐个按区域权重招募，权重是正下限加质量的非负部分。试验和招募共享单区域上限。',
      '局部尝试耗尽时回退到基础采样，按样本实际来源记录。中断后保留槽位和已接纳样本，达到整批目标数后再入图并重启搜索。'
    ]
  }
};

// Indexed by manuscript line, with the same function names, branch nesting and argument order.
const algorithms = {
  1:{fn:'HBT*', io:[['query 𝒬, settings Θ, stop P','查询 𝒬、配置 Θ、终止条件 P'],['lowest-cost verified σ★, or ∅','已验证的最低代价路径 σ★，或 ∅']],rows:[
    [0,'(G, σ★, m) ← InitQuery(𝒬, Θ)'],
    [0,'if enabled and unsolved:'],
    [1,'(π, Tₛ, Tɢ) ← TryBidirectionalConnection(𝒬, T꜀, P)'],
    [1,'if π is a verified start–goal path:'],
    [2,'σ★ ← ImportVerifiedPath(G, π)'],
    [1,'else if the connection timed out and reuse is enabled:'],
    [2,'ReuseConnectionScoutBranches(Tₛ, Tɢ, reuseLimit)'],
    [0,'S ← InitSampler(𝒬, Θ, σ★)'],
    [0,'while ¬P() and work remains:'],
    [1,'if ReverseReady(G, σ★):'],[2,'ReverseStep(G, m)'],[1,'else if ForwardReady(G, σ★):'],[2,'(e,v) ← CheckAndRecordEdge(G, S)'],[2,'if v:'],[3,'π ← RelaxAndRecordReach(G, S, e)'],[3,'if c(π) < c(σ★):'],[4,'CreditVerifiedPath(S, π, σ★), σ★ ← π'],[2,'else if reverse tree depends on e:'],[3,'m ← 2m + 1, RepairReverse(G, e, m)'],[1,'else:'],[2,'B ← FillBatch(S, G, 𝒬, σ★, Θ, P)'],[2,'if |B.X| = B.N:'],[3,'InsertAndRestart(G, S, B, σ★)'],[0,'return σ★']]},
  2:{fn:'PlanBeeBatch',io:[['t, target Nₜ, S, G, σ★, Θ','t、目标数 Nₜ、S、G、σ★、Θ'],['slot plan Pₜ and updated regions','槽位计划 Pₜ 及更新后的区域']],rows:[
    [0,'SettleEligibleFeedback(S, t)'],[0,'for each active region i:'],[1,'if both equal quotas are settled:'],[2,'μᵢ ← EmployedBeeCompare(i, μᵢ, νᵢ)'],[2,'ClearCompletedTrial(i)'],[1,'if aᵢ ≥ L:'],[2,'z ← ScoutBeeFindSeed(i, S, σ★)'],[2,'if z ≠ ∅:'],[3,'ScoutBeeReplace(i, z)'],[0,'εₜ ← BaseFraction(S, σ★, Θ)'],[0,'PrepareRegions(t, S, G, σ★)'],[0,'EmployedBeePropose(R, σ★)'],[0,'(B,G,T,C) ← Budget(Nₜ, εₜ, R)'],[0,'Pₜ ← [base]ᴺᵗ'],[0,'EmployedBeeAssignTrials(Pₜ, R, b, T, C)'],[0,'while GuidedSlotsUsed(Pₜ) < G:'],[1,'A ← RegionsWithCapacity(R, Pₜ, C)'],[1,'if A = ∅: break'],[1,'i ← OnlookerBeeRecruit(A, Q, δ)'],[1,'AssignGuidedSlot(Pₜ, i, μᵢ)'],[0,'return Pₜ']]},
  3:{fn:'FillBatch',io:[['S, G, 𝒬, σ★, Θ, stop P','S、G、𝒬、σ★、Θ、终止条件 P'],['batch B with plan, counts and states','批次 B，含计划、计数和已接纳状态']],rows:[
    [0,'B ← S.pendingBatch'],[0,'if B = ∅:'],[1,'(t,Nₜ) ← NextBatchAndSize(S,G,σ★,Θ)'],[1,'Pₜ ← PlanBeeBatch(t,Nₜ,S,G,σ★,Θ)'],[1,'B ← NewBatch(t, Nₜ, Pₜ)'],[0,'while |B.X| < B.N and ¬P():'],[1,'s ← NextUnfilledSlot(B)'],[1,'if guided and local limit reached:'],[2,'ReleaseAndFallBack(B, s, S), continue'],[1,'if s is guided:'],[2,'x ← TryLocal(B, s, 𝒬)'],[1,'else:'],[2,'x ← SampleBase(𝒬, σ★)'],[1,'if Admit(x, G, B.X, σ★, 𝒬):'],[2,'AcceptWithOrigin(B, x, s)'],[1,'else if s is guided:'],[2,'RecordLocalRejection(S, s)'],[0,'S.pendingBatch ← B'],[0,'return B']]}
};
const stageHighlights=[
  [1,[[1,2,3],[4,5],[6,7]]],
  [1,[[10,11,12],[13,14],[15]]],
  [2,[[1],[1],[1,2]]],
  [2,[[12,15],[3],[4,5]]],
  [2,[[2,6],[7,8],[9]]],
  [2,[[13,14,15],[17,19],[17,18,20,21]]],
  [3,[[1,4,8,9],[11,13,14,15],[18,19]]]
];

const escapeCode=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function codeHTML(line,zh) {
  const clauses=[
    ['enabled and unsolved','启用连接且尚无解'],['π is a verified start–goal path','π 是已验证的起终点路径'],
    ['the connection timed out and reuse is enabled','连接超时且启用复用'],
    ['and work remains','且仍有工作'],['reverse tree depends on e','反向树依赖 e'],
    ['active region i','有效区域 i'],['both equal quotas are settled','两侧等额配额均已结算'],
    ['guided and local limit reached','引导槽位达到局部上限'],['s is guided','s 为引导槽位'],
    [' and ',' 且 '],['else if','否则若'],['if ','若 '],['while ','当 '],['for each ','遍历 '],['else:','否则：'],['return ','返回 '],['break','跳出'],['continue','继续']
  ];
  if(zh)for(const [en,cn] of clauses)line=line.replace(en,cn);
  return escapeCode(line).replace(/([A-Z][A-Za-z]+)(?=\()/g,'<b>$1</b>');
}

function currentListing(stage,phase){
  if(stage===1&&phase===2)return {algorithm:2,marked:[11]};
  if(stage===6&&phase===2)return {algorithm:1,marked:[22,23]};
  const [algorithm,groups]=stageHighlights[stage];
  return {algorithm,marked:groups[phase]};
}

// Each pair gives the chapter and phase illustrated by one manuscript line.
const lineTargets = {
  1: ['00','00','00','01','01','02','02','10','10','10','10','10',
      '11','11','11','11','11','10','10','60','60','62','62','62'],
  2: ['20','22','31','32','32','40','41','41','42','50','12','30',
      '50','50','30','51','51','52','51','52','52'],
  3: ['60','60','60','60','60','60','60','60','60','61','61','61',
      '61','61','61','61','61','62','62']
};

export function initMethod(){
  const root=document.getElementById('method');
  if(!root||root.querySelector('#bee-method-player'))return;
  root.setAttribute('aria-labelledby','bml-title');
  let language=window.siteLang==='zh'?'zh':'en', stage=0, phase=0;
  const mobile=window.matchMedia('(max-width:760px)');
  const reduced=window.matchMedia('(prefers-reduced-motion:reduce)');
  root.innerHTML='<div class="wrap bml bma"><header class="bma-head section-heading"><div><p class="bma-kicker section-label"></p><h2 id="bml-title"></h2></div><p class="bma-intro section-summary"></p></header>'+
    '<div class="bma-layout"><section class="bma-flow" data-expanded="true" aria-labelledby="bma-flow-title"><header class="bma-flowhead"><h3 id="bma-flow-title"></h3><span class="bma-node-help"></span><button type="button" class="bma-collapse" aria-expanded="true" aria-controls="bma-chart"></button></header>'+
    '<div class="bma-chart" id="bma-chart"></div></section>'+
    '<div class="bma-detail"><section id="bee-method-player" class="bma-player" tabindex="-1" aria-label="HBT*"></section>'+
    '<section class="bma-algorithm" aria-labelledby="bma-alg-title"><div class="bma-alghead"><h3 id="bma-alg-title"></h3><a class="bma-sheet" href="./manuscript/algorithms-review.pdf" target="_blank" rel="noopener"></a></div>'+
    '<div class="bma-switch"></div><p class="bma-note"></p><div class="bma-codebook" tabindex="0" role="region" aria-labelledby="bma-alg-title"></div></section></div></div></div>';
  const $=selector=>root.querySelector(selector), graph=$('.bma-chart'), panel=$('.bma-flow'), player=$('#bee-method-player');
  const collapse=$('.bma-collapse'), book=$('.bma-codebook'), note=$('.bma-note');
  const tabs=$('.bma-switch');
  let manualSheet;
  tabs.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    manualSheet=Number(button.value);
    highlightCode();
  });
  function jumpToLine(row){
    const id=row.closest('[data-algorithm]').dataset.algorithm;
    const [chapter,part]=lineTargets[id][Number(row.dataset.line)-1].split('').map(Number);
    seek(chapter,true,phaseStart(chapter,part));
    manualSheet=Number(id);
    highlightCode();
    row.classList.add('bml-selected');
  }
  book.addEventListener('click',event=>{
    const row=event.target.closest('[data-line]');
    if(row)jumpToLine(row);
  });
  book.addEventListener('keydown',event=>{
    if(!event.target.matches('[data-line]'))return;
    if(event.key==='Enter'||event.key===' '){
      event.preventDefault();
      jumpToLine(event.target);
    }
  });
  function renderCode(){
    const t=labels[language], zh=language==='zh';
    book.setAttribute('aria-label',zh?'点击代码行播放对应动画':'Select a line to play the corresponding animation');
    tabs.innerHTML=Object.keys(algorithms).map(id=>`<button type="button" value="${id}">${t.alg} ${id}</button>`).join('');
    book.innerHTML=Object.entries(algorithms).map(([id,sheet])=>{
      const heading='<h4 class="bma-algo-title"><span>'+t.alg+' '+id+'</span><strong>'+sheet.fn+'</strong></h4>';
      const io='<dl class="bma-io">'+sheet.io.map((pair,i)=>'<div><dt>'+(i?t.output:t.input)+'</dt><dd>'+pair[zh?1:0]+'</dd></div>').join('')+'</dl>';
      const rows=sheet.rows.map(([depth,raw],i)=>'<li role="button" tabindex="0" data-line="'+(i+1)+'" style="--depth:'+depth+'"><span class="bma-lineno">'+(i+1)+'</span><code>'+codeHTML(raw,zh)+'</code></li>').join('');
      return '<section class="bma-listing" data-algorithm="'+id+'">'+heading+io+'<ol class="bma-code bml-code">'+rows+'</ol></section>';
    }).join('');
    highlightCode();
  }
  function highlightCode(){
    const {algorithm,marked}=currentListing(stage,phase);
    const selected=manualSheet ?? algorithm;
    for(const button of tabs.children)button.setAttribute('aria-pressed',String(Number(button.value)===selected));
    for(const sheet of book.children)sheet.hidden=Number(sheet.dataset.algorithm)!==selected;
    note.hidden=selected!==algorithm;
    note.textContent=labels[language].notes[stage];
    book.querySelectorAll('.bml-selected').forEach(row=>row.classList.remove('bml-selected'));
    const listing=book.querySelector('[data-algorithm="'+algorithm+'"]');
    const rows=marked.map(line=>listing.querySelector('[data-line="'+line+'"]'));
    rows.forEach(row=>row.classList.add('bml-selected'));
  }
  function highlight(){
    graph.querySelectorAll('[data-arch-stage]').forEach(node=>{
      const active=Number(node.dataset.archStage)===stage &&
        (node.dataset.archPart===undefined || Number(node.dataset.archPart)===phase);
      node.setAttribute('aria-pressed',String(active));
      node.setAttribute('tabindex',node.hasAttribute('data-arch-time')||active&&node.hasAttribute('data-primary')?'0':'-1');
    });
    panel.dataset.stage=String(stage);
    const primary=graph.querySelector('#bml-node-'+stage);
    collapse.setAttribute('title',primary.getAttribute('aria-label'));
  }
  function mobileSummary(open){
    panel.dataset.expanded=String(open);
    collapse.setAttribute('aria-expanded',String(open));
    collapse.textContent=open?labels[language].close:labels[language].open;
  }
  function renderLanguage(){
    const t=labels[language];
    $('.bma-kicker').textContent=t.kicker;$('#bml-title').textContent=t.title;
    $('.bma-intro').textContent=t.intro;$('#bma-flow-title').textContent=t.architecture;
    $('.bma-node-help').textContent=t.choose;$('#bma-alg-title').textContent=t.excerpt;
    $('.bma-sheet').textContent=language==='zh'?'伪代码审阅稿（PDF）':'Algorithm sheets (PDF)';
    const focused=document.activeElement;
    const focusedStage=graph.contains(focused)?focused.dataset.archStage:undefined;
    graph.innerHTML=architecture(language);
    player.setAttribute('aria-label',language==='zh'?'HBT* 机制动画':'HBT* mechanism animation');
    mobileSummary(panel.dataset.expanded==='true');highlight();renderCode();
    if(focusedStage!==undefined)graph.querySelector('#bml-node-'+focusedStage)?.focus({preventScroll:true});
  }
  function show(next,part){
    if(stage===next&&phase===part)return;
    const changed=stage!==next;stage=next;phase=part;
    if(changed||stage===0)highlight();
    highlightCode();
  }
  function seek(next,showPlayer,time){
    manualSheet=undefined;
    show(next,0);
    highlightCode();
    window.dispatchEvent(new CustomEvent('bee:seek-stage',{detail:{stage:next,time}}));
    if(showPlayer&&mobile.matches){
      mobileSummary(false);
      player.focus({preventScroll:true});
      player.scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});
    }
  }
  graph.addEventListener('click',e=>{
    const node=e.target.closest('[data-arch-stage]');if(node)seek(Number(node.dataset.archStage),true,Number(node.dataset.archTime));
  });
  graph.addEventListener('keydown',e=>{
    const node=e.target.closest('[data-arch-stage]');if(!node)return;
    const i=Number(node.dataset.archStage);
    if(e.key==='Enter'||e.key===' '){e.preventDefault();seek(i,true,Number(node.dataset.archTime));return;}
    const next={ArrowDown:(i+1)%7,ArrowRight:(i+1)%7,ArrowUp:(i+6)%7,ArrowLeft:(i+6)%7,Home:0,End:6}[e.key];
    if(next===undefined)return;e.preventDefault();seek(next,false);
    graph.querySelector('#bml-node-'+next).focus({preventScroll:true});
  });
  collapse.addEventListener('click',()=>mobileSummary(panel.dataset.expanded!=='true'));
  window.addEventListener('site:language',()=>{language=window.siteLang==='zh'?'zh':'en';renderLanguage();});
  window.addEventListener('bee:active-stage',e=>{
    const next=e.detail?.stage, part=e.detail?.part;
    if(!Number.isInteger(next)||next<0||next>6)return;
    if(next!==stage || part!==phase)manualSheet=undefined;
    show(next,part);
  });
  renderLanguage();
  window.dispatchEvent(new CustomEvent('bee:method-ready',{detail:{host:player,stage}}));
}
