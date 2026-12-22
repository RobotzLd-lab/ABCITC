#include "ompl/geometric/planners/informedtrees/abcitcstar/ABCSampler.h"
#include "ompl/base/spaces/RealVectorStateSpace.h"
#include "ompl/util/Exception.h"
#include <algorithm>
#include <cmath>
#include <set>
using namespace ompl::geometric::abcitcstar;
void ABCOptions::validate() const
{
    auto positive=[](double x){return std::isfinite(x) && x>0;};
    if (!positive(epsilon) || epsilon>1 || !positive(radius) || radius>1 ||
        !positive(learningRate) || learningRate>1 || !positive(delta) ||
        !positive(regionCap) || regionCap>1 || maxRegions<2 || !localAttempts || !abandonLimit || !trialBudget)
        throw ompl::Exception("ABCITC*: invalid sampling options");
    for (double x : {connectionWeight,noveltyWeight,costWeight,solutionWeight,postCostWeight,postSolutionWeight,failureWeight})
        if (!std::isfinite(x) || x<0) throw ompl::Exception("ABCITC*: invalid reward weight");
}
ABCSampler::ABCSampler(const ompl::base::SpaceInformationPtr &si, const ABCOptions &options, const ompl::base::OptimizationObjectivePtr &objective)
  : si_(si), objective_(objective), sampler_(si->allocStateSampler()), options_(options)
{
    options_.validate();
    if (!std::isfinite(si->getMaximumExtent())) throw ompl::Exception("ABCITC*: finite extent required for local regions");
}
void ABCSampler::setSeed(std::uint_fast32_t seed) { rng_.setLocalSeed(seed); sampler_->setLocalSeed(seed); }
std::shared_ptr<State> ABCSampler::clone(const std::shared_ptr<State> &s) const
{
    auto result=std::make_shared<State>(si_,objective_);
    si_->copyState(result->raw(),s->raw()); return result;
}
bool ABCSampler::separated(const std::shared_ptr<State> &s,int except) const
{
    for (std::size_t i=0;i<regions_.size();++i)
        if (static_cast<int>(i)!=except && si_->distance(s->raw(),regions_[i].mu->raw())<regions_[i].radius) return false;
    return true;
}
void ABCSampler::remember(const std::shared_ptr<State> &s)
{
    // Bounded recent archive, independent of dimension. States here are sampler-owned copies.
    if (seeds_.size()<256) seeds_.push_back(clone(s));
    else seeds_[rng_.uniformInt(0,255)]=clone(s);
}
void ABCSampler::credit(Origin &o,double value)
{
    o.reward+=value;
    if(o.region<0) return;
    auto &r=regions_[o.region];
    if(r.life!=o.life) return;
    r.reward+=value;
    if(o.employed && o.trial==r.trial) r.trialReward[o.candidate?1:0]+=value;
}
void ABCSampler::settle()
{
    for(auto it=origins_.begin();it!=origins_.end();)
    {
        auto &o=it->second; auto s=o.state.lock();
        if(!s)
        {
            // Pruned/unsearched samples are censored, never counted as failures.
            if(!o.evaluated && o.region>=0 && regions_[o.region].life==o.life)
            {
                auto &r=regions_[o.region]; --r.pending; --stats_.pending;
                if(o.employed && o.trial==r.trial) --r.trialPending[o.candidate?1:0];
            }
            it=origins_.erase(it); continue;
        }
        const double cost=s->getCurrentCostToCome().value();
        if(std::isfinite(cost) && (!std::isfinite(o.previousCost) || cost<o.previousCost))
        {
            double reward=0;
            if(!std::isfinite(o.previousCost))
            {
                double distance=si_->getMaximumExtent();
                for(const auto &c:coverage_) distance=std::min(distance,si_->distance(s->raw(),c->raw()));
                const double novelty = std::min(1.,distance/(options_.radius*si_->getMaximumExtent()));
                reward+=options_.noveltyWeight*novelty;
                if (options_.successFirst && !solved_)
                {
                    if (o.region < 0) { baseNovelty_ += novelty; ++baseAssessed_; }
                    else { guidedNovelty_ += novelty; ++guidedAssessed_; }
                }
                if(coverage_.size()<256) coverage_.push_back(clone(s));
                else coverage_[rng_.uniformInt(0,255)]=clone(s);
                remember(s);
            }
            else
                reward+=(solved_?options_.postCostWeight:options_.costWeight)*
                        std::min(1.,(o.previousCost-cost)/std::max(1.,std::abs(o.previousCost)));
            credit(o,reward);
            if(o.region>=0 && regions_[o.region].life==o.life) ++regions_[o.region].improvements;
        }
        if(std::isfinite(cost)) o.previousCost=std::min(o.previousCost,cost);
        if(!o.evaluated && o.opportunities && o.batch<batch_)
        {
            o.evaluated=true; ++stats_.evaluated;
            if(o.region>=0 && regions_[o.region].life==o.life)
            {
                auto &r=regions_[o.region]; ++r.evaluated; ++r.recentEvaluated; --r.pending; --stats_.pending;
                if(o.reward>0) r.noContribution=0; else ++r.noContribution;
                if(o.employed && o.trial==r.trial)
                { ++r.trialEvaluated[o.candidate?1:0]; --r.trialPending[o.candidate?1:0]; }
            }
        }
        ++it;
    }
    for(auto &r:regions_)
    {
        // Reward per actually evaluated opportunity; unsearched samples remain pending.
        if(r.recentEvaluated || r.reward!=0) r.quality=(1-options_.learningRate)*r.quality+
            options_.learningRate*r.reward/std::max<std::size_t>(1,r.recentEvaluated);
        r.reward=0; r.recentEvaluated=0;
        if(r.candidate && r.trialEvaluated[0]>=options_.trialBudget && r.trialEvaluated[1]>=options_.trialBudget &&
           r.trialPending[0]==0 && r.trialPending[1]==0)
        {
            if(r.trialReward[1]/r.trialEvaluated[1]>r.trialReward[0]/r.trialEvaluated[0] &&
               separated(r.candidate,static_cast<int>(r.id)))
            { r.mu=r.candidate; ++stats_.migrations; }
            r.candidate.reset();
        }
        if(r.noContribution>=options_.abandonLimit)
        {
            for(auto it=seeds_.rbegin();it!=seeds_.rend();++it)
                if(allowed_(*it) && si_->distance((*it)->raw(),r.mu->raw())>=r.radius && separated(*it,static_cast<int>(r.id)))
                {
                    stats_.pending-=r.pending;
                    const auto id=r.id, life=r.life+1;
                    Region replacement; replacement.id=id; replacement.life=life;
                    replacement.radius=r.radius; replacement.mu=clone(*it); r=std::move(replacement);
                    ++stats_.abandoned; break;
                }
        }
    }
}
void ABCSampler::createCandidate(std::size_t i)
{
    auto &r=regions_[i];
    if(r.candidate || regions_.size()<2) return;
    std::size_t k=rng_.uniformInt(0,static_cast<int>(regions_.size()-2)); if(k>=i) ++k;
    ++stats_.candidateProposals;
    auto s=clone(r.mu); auto space=si_->getStateSpace();
    if(auto *rv=dynamic_cast<ompl::base::RealVectorStateSpace*>(space.get()))
    {
        const auto j=rng_.uniformInt(0,static_cast<int>(rv->getDimension()-1));
        auto *v=s->raw()->as<ompl::base::RealVectorStateSpace::StateType>()->values;
        const auto *other=regions_[k].mu->raw()->as<ompl::base::RealVectorStateSpace::StateType>()->values;
        v[j]+=rng_.uniformReal(-1,1)*(v[j]-other[j]);
        space->enforceBounds(s->raw());
    }
    else
    {
        // Geometric ABC variant: framework-local perturbation, never subtract manifold coordinates.
        sampler_->sampleUniformNear(s->raw(),r.mu->raw(),std::min(r.radius,
            si_->distance(r.mu->raw(),regions_[k].mu->raw())));
    }
    const auto d=si_->distance(r.mu->raw(),s->raw());
    if(d<=1e-9) return;
    if(d>r.radius) space->interpolate(r.mu->raw(),s->raw(),r.radius/d,s->raw());
    const bool bounds=si_->satisfiesBounds(s->raw());
    if(bounds) ++stats_.candidateChecks;
    if(bounds && si_->isValid(s->raw()) && allowed_(s) && separated(s,static_cast<int>(i)))
    {
        r.candidate=s; ++r.trial;
        r.trialAllocated={{0,0}}; r.trialEvaluated={{0,0}}; r.trialPending={{0,0}}; r.trialReward={{0,0}};
    }
}
void ABCSampler::begin(std::size_t count,const std::vector<std::shared_ptr<State>> &states,bool solved,
    const std::function<bool(const std::shared_ptr<State>&)> &allowed,
    const std::vector<std::shared_ptr<State>> &endpoints)
{
    allowed_=allowed;
    ++batch_; solved_=solved; settle();
    if (options_.successFirst && !solved_)
    {
        // Compare verified coverage discoveries, never proximity to the goal.
        if (guidedAssessed_ && baseAssessed_ && guidedNovelty_/guidedAssessed_ >
            1.25 * baseNovelty_/baseAssessed_)
            exploration_ = std::max(0.6, exploration_ - 0.1);
        else
            exploration_ = std::min(0.95, exploration_ + 0.05);
        if (guidedNovelty_ > 0.25) stagnantBatches_ = 0;
        else if (++stagnantBatches_ >= 2) exploration_ = 0.95;
    }
    baseNovelty_=guidedNovelty_=0;
    baseAssessed_=guidedAssessed_=0;
    batchLocalAttempts_=0;
    localAttemptBudget_=count; // Proposal cap, independent of acceptance/rejection.

    if (options_.successFirst && options_.endpointScouts && batch_ == 1 && !solved_)
    {
        // Use actual query endpoints supplied by the graph, rather than interpreting
        // a zero heuristic as proof of endpoint membership for arbitrary objectives.
        // The graph supplies goals first; none is asserted reachable from the start.
        for (const auto &s : endpoints)
            {
                if (regions_.size() >= options_.maxRegions/2 ||
                    !allowed_(s) || !separated(s)) continue;
                Region r; r.id=regions_.size(); r.mu=clone(s); r.endpoint=true;
                if (options_.differentialScouts || options_.interpolationScouts)
                {
                    std::shared_ptr<State> partner;
                    double farthest=0.;
                    for (const auto &other:endpoints)
                    {
                        const double distance=si_->distance(s->raw(),other->raw());
                        if (distance>farthest) { farthest=distance; partner=other; }
                    }
                    if (partner) r.partner=clone(partner);
                }
                r.radius=options_.radius*si_->getMaximumExtent()/
                    std::sqrt(static_cast<double>(std::max(1u,si_->getStateDimension())));
                regions_.push_back(std::move(r));
            }
    }

    // Verified finite forward cost has priority; reverse membership alone is never certification.
    std::vector<std::shared_ptr<State>> pool;
    if(batch_>1) for(const auto &s:states) if(std::isfinite(s->getCurrentCostToCome().value())) pool.push_back(s);
    // Recent verified discoveries first; reverse estimates only rank already certified seeds.
    // Neither a reverse label nor a small estimate is rewarded as a feasible connection.
    std::stable_sort(pool.begin(),pool.end(),[this](const auto &a,const auto &b){
        const auto ia=origins_.find(a->getId()), ib=origins_.find(b->getId());
        const auto ba=ia==origins_.end()?0:ia->second.batch;
        const auto bb=ib==origins_.end()?0:ib->second.batch;
        if(ba!=bb) return ba>bb;
        const double ha=a->getEstimatedCostToGo().value(), hb=b->getEstimatedCostToGo().value();
        return (std::isfinite(ha)?ha:std::numeric_limits<double>::infinity()) <
               (std::isfinite(hb)?hb:std::numeric_limits<double>::infinity());
    });
    // Reserve a quarter of region slots for base discoveries/failure endpoints.
    const std::size_t forwardLimit=options_.maxRegions-options_.maxRegions/4;
    for(const auto &s:pool)
        if(regions_.size()<forwardLimit && allowed_(s) && separated(s))
        { Region r; r.id=regions_.size(); r.mu=clone(s); r.radius=options_.radius*si_->getMaximumExtent(); regions_.push_back(std::move(r)); }
    for(auto it=seeds_.rbegin();batch_>1 && it!=seeds_.rend() && regions_.size()<options_.maxRegions;++it)
        if(allowed_(*it) && separated(*it))
        { Region r; r.id=regions_.size(); r.mu=clone(*it); r.radius=options_.radius*si_->getMaximumExtent(); regions_.push_back(std::move(r)); }
    for(std::size_t i=0;i<regions_.size();++i)
        if (!(options_.successFirst && !solved_ && regions_[i].endpoint)) createCandidate(i);
    plan_.assign(count,Ticket{});
    const bool uniformFirst = batch_==1 && !(options_.successFirst && options_.endpointScouts);
    std::size_t base=(uniformFirst || regions_.empty())?count:static_cast<std::size_t>(std::ceil((options_.successFirst && !solved_ ? std::max(options_.epsilon,exploration_) : options_.epsilon)*count));
    const auto guided=count-base;
    std::vector<std::size_t> assigned(regions_.size(),0);
    // Equal old/candidate pairs, carried fairly across small batches. Observer budget uses old centers only.
    const auto cap=static_cast<std::size_t>(std::ceil(options_.regionCap*guided));
    const auto employed=(guided+1)/2;
    for(std::size_t n=0;n<employed && !regions_.empty();++n)
    {
        const auto i=roundRobin_++%regions_.size(); auto &r=regions_[i];
        if(!r.candidate || assigned[i]>=cap) continue;
        const auto arm=r.trialAllocated[0]>r.trialAllocated[1]?1u:0u;
        if(r.trialAllocated[arm]>=options_.trialBudget) continue;
        plan_[base+n]={static_cast<int>(i),arm==1,true}; ++r.trialAllocated[arm]; ++assigned[i];
    }
    for(std::size_t n=base;n<count;++n)
    {
        if(plan_[n].region>=0) continue;
        double total=0;
        for(std::size_t i=0;i<regions_.size();++i) if(assigned[i]<cap) total+=options_.delta+std::max(0.,regions_[i].quality);
        if(total<=0) continue; // Too few separated regions: use base samples for the remaining slots.
        double draw=rng_.uniformReal(0,total);
        for(std::size_t i=0;i<regions_.size();++i)
            if(assigned[i]<cap && (draw-=options_.delta+std::max(0.,regions_[i].quality))<=0)
            { plan_[n]={static_cast<int>(i),false,false}; ++assigned[i]; break; }
    }
    std::size_t actualGuided=0;
    for(const auto &t:plan_) if(t.region>=0) { ++actualGuided; ++regions_[t.region].allocated; }
    ++stats_.batches; stats_.requested+=count; stats_.guidedBudget+=actualGuided; stats_.baseBudget+=count-actualGuided;
}
bool ABCSampler::propose(const Ticket &t,const std::shared_ptr<State> &s,const std::function<bool()> &stop,
                         const std::function<bool(const std::shared_ptr<State>&)> &allowed,
                         const std::function<bool(const std::shared_ptr<State>&)> &duplicate)
{
    if(t.region<0) return false;
    auto &r=regions_[t.region];
    const auto &center=t.candidate?r.candidate:r.mu;
    unsigned int attempted=0;
    // Match getNewSample: make one attempt before polling termination. The
    // one-step condition has already been polled by the planner's outer loop;
    // polling here first would starve every guided ticket during frame stepping.
    const unsigned int limit=options_.successFirst && !solved_ ? std::min(4u,options_.localAttempts) : options_.localAttempts;
    for(;attempted<limit && (attempted==0 || !stop());++attempted)
    {
        if (options_.successFirst && !solved_ && batchLocalAttempts_ >= localAttemptBudget_)
        { ++stats_.budgetExhausted; return false; }
        ++batchLocalAttempts_;
        ++stats_.attempts;
        // A dimension-normalized, three-scale mixture around endpoint anchors.
        // Each proposal still undergoes the usual bounds, validity and domain checks.
        const double radius = options_.successFirst && !solved_ && r.endpoint ?
            r.radius * static_cast<double>(1u << ((batchLocalAttempts_-1)%3)) : r.radius;
        if (options_.successFirst && !solved_ && options_.interpolationScouts &&
            r.endpoint && r.partner && rng_.uniform01()<0.5)
        {
            // Query-correlated proposals using the space's metric/interpolation,
            // including MoveIt's weighted joint metric and periodic rotations.
            // Stay within [0,1]; never extrapolate arbitrary manifold coordinates.
            ++stats_.interpolationProposals;
            const double span=si_->distance(center->raw(),r.partner->raw());
            const double fraction=span>1e-12 ? std::min(1.,radius/span) : 0.;
            si_->getStateSpace()->interpolate(center->raw(),r.partner->raw(),
                                             rng_.uniformReal(0.,fraction),s->raw());
        }
        else if (options_.successFirst && !solved_ && r.endpoint && r.partner &&
            si_->getStateSpace()->getType()==ompl::base::STATE_SPACE_REAL_VECTOR &&
            rng_.uniform01()<0.5)
        {
            // ABC-inspired vector difference along the query-endpoint direction.
            // Mix with isotropic proposals; never extrapolate manifold coordinates.
            const auto *mu=center->raw()->as<ompl::base::RealVectorStateSpace::StateType>()->values;
            const auto *other=r.partner->raw()->as<ompl::base::RealVectorStateSpace::StateType>()->values;
            auto *value=s->raw()->as<ompl::base::RealVectorStateSpace::StateType>()->values;
            const double phi=rng_.uniformReal(-1.,1.);
            std::vector<unsigned int> active;
            if (options_.coordinateScouts && rng_.uniform01()<0.5)
                for (unsigned int j=0;j<si_->getStateDimension();++j)
                    if (std::abs(mu[j]-other[j])>1e-12) active.push_back(j);
            const unsigned int selected=active.empty() ? si_->getStateDimension() :
                active[static_cast<std::size_t>(rng_.uniformInt(0,static_cast<int>(active.size())-1))];
            for (unsigned int j=0;j<si_->getStateDimension();++j)
                value[j]=mu[j]+(active.empty() || j==selected ? phi*(mu[j]-other[j]) : 0.);
            si_->getStateSpace()->enforceBounds(s->raw());
        }
        else sampler_->sampleUniformNear(s->raw(),center->raw(),radius);
        const double distance=si_->distance(center->raw(),s->raw());
        if(distance>radius) si_->getStateSpace()->interpolate(center->raw(),s->raw(),radius/distance,s->raw());
        bool bounds=si_->satisfiesBounds(s->raw());
        bool valid=bounds && si_->isValid(s->raw());
        bool dupe=valid && duplicate(s);
        if(valid && !dupe && allowed(s)) return true;
        ++stats_.localRejected;
        if(!valid) { ++stats_.invalid; ++r.invalid; }
        if(dupe) { ++stats_.duplicates; ++r.duplicate; }
        // Rejected proposals are real assessed work, independent of eventual state provenance.
        r.reward-=options_.failureWeight/options_.localAttempts;
        if(t.employed) r.trialReward[t.candidate?1:0]-=options_.failureWeight/options_.localAttempts;
    }
    if(attempted==limit)
    { ++stats_.fallback; ++r.evaluated; ++r.recentEvaluated; ++r.noContribution; }
    return false;
}
void ABCSampler::inserted(const Ticket &t,const std::shared_ptr<State> &s,bool local)
{
    Origin o; o.state=s; o.batch=batch_;
    if(local)
    {
        auto &r=regions_[t.region]; o.region=t.region; o.life=r.life; o.trial=r.trial;
        o.candidate=t.candidate; o.employed=t.employed; ++r.pending; ++r.valid; ++stats_.pending; ++stats_.guided;
        if(t.employed) ++r.trialPending[t.candidate?1:0];
    }
    else
    {
        ++stats_.base; remember(s);
        // A failed paired local trial cannot masquerade as a successful candidate trial.
        if(t.region>=0 && t.employed) --regions_[t.region].trialAllocated[t.candidate?1:0];
    }
    origins_[s->getId()]=o;
}
void ABCSampler::edge(const std::shared_ptr<State> &source,const std::shared_ptr<State> &target,bool valid,bool fresh)
{
    auto it=origins_.find(target->getId());
    if(it==origins_.end() || it->second.region<0) it=origins_.find(source->getId());
    if(!valid && std::isfinite(source->getCurrentCostToCome().value())) remember(source);
    if(it==origins_.end()) return;
    auto &o=it->second; ++o.opportunities;
    if(!fresh) return;
    if(valid) { ++stats_.validEdges; if(o.connections++<4) credit(o,options_.connectionWeight*(options_.successFirst && !solved_ ? 0.1 : 1.0)/4.); }
    else { ++stats_.failedEdges; if(o.failures++<8) credit(o,-options_.failureWeight/8.); }
    if(o.region>=0 && regions_[o.region].life==o.life && valid) ++regions_[o.region].connections;
}
void ABCSampler::solution(const std::vector<std::shared_ptr<State>> &path,double improvement)
{
    std::vector<Origin*> contributors;
    std::set<std::pair<int,std::size_t>> seen;
    for(const auto &s:path)
    {
        auto it=origins_.find(s->getId());
        if(it!=origins_.end() && it->second.region>=0 && regions_[it->second.region].life==it->second.life && seen.emplace(it->second.region,it->second.life).second)
            contributors.push_back(&it->second);
    }
    for(auto *o:contributors) credit(*o,(solved_?options_.postSolutionWeight:options_.solutionWeight)*
        std::min(1.,std::max(0.,improvement))/std::max<std::size_t>(1,contributors.size()));
    solved_=true;
}
