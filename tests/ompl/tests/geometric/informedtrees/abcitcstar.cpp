#define BOOST_TEST_MODULE "ABCITCstar"
#include <boost/test/unit_test.hpp>
#include "ompl/base/ScopedState.h"
#include "ompl/base/goals/GoalState.h"
#include "ompl/base/objectives/PathLengthOptimizationObjective.h"
#include "ompl/base/spaces/RealVectorStateSpace.h"
#include "ompl/base/spaces/SE2StateSpace.h"
#include "ompl/base/spaces/SE3StateSpace.h"
#include "ompl/base/terminationconditions/IterationTerminationCondition.h"
#include "ompl/geometric/planners/informedtrees/ABCITCstar.h"
#include "ompl/geometric/planners/informedtrees/FITstar.h"
#include "ompl/geometric/planners/informedtrees/fitstar/AdaptiveBatchSize.h"
namespace ob=ompl::base; namespace og=ompl::geometric; namespace abc=og::abcitcstar;
BOOST_AUTO_TEST_CASE(MoveItCanConfigureSearchBudget)
{
    auto space=std::make_shared<ob::RealVectorStateSpace>(2);
    ob::RealVectorBounds bounds(2); bounds.setLow(0); bounds.setHigh(1); space->setBounds(bounds);
    auto si=std::make_shared<ob::SpaceInformation>(space);
    og::ABCITCstar planner(si);
    BOOST_CHECK(planner.params().hasParam("connection_scouts"));
    BOOST_CHECK(planner.params().hasParam("connection_scout_time"));
    BOOST_CHECK(planner.params().hasParam("connection_scout_range"));
    BOOST_REQUIRE(planner.params().setParam("batch_size", "100"));
    BOOST_REQUIRE(planner.params().setParam("initial_sparse_collision_checks", "1"));
    BOOST_REQUIRE(planner.params().setParam("interpolation_scouts", "1"));
    BOOST_CHECK_EQUAL(planner.getBatchSize(),100u);
    BOOST_CHECK_EQUAL(planner.getInitialNumberOfSparseCollisionChecks(),1u);
    planner.clear();
    BOOST_CHECK_EQUAL(planner.getBatchSize(),100u);
    BOOST_CHECK_EQUAL(planner.getInitialNumberOfSparseCollisionChecks(),1u);
}
struct Problem
{
    std::shared_ptr<ob::RealVectorStateSpace> space{std::make_shared<ob::RealVectorStateSpace>(2)};
    ob::SpaceInformationPtr si{std::make_shared<ob::SpaceInformation>(space)};
    ob::ProblemDefinitionPtr problem{std::make_shared<ob::ProblemDefinition>(si)};
    Problem()
    {
        ob::RealVectorBounds bounds(2); bounds.setLow(0); bounds.setHigh(1); space->setBounds(bounds);
        si->setStateValidityChecker([](const ob::State *s){
            const auto *v=s->as<ob::RealVectorStateSpace::StateType>()->values;
            return !(v[0]>.43 && v[0]<.57 && v[1]>.15 && v[1]<.85);
        });
        si->setStateValidityCheckingResolution(.002); si->setup();
        ob::ScopedState<> start(space),goal(space);
        start[0]=.1; start[1]=.5; goal[0]=.9; goal[1]=.5;
        problem->setStartAndGoalStates(start,goal);
        problem->setOptimizationObjective(std::make_shared<ob::PathLengthOptimizationObjective>(si));
    }
    std::shared_ptr<abc::State> state(double x,double y)
    {
        auto s=std::make_shared<abc::State>(si,problem->getOptimizationObjective());
        auto *v=s->raw()->as<ob::RealVectorStateSpace::StateType>()->values; v[0]=x; v[1]=y;
        s->setCurrentCostToCome(ob::Cost(std::numeric_limits<double>::infinity())); return s;
    }
};

BOOST_AUTO_TEST_CASE(FailedConnectionRetainsBoundedBranchesWithoutFalseStartReachability)
{
    for (const bool reuse : {false, true})
    {
        Problem p;
        p.si->setStateValidityChecker([](const ob::State *s) {
            const auto x=s->as<ob::RealVectorStateSpace::StateType>()->values[0];
            return x<.43 || x>.57;
        });
        og::ABCITCstar planner(p.si);
        planner.setProblemDefinition(p.problem);
        planner.setConnectionScoutReuse(reuse);
        planner.setConnectionScoutReuseLimit(8);
        planner.setConnectionScoutRange(.05);
        planner.setConnectionScoutTime(.01);
        planner.setConnectionScoutSingleStep(true);
        planner.setup(); planner.setLocalSeed(885);
        do { planner.solve(ob::plannerNonTerminatingCondition()); } while (planner.isConnectionScoutActive());
        BOOST_CHECK(!p.problem->hasExactSolution());
        BOOST_CHECK_EQUAL(planner.getConnectionScoutPathStates(),0u);
        BOOST_CHECK_LE(planner.getConnectionScoutReusedForwardStates(),8u);
        BOOST_CHECK_LE(planner.getConnectionScoutReusedReverseStates(),8u);
        const auto states=planner.getGraphStates();
        if (reuse)
        {
            BOOST_CHECK_GT(planner.getConnectionScoutReusedForwardStates(),0u);
            BOOST_CHECK_GT(planner.getConnectionScoutReusedReverseStates(),0u);
            for (const auto &s:states)
            {
                const auto x=s->raw()->as<ob::RealVectorStateSpace::StateType>()->values[0];
                if (x>.57) // Goal-side branches have no certified path from a start.
                {
                    BOOST_CHECK(!s->hasForwardVertex());
                    BOOST_CHECK(!std::isfinite(s->getCurrentCostToCome().value()));
                    if (!p.si->equalStates(s->raw(),p.problem->getGoal()->as<ob::GoalState>()->getState()))
                    {
                        bool certified=false;
                        for (const auto &target:states)
                            if (s->isWhitelisted(target))
                            {
                                certified=true;
                                BOOST_CHECK(p.si->checkMotion(s->raw(),target->raw()));
                            }
                        BOOST_CHECK(certified);
                    }
                }
                else if (!p.si->equalStates(s->raw(),p.problem->getStartState(0)))
                {
                    BOOST_REQUIRE(s->hasForwardVertex());
                    const auto parent=s->asForwardVertex()->getParent().lock();
                    BOOST_REQUIRE(parent);
                    const auto parentState=parent->getState();
                    BOOST_CHECK(parentState->isWhitelisted(s));
                    BOOST_CHECK(p.si->checkMotion(parentState->raw(),s->raw()));
                    const auto expected=p.problem->getOptimizationObjective()->combineCosts(
                        parentState->getCurrentCostToCome(),
                        p.problem->getOptimizationObjective()->motionCost(parentState->raw(),s->raw()));
                    BOOST_CHECK_SMALL(s->getCurrentCostToCome().value()-expected.value(),1e-12);
                }
            }
        }
        else BOOST_CHECK_EQUAL(states.size(),2u);
        const auto count=states.size();
        planner.solve(ob::plannerAlwaysTerminatingCondition());
        BOOST_CHECK_EQUAL(planner.getGraphStates().size(),count);
        planner.clearQuery();
        BOOST_CHECK_EQUAL(planner.getConnectionScoutReusedForwardStates(),0u);
        BOOST_CHECK_EQUAL(planner.getConnectionScoutReusedReverseStates(),0u);
        BOOST_CHECK_EQUAL(planner.getConnectionScoutReuse(),reuse);
    }
}

BOOST_AUTO_TEST_CASE(ScoutEdgesSurviveNeighborhoodChangesAndCertificatesRemainDirectional)
{
    Problem p; ob::Cost cost(std::numeric_limits<double>::infinity());
    abc::RandomGeometricGraph graph(p.si,cost);
    ob::PlannerInputStates input; input.use(p.problem); graph.setup(p.problem,&input);
    auto a=graph.registerScoutState(p.state(.1,.05)->raw());
    auto b=graph.registerScoutState(p.state(.9,.05)->raw());
    graph.registerScoutEdge(a,b);
    BOOST_CHECK(a->isWhitelisted(b));
    BOOST_CHECK(!b->isWhitelisted(a));
    graph.setUseKNearest(false); graph.setRadiusFactor(.001);
    graph.addStates(100,ob::plannerNonTerminatingCondition());
    for (const auto &pair : {std::make_pair(a,b), std::make_pair(b,a)})
    {
        const auto neighbors=graph.getNeighbors(pair.first);
        BOOST_CHECK(std::any_of(neighbors.begin(),neighbors.end(),[&pair](const auto &weak) {
            return weak.lock()==pair.second;
        }));
    }
    cost=ob::Cost(.9);
    graph.prune();
    const auto neighbors=graph.getNeighbors(a);
    BOOST_CHECK(std::none_of(neighbors.begin(),neighbors.end(),[&b](const auto &weak) {
        return weak.lock()==b;
    }));
}
BOOST_AUTO_TEST_CASE(CertifiedPathResumeAndReset)
{
    Problem p; og::ABCITCstar planner(p.si); planner.setConnectionScouts(false); planner.setProblemDefinition(p.problem);
    planner.setUseAdaptiveBatchSize(false); planner.setBatchSize(40); planner.setup(); planner.setLocalSeed(17);
    BOOST_REQUIRE(planner.solve(ob::timedPlannerTerminationCondition(1.0))==ob::PlannerStatus::EXACT_SOLUTION);
    BOOST_REQUIRE(p.problem->getSolutionPath()); BOOST_CHECK(p.problem->getSolutionPath()->check());
    BOOST_CHECK_GT(planner.getABCStatistics().batches,1u);
    BOOST_CHECK_GT(planner.getABCStatistics().guided,0u);
    const auto cost=planner.bestCost().value();
    planner.solve(ob::timedPlannerTerminationCondition(.02)); BOOST_CHECK_LE(planner.bestCost().value(),cost);
    planner.clear(); BOOST_CHECK_EQUAL(planner.getABCStatistics().batches,0u);
    BOOST_CHECK_EQUAL(planner.getBatchSize(),40u);
}
BOOST_AUTO_TEST_CASE(DisabledMatchesFITSamplingAndHasNoRegionManager)
{
    Problem p; ob::Cost cost(std::numeric_limits<double>::infinity());
    abc::RandomGeometricGraph guided(p.si,cost); og::fitstar::RandomGeometricGraph original(p.si,cost);
    guided.setABCEnabled(false);
    ob::PlannerInputStates a,b; a.use(p.problem); b.use(p.problem);
    guided.setup(p.problem,&a); original.setup(p.problem,&b); guided.setLocalSeed(91); original.setLocalSeed(91);
    BOOST_REQUIRE(guided.addStates(31,ob::plannerNonTerminatingCondition()));
    BOOST_REQUIRE(original.addStates(31,ob::plannerNonTerminatingCondition()));
    BOOST_CHECK(!guided.getABCSampler());
    auto gs=guided.getStates(); auto os=original.getStates();
    BOOST_REQUIRE_EQUAL(gs.size(),os.size());
    for(const auto &s:gs)
    {
        double best=1e10; for(const auto &t:os) best=std::min(best,p.si->distance(s->raw(),t->raw()));
        BOOST_CHECK_SMALL(best,1e-12);
    }
    BOOST_CHECK_EQUAL(guided.getNumberOfSampledStates(),original.getNumberOfSampledStates());
}
BOOST_AUTO_TEST_CASE(BudgetsPendingAndManifoldIndependentAttribution)
{
    Problem p; abc::ABCOptions options; options.abandonLimit=2;
    abc::ABCSampler module(p.si,options,p.problem->getOptimizationObjective()); module.setSeed(9);
    auto a=p.state(.1,.2),b=p.state(.9,.9); a->setCurrentCostToCome(ob::Cost(.1)); b->setCurrentCostToCome(ob::Cost(.9));
    module.begin(11,{a,b},false);
    BOOST_CHECK_EQUAL(module.regions().size(),0u);
    for(unsigned int i=0;i<11;++i) BOOST_CHECK_EQUAL(module.ticket(i).region,-1);
    module.begin(11,{a,b},false);
    std::size_t base=0; std::vector<std::shared_ptr<abc::State>> held;
    for(unsigned int i=0;i<11;++i)
    {
        auto ticket=module.ticket(i); if(ticket.region<0) {++base; continue;}
        auto s=p.state(.1,.21+i*.001); module.inserted(ticket,s,true); held.push_back(s);
    }
    BOOST_CHECK_GE(base,5u);
    BOOST_CHECK_EQUAL(module.statistics().requested,module.statistics().baseBudget+module.statistics().guidedBudget);
    BOOST_CHECK_GT(module.statistics().pending,0u);
    const auto pending=module.statistics().pending;
    for(unsigned int n=0;n<5;++n) module.begin(1,{a,b},false);
    BOOST_CHECK_EQUAL(module.statistics().pending,pending); // No opportunity is never a failure.
    BOOST_CHECK_EQUAL(module.statistics().abandoned,0u);
    BOOST_REQUIRE(!held.empty());
    module.edge(a,held.front(),true,true); held.front()->setCurrentCostToCome(ob::Cost(.2));
    module.begin(2,{a,b},false);
    BOOST_CHECK_EQUAL(module.statistics().pending,pending-1);
    BOOST_CHECK_EQUAL(module.statistics().evaluated,1u);
    BOOST_CHECK_GT(module.statistics().validEdges,0u);
    BOOST_CHECK_GT(module.regions()[module.origins().at(held.front()->getId()).region].quality,0.);
}
BOOST_AUTO_TEST_CASE(LocalRejectionFallsBackWithinOriginalBudgetAndInformedDomain)
{
    Problem p; ob::Cost cost(std::numeric_limits<double>::infinity()); abc::RandomGeometricGraph graph(p.si,cost);
    abc::ABCOptions options; options.localAttempts=1; graph.setABCOptions(options);
    ob::PlannerInputStates input; input.use(p.problem); graph.setup(p.problem,&input); graph.setLocalSeed(91);
    BOOST_REQUIRE(graph.addStates(20,ob::plannerNonTerminatingCondition()));
    BOOST_CHECK_EQUAL(graph.getABCStatistics().base,20u);
    for(const auto &s:graph.getStates()) if(s->raw()->as<ob::RealVectorStateSpace::StateType>()->values[0]<.43)
        s->setCurrentCostToCome(ob::Cost(.2));
    cost=ob::Cost(1.4);
    BOOST_REQUIRE(graph.addStates(20,ob::plannerNonTerminatingCondition()));
    const auto &stats=graph.getABCStatistics();
    BOOST_CHECK_EQUAL(stats.base+stats.guided,40u);
    BOOST_CHECK_EQUAL(stats.requested,40u);
    BOOST_CHECK_LE(stats.guidedBudget,12u);
    BOOST_CHECK_LE(stats.localRejected,stats.guidedBudget);
    for(const auto &s:graph.getStates())
    {
        BOOST_CHECK(p.si->isValid(s->raw()));
        const auto lower=p.si->distance(s->raw(),graph.getStartStates().front()->raw())+
            p.si->distance(s->raw(),graph.getGoalStates().front()->raw());
        BOOST_CHECK_LE(lower,1.4+1e-12);
    }
    graph.clearQuery(); BOOST_CHECK(!graph.getABCSampler());
}
BOOST_AUTO_TEST_CASE(ResumesPartialBatchesFromShortIntervals)
{
    Problem p; og::ABCITCstar planner(p.si); planner.setConnectionScouts(false); planner.setProblemDefinition(p.problem);
    planner.setUseAdaptiveBatchSize(false); planner.setBatchSize(20); planner.setup(); planner.setLocalSeed(17);
    for(unsigned int frame=0;frame<4000 && planner.getABCStatistics().batches<3;++frame)
    { ob::IterationTerminationCondition step(1); planner.solve(step); }
    BOOST_CHECK_GE(planner.getABCStatistics().batches,2u);
    BOOST_CHECK_GE(planner.getABCStatistics().base+planner.getABCStatistics().guided,40u);
    BOOST_CHECK_GT(planner.getABCStatistics().guided,0u);
    BOOST_TEST_MESSAGE("Planning intervals: batches=" << planner.getABCStatistics().batches
                       << ", base=" << planner.getABCStatistics().base
                       << ", guided=" << planner.getABCStatistics().guided);
    auto attempts=planner.getABCStatistics().attempts;
    planner.solve(ob::plannerAlwaysTerminatingCondition());
    BOOST_CHECK_EQUAL(planner.getABCStatistics().attempts,attempts);
}
BOOST_AUTO_TEST_CASE(CompoundSO2AndQuaternionUseFrameworkGeometry)
{
    for(bool three : {false,true})
    {
        ob::StateSpacePtr space;
        ob::RealVectorBounds bounds(three?3:2); bounds.setLow(-1); bounds.setHigh(1);
        if(three) {auto s=std::make_shared<ob::SE3StateSpace>(); s->setBounds(bounds); space=s;}
        else {auto s=std::make_shared<ob::SE2StateSpace>(); s->setBounds(bounds); space=s;}
        auto si=std::make_shared<ob::SpaceInformation>(space); si->setStateValidityChecker([](const ob::State*){return true;});si->setup();
        auto objective=std::make_shared<ob::PathLengthOptimizationObjective>(si);
        abc::ABCSampler module(si,abc::ABCOptions{},objective);module.setSeed(123);
        auto sampler=space->allocStateSampler();sampler->setLocalSeed(123);
        std::vector<std::shared_ptr<abc::State>> states;
        for(unsigned int i=0;i<30;++i) {auto s=std::make_shared<abc::State>(si,objective);sampler->sampleUniform(s->raw());s->setCurrentCostToCome(ob::Cost(1.));states.push_back(s);}
        module.begin(20,states,false);module.begin(20,states,false);
        bool tried=false;
        for(unsigned int i=0;i<20;++i)
        {
            auto t=module.ticket(i);if(t.region<0)continue;tried=true;
            auto s=std::make_shared<abc::State>(si,objective);
            BOOST_CHECK(module.propose(t,s,[]{return false;},[](const auto&){return true;},[](const auto&){return false;}));
            BOOST_CHECK(si->satisfiesBounds(s->raw()));
        }
        BOOST_CHECK(tried);
    }
}
BOOST_AUTO_TEST_CASE(ValidationAndAdaptiveDefault)
{
    Problem p; og::ABCITCstar planner(p.si); BOOST_CHECK(planner.getUseAdaptiveBatchSize());
    abc::ABCOptions o; o.epsilon=0; BOOST_CHECK_THROW(planner.setABCOptions(o),ompl::Exception);
    o=abc::ABCOptions{};o.radius=std::numeric_limits<double>::quiet_NaN();BOOST_CHECK_THROW(o.validate(),ompl::Exception);
    o=abc::ABCOptions{};o.regionCap=0;BOOST_CHECK_THROW(o.validate(),ompl::Exception);
    o=abc::ABCOptions{};o.failureWeight=-1;BOOST_CHECK_THROW(o.validate(),ompl::Exception);
}
BOOST_AUTO_TEST_CASE(CandidateNeedsEqualEvaluatedTrialsAndRealContribution)
{
    Problem p; abc::ABCOptions options; options.maxRegions=2;options.trialBudget=1;
    abc::ABCSampler module(p.si,options,p.problem->getOptimizationObjective());module.setSeed(9);
    auto a=p.state(.1,.2),b=p.state(.9,.9);a->setCurrentCostToCome(ob::Cost(.1));b->setCurrentCostToCome(ob::Cost(.9));
    module.begin(100,{a,b},false);module.begin(100,{a,b},false);
    BOOST_REQUIRE(module.regions().at(0).candidate);
    auto candidate=module.regions()[0].candidate;
    auto oldMu=module.regions()[0].mu;
    std::shared_ptr<abc::State> oldSample,newSample;
    for(unsigned int i=0;i<100;++i)
    {
        auto t=module.ticket(i);
        if(t.region!=0 || !t.employed) continue;
        auto sample=p.state(.1,.22+(t.candidate?.01:0));
        module.inserted(t,sample,true);
        if(t.candidate) newSample=sample; else oldSample=sample;
    }
    BOOST_REQUIRE(oldSample);BOOST_REQUIRE(newSample);
    module.edge(a,newSample,true,true);newSample->setCurrentCostToCome(ob::Cost(.2));
    module.begin(2,{a,b},false);
    BOOST_CHECK_EQUAL(module.statistics().migrations,0u); // Candidate alone cannot win.
    BOOST_CHECK_EQUAL(module.regions()[0].mu,oldMu);
    module.edge(a,oldSample,false,true);
    module.begin(2,{a,b},false);
    BOOST_CHECK_EQUAL(module.statistics().migrations,1u);
    BOOST_CHECK_EQUAL(module.regions()[0].mu,candidate);
    // Sampler migration cannot modify the graph state from which the center was cloned.
    BOOST_CHECK_CLOSE(a->raw()->as<ob::RealVectorStateSpace::StateType>()->values[0],.1,1e-9);
}
BOOST_AUTO_TEST_CASE(ScoutsCountEvaluatedWorkAndIsolateOldLife)
{
    Problem p;abc::ABCOptions options;options.maxRegions=2;options.abandonLimit=1;
    abc::ABCSampler module(p.si,options,p.problem->getOptimizationObjective());module.setSeed(9);
    auto a=p.state(.1,.2),b=p.state(.9,.9);a->setCurrentCostToCome(ob::Cost(.1));b->setCurrentCostToCome(ob::Cost(.9));
    module.begin(10,{a,b},false);module.begin(10,{a,b},false);
    abc::ABCSampler::Ticket t{0,false,false};
    auto failed=p.state(.11,.2),waiting=p.state(.12,.2),discovery=p.state(.5,.95);
    module.inserted(t,failed,true);module.inserted(t,waiting,true);
    module.inserted(abc::ABCSampler::Ticket{},discovery,false);
    const auto life=module.regions()[0].life;
    module.edge(a,failed,false,true);
    module.begin(1,{a,b},false);
    BOOST_CHECK_EQUAL(module.statistics().abandoned,1u);
    BOOST_CHECK_EQUAL(module.regions()[0].life,life+1);
    BOOST_CHECK_EQUAL(module.regions()[0].pending,0u);
    const auto connections=module.regions()[0].connections;
    // A late contribution from an abandoned generation cannot update its replacement.
    module.edge(a,waiting,true,true);waiting->setCurrentCostToCome(ob::Cost(.2));
    module.begin(1,{a,b},false);
    BOOST_CHECK_EQUAL(module.regions()[0].connections,connections);
    BOOST_CHECK_SMALL(module.regions()[0].quality,1e-12);
    BOOST_CHECK_EQUAL(module.statistics().pending,0u);
}

BOOST_AUTO_TEST_CASE(AdaptiveAreaBelongsToEachQueryAndHandlesStraightPaths)
{
    using namespace og::fitstar;
    unsigned int batch=199;
    double area=0., minimum=0.;
    ob::Cost cost(2.);
    AdaptiveBatchSize first(LOG,cost,1.,batch,area,minimum,199,20,2,"test");
    first.adjustBatchSize(LOG);
    BOOST_CHECK_GT(area,0.);
    const auto initial=area;
    cost=ob::Cost(1.2);
    AdaptiveBatchSize next(LOG,cost,1.,batch,area,minimum,199,20,2,"test");
    const auto reduced=next.adjustBatchSize(LOG);
    BOOST_CHECK_EQUAL(area,initial);
    BOOST_CHECK_LE(reduced,199u);
    BOOST_CHECK_GE(reduced,20u);
    double otherArea=0.;
    cost=ob::Cost(4.);
    AdaptiveBatchSize other(LOG,cost,1.,batch,otherArea,minimum,199,20,2,"other");
    other.adjustBatchSize(LOG);
    BOOST_CHECK_GT(otherArea,area);
    double straightArea=0.;
    cost=ob::Cost(1.);
    AdaptiveBatchSize straight(LOG,cost,1.,batch,straightArea,minimum,199,20,2,"straight");
    const auto straightBatch=straight.adjustBatchSize(LOG);
    BOOST_CHECK_GE(straightBatch,20u);
    BOOST_CHECK_LE(straightBatch,199u);
}

BOOST_AUTO_TEST_CASE(SuccessFirstCapsRejectedProposalsAndRestoresPostSolutionBudget)
{
    Problem p; abc::ABCOptions options; options.successFirst=true;
    abc::ABCSampler module(p.si,options,p.problem->getOptimizationObjective());
    module.setSeed(19);
    auto a=p.state(.1,.2), b=p.state(.9,.9);
    a->setCurrentCostToCome(ob::Cost(.1)); b->setCurrentCostToCome(ob::Cost(.9));
    module.begin(100,{a,b},false);
    module.begin(100,{a,b},false);
    unsigned int base=0;
    for(unsigned int i=0;i<100;++i) if(module.ticket(i).region<0) ++base;
    BOOST_CHECK_GE(base,80u);
    auto candidate=p.state(.1,.2);
    abc::ABCSampler::Ticket ticket{0,false,false};
    const auto attempts=module.statistics().attempts;
    for(unsigned int i=0;i<100;++i)
        BOOST_CHECK(!module.propose(ticket,candidate,[]{return false;},
                                   [](const auto&){return true;},[](const auto&){return true;}));
    BOOST_CHECK_LE(module.statistics().attempts-attempts,100u);
    BOOST_CHECK_GT(module.statistics().budgetExhausted,0u);
    module.begin(100,{a,b},true);
    base=0;
    for(unsigned int i=0;i<100;++i) if(module.ticket(i).region<0) ++base;
    BOOST_CHECK_GE(base,40u); // Region caps may return unallocated local slots to the base sampler.
    BOOST_CHECK_LT(base,80u);
}

BOOST_AUTO_TEST_CASE(SuccessFirstSmallBatchesResumeAndReset)
{
    Problem p; og::ABCITCstar planner(p.si); planner.setConnectionScouts(false);
    p.si->setStateValidityChecker([](const ob::State *s){
        const double x=s->as<ob::RealVectorStateSpace::StateType>()->values[0];
        return x<=.43 || x>=.57;
    });
    auto options=planner.getABCOptions(); options.successFirst=true;
    planner.setABCOptions(options); planner.setUseAdaptiveBatchSize(false);
    planner.setProblemDefinition(p.problem); planner.setup(); planner.setLocalSeed(17);
    // Pause inside the first 64-state batch, then resume one sampler step at a time.
    for(unsigned int i=0;i<10000 && planner.getABCStatistics().batches<2;++i)
    { ob::IterationTerminationCondition step(1); planner.solve(step); }
    BOOST_REQUIRE_GE(planner.getABCStatistics().batches,2u);
    BOOST_CHECK_EQUAL(planner.getABCStatistics().requested,192u);
    BOOST_CHECK_GE(planner.getABCStatistics().base+planner.getABCStatistics().guided,64u);
    BOOST_CHECK_EQUAL(planner.getBatchSize(),199u);
    planner.clear();
    planner.setup(); planner.setLocalSeed(18);
    for(unsigned int i=0;i<10000 && planner.getABCStatistics().batches==0;++i)
    { ob::IterationTerminationCondition step(1); planner.solve(step); }
    BOOST_CHECK_EQUAL(planner.getABCStatistics().requested,64u);
    planner.clear();
    p.si->setStateValidityChecker([](const ob::State *s){
        const auto *v=s->as<ob::RealVectorStateSpace::StateType>()->values;
        return !(v[0]>.43 && v[0]<.57 && v[1]>.15 && v[1]<.85);
    });
    BOOST_REQUIRE(planner.solve(ob::timedPlannerTerminationCondition(.5))==ob::PlannerStatus::EXACT_SOLUTION);
    BOOST_CHECK(p.problem->getSolutionPath()->check());
}

BOOST_AUTO_TEST_CASE(ABCITCDefaults)
{
    Problem p; 
    og::ABCITCstar hybrid(p.si);
    BOOST_CHECK(hybrid.getSuccessFirst()); BOOST_CHECK(hybrid.getEndpointScouts());
    BOOST_CHECK(hybrid.getDifferentialScouts()); BOOST_CHECK(hybrid.getCoordinateScouts());
    BOOST_CHECK(hybrid.getConnectionScouts());
    BOOST_CHECK_EQUAL(hybrid.getInitialNumberOfSparseCollisionChecks(),31u);
}

BOOST_AUTO_TEST_CASE(EndpointScoutsParticipateBeforeFirstSearchWithoutCertifyingReachability)
{
    Problem p; ob::Cost cost(std::numeric_limits<double>::infinity());
    abc::RandomGeometricGraph graph(p.si,cost);
    abc::ABCOptions options; options.successFirst=true; options.endpointScouts=true;
    graph.setABCOptions(options);
    ob::PlannerInputStates input; input.use(p.problem);
    graph.setup(p.problem,&input); graph.setLocalSeed(91);
    BOOST_REQUIRE(graph.addStates(64,ob::plannerNonTerminatingCondition()));
    const auto &stats=graph.getABCStatistics();
    BOOST_CHECK_EQUAL(stats.base+stats.guided,64u);
    BOOST_CHECK_GE(stats.base,52u);
    BOOST_CHECK_GT(stats.guided,0u);
    BOOST_CHECK(!std::isfinite(cost.value()));
    BOOST_CHECK(!std::isfinite(graph.getGoalStates().front()->getCurrentCostToCome().value()));
    for(const auto &s:graph.getStates()) BOOST_CHECK(p.si->isValid(s->raw()));
}

BOOST_AUTO_TEST_CASE(DefaultLocalRandomnessVariesAndExplicitLocalSeedsAreRespected)
{
    Problem p; ob::Cost cost(std::numeric_limits<double>::infinity());
    abc::RandomGeometricGraph a(p.si,cost),b(p.si,cost),explicitSeed(p.si,cost);
    ob::PlannerInputStates ai,bi,ei; ai.use(p.problem);bi.use(p.problem);ei.use(p.problem);
    a.setup(p.problem,&ai);b.setup(p.problem,&bi);explicitSeed.setup(p.problem,&ei);
    explicitSeed.setLocalSeed(193);
    BOOST_REQUIRE(a.addStates(8,ob::plannerNonTerminatingCondition()));
    BOOST_REQUIRE(b.addStates(8,ob::plannerNonTerminatingCondition()));
    BOOST_REQUIRE(explicitSeed.addStates(8,ob::plannerNonTerminatingCondition()));
    BOOST_CHECK_NE(a.getABCSampler()->getSeed(),b.getABCSampler()->getSeed());
    BOOST_CHECK_EQUAL(explicitSeed.getABCSampler()->getSeed(),193u);
    a.setLocalSeed(194);
    BOOST_CHECK_EQUAL(a.getABCSampler()->getSeed(),194u);
}

BOOST_AUTO_TEST_CASE(DifferentialEndpointProposalsRemainValidAndDoNotCertifyAPath)
{
    Problem p; ob::Cost cost(std::numeric_limits<double>::infinity());
    abc::RandomGeometricGraph graph(p.si,cost);
    abc::ABCOptions options; options.successFirst=true; options.endpointScouts=true; options.differentialScouts=true;
    graph.setABCOptions(options);
    ob::PlannerInputStates input; input.use(p.problem);graph.setup(p.problem,&input);graph.setLocalSeed(91);
    BOOST_REQUIRE(graph.addStates(128,ob::plannerNonTerminatingCondition()));
    bool differential=false;
    for(const auto &s:graph.getStates())
    {
        BOOST_CHECK(p.si->isValid(s->raw()));
        auto found=graph.getABCSampler()->origins().find(s->getId());
        if(found!=graph.getABCSampler()->origins().end() && found->second.region>=0 &&
           std::abs(s->raw()->as<ob::RealVectorStateSpace::StateType>()->values[1]-.5)<1e-12)
            differential=true;
    }
    BOOST_CHECK(differential);
    BOOST_CHECK(!std::isfinite(cost.value()));
    BOOST_CHECK(!std::isfinite(graph.getGoalStates().front()->getCurrentCostToCome().value()));
}

BOOST_AUTO_TEST_CASE(CoordinateScoutMixturePreservesOtherCoordinatesWithoutCertifyingReachability)
{
    Problem p; ob::ScopedState<> goal(p.space);goal[0]=.9;goal[1]=.9;p.problem->setGoalState(goal.get());
    ob::Cost cost(std::numeric_limits<double>::infinity());abc::RandomGeometricGraph graph(p.si,cost);
    abc::ABCOptions options;options.successFirst=true;options.endpointScouts=true;
    options.differentialScouts=true;options.coordinateScouts=true;graph.setABCOptions(options);
    ob::PlannerInputStates input;input.use(p.problem);graph.setup(p.problem,&input);graph.setLocalSeed(91);
    BOOST_REQUIRE(graph.addStates(256,ob::plannerNonTerminatingCondition()));
    bool coordinate=false;
    for(const auto &entry:graph.getABCSampler()->origins())
    {
        if(entry.second.region<0) continue;
        auto state=entry.second.state.lock();BOOST_REQUIRE(state);
        const auto *v=state->raw()->as<ob::RealVectorStateSpace::StateType>()->values;
        const auto *mu=graph.getABCSampler()->regions().at(entry.second.region).mu->raw()->as<ob::RealVectorStateSpace::StateType>()->values;
        const bool x=std::abs(v[0]-mu[0])>1e-12,y=std::abs(v[1]-mu[1])>1e-12;
        if(x!=y) coordinate=true;
        BOOST_CHECK(p.si->isValid(state->raw()));
    }
    BOOST_CHECK(coordinate);BOOST_CHECK(!std::isfinite(cost.value()));
    BOOST_CHECK(!std::isfinite(graph.getGoalStates().front()->getCurrentCostToCome().value()));
}

BOOST_AUTO_TEST_CASE(InterpolationScoutsRespectPeriodicSpaceAndDoNotCertifyAPath)
{
    auto space=std::make_shared<ob::SE2StateSpace>();
    ob::RealVectorBounds bounds(2);bounds.setLow(0);bounds.setHigh(1);space->setBounds(bounds);
    auto si=std::make_shared<ob::SpaceInformation>(space);
    si->setStateValidityChecker([](const ob::State *s){
        auto *v=s->as<ob::SE2StateSpace::StateType>();
        return !(v->getX()>.43 && v->getX()<.57 && v->getY()>.15 && v->getY()<.85);
    });
    si->setup();
    auto problem=std::make_shared<ob::ProblemDefinition>(si);
    ob::ScopedState<ob::SE2StateSpace> start(space),goal(space);
    start->setXY(.1,.5);start->setYaw(3.10);
    goal->setXY(.9,.5);goal->setYaw(-3.10);
    problem->setStartAndGoalStates(start,goal);
    problem->setOptimizationObjective(std::make_shared<ob::PathLengthOptimizationObjective>(si));
    ob::Cost cost(std::numeric_limits<double>::infinity());
    abc::RandomGeometricGraph graph(si,cost);
    abc::ABCOptions options;options.successFirst=true;options.endpointScouts=true;
    options.interpolationScouts=true;options.differentialScouts=false;
    graph.setABCOptions(options);
    ob::PlannerInputStates input;input.use(problem);graph.setup(problem,&input);graph.setLocalSeed(91);
    BOOST_REQUIRE(graph.addStates(256,ob::plannerNonTerminatingCondition()));
    BOOST_CHECK_GT(graph.getABCStatistics().interpolationProposals,0u);
    bool periodicProposal=false;
    for(const auto &entry:graph.getABCSampler()->origins())
    {
        if(entry.second.region<0) continue;
        auto state=entry.second.state.lock();BOOST_REQUIRE(state);
        BOOST_CHECK(si->satisfiesBounds(state->raw()));BOOST_CHECK(si->isValid(state->raw()));
        auto *v=state->raw()->as<ob::SE2StateSpace::StateType>();
        if(std::abs(v->getY()-.5)<1e-12 && std::abs(v->getYaw())>3.09)
            periodicProposal=true;
    }
    BOOST_CHECK(periodicProposal);
    BOOST_CHECK(!std::isfinite(cost.value()));
    BOOST_CHECK(!std::isfinite(graph.getGoalStates().front()->getCurrentCostToCome().value()));
}

BOOST_AUTO_TEST_CASE(ConnectionScoutsImportCertifiedPathAndContinueABCOptimization)
{
    Problem p;
    // Seed the separately allocated connection sampler as well as ABC sampling.
    p.space->setStateSamplerAllocator([](const ob::StateSpace *space) {
        auto sampler = std::make_shared<ob::RealVectorStateSampler>(space);
        sampler->setLocalSeed(123);
        return sampler;
    });
    og::ABCITCstar planner(p.si);planner.setProblemDefinition(p.problem);
    BOOST_CHECK(planner.getConnectionScouts());
    BOOST_CHECK_EQUAL(planner.getName(), "ABCITC*");
    BOOST_REQUIRE(planner.params().setParam("connection_scouts","1"));
    BOOST_REQUIRE(planner.params().setParam("connection_scout_time","0.15"));
    BOOST_REQUIRE(planner.params().setParam("connection_scout_range","0.08"));
    planner.setInitialNumberOfSparseCollisionChecks(1);planner.setup();planner.setLocalSeed(123);
    BOOST_REQUIRE(planner.solve(ob::timedPlannerTerminationCondition(.4))==ob::PlannerStatus::EXACT_SOLUTION);
    BOOST_CHECK_GT(planner.getConnectionScoutPathStates(),1u);
    BOOST_CHECK_GT(planner.getConnectionScoutExtensions(),0u);
    BOOST_CHECK(p.problem->getSolutionPath()->check());
    BOOST_CHECK_GT(planner.getABCStatistics().batches,0u);
    const auto incumbent=planner.bestCost().value();
    const auto attempts=planner.getConnectionScoutAttempts();
    p.problem->clearSolutionPaths();
    BOOST_REQUIRE(planner.solve(ob::timedPlannerTerminationCondition(.02))==ob::PlannerStatus::EXACT_SOLUTION);
    BOOST_CHECK_LE(planner.bestCost().value(),incumbent);
    BOOST_CHECK_EQUAL(planner.getConnectionScoutAttempts(),attempts);
    BOOST_CHECK(p.problem->getSolutionPath()->check());
    planner.clear();
    BOOST_CHECK_EQUAL(planner.getConnectionScoutAttempts(),0u);
    BOOST_CHECK_EQUAL(planner.getConnectionScoutPathStates(),0u);
    BOOST_CHECK(planner.getConnectionScouts());
}

BOOST_AUTO_TEST_CASE(ConnectionScoutsRespectTerminationAndCannotCrossAnImpassableWall)
{
    Problem p;
    p.si->setStateValidityChecker([](const ob::State *s){
        const auto *v=s->as<ob::RealVectorStateSpace::StateType>()->values;
        return v[0]<.43 || v[0]>.57;
    });
    og::ABCITCstar planner(p.si);planner.setProblemDefinition(p.problem);
    planner.setConnectionScouts(true);planner.setConnectionScoutTime(1.);
    planner.setup();
    planner.solve(ob::plannerAlwaysTerminatingCondition());
    BOOST_CHECK_EQUAL(planner.getConnectionScoutAttempts(),0u);
    BOOST_CHECK(!p.problem->hasExactSolution());
    planner.clear();planner.setup();
    BOOST_CHECK(planner.solve(ob::timedPlannerTerminationCondition(.025))!=ob::PlannerStatus::EXACT_SOLUTION);
    BOOST_CHECK_GT(planner.getConnectionScoutAttempts(),0u);
    BOOST_CHECK_EQUAL(planner.getConnectionScoutPathStates(),0u);
    BOOST_CHECK(!p.problem->hasExactSolution());
    BOOST_CHECK_THROW(planner.setConnectionScoutRange(0.),ompl::Exception);
    BOOST_CHECK_THROW(planner.setConnectionScoutTime(-1.),ompl::Exception);
}

BOOST_AUTO_TEST_CASE(ConnectionScoutsResumeOneExtensionPerVisualizationFrame)
{
    Problem p;
    p.si->setStateValidityChecker([](const ob::State *) { return true; });
    og::ABCITCstar planner(p.si);
    planner.setProblemDefinition(p.problem);
    planner.setConnectionScoutSingleStep(true);
    planner.setConnectionScoutTime(1.);
    planner.setConnectionScoutRange(.03);
    planner.setup();
    bool sawActive=false, sawBothTrees=false;
    for(unsigned int frame=0;frame<2000 && !p.problem->hasExactSolution();++frame)
    {
        const auto before=planner.getConnectionScoutAttempts();
        ob::IterationTerminationCondition termination(1u);
        planner.solve(termination);
        BOOST_CHECK_LE(planner.getConnectionScoutAttempts()-before,1u);
        sawActive=sawActive || planner.isConnectionScoutActive();
        sawBothTrees=sawBothTrees || (!planner.getConnectionScoutForwardTree().empty() &&
                                     !planner.getConnectionScoutReverseTree().empty());
    }
    BOOST_CHECK(sawActive);
    BOOST_CHECK(sawBothTrees);
    BOOST_REQUIRE(p.problem->hasExactSolution());
    BOOST_CHECK(!planner.isConnectionScoutActive());
    BOOST_CHECK_GT(planner.getConnectionScoutPathStates(),1u);
    auto path=std::dynamic_pointer_cast<og::PathGeometric>(p.problem->getSolutionPath());
    BOOST_REQUIRE(path);
    BOOST_CHECK(path->check());
    const auto attempts=planner.getConnectionScoutAttempts();
    planner.solve(ob::timedPlannerTerminationCondition(.02));
    BOOST_CHECK_EQUAL(planner.getConnectionScoutAttempts(),attempts);
    BOOST_CHECK_GT(planner.getABCStatistics().batches,0u);
    planner.clear();
    BOOST_CHECK(planner.getConnectionScoutForwardTree().empty());
    BOOST_CHECK(planner.getConnectionScoutReverseTree().empty());
    BOOST_CHECK(!planner.getConnectionScoutLastEdge().source);
    BOOST_CHECK(!planner.isConnectionScoutActive());
    BOOST_CHECK_EQUAL(planner.getConnectionScoutAttempts(),0u);
}

BOOST_AUTO_TEST_CASE(ConnectionScoutFramesRespectBlockedMotionsAndQueryReset)
{
    Problem p;
    p.si->setStateValidityChecker([](const ob::State *s) {
        const auto x=s->as<ob::RealVectorStateSpace::StateType>()->values[0];
        return x<.43 || x>.57;
    });
    og::ABCITCstar planner(p.si);
    planner.setProblemDefinition(p.problem);
    planner.setConnectionScoutSingleStep(true);
    planner.setConnectionScoutTime(1.);
    planner.setup();
    for(unsigned int frame=0;frame<100;++frame)
    {
        ob::IterationTerminationCondition termination(1u);
        planner.solve(termination);
    }
    BOOST_CHECK_GT(planner.getConnectionScoutAttempts(),0u);
    BOOST_CHECK(!p.problem->hasExactSolution());
    for(const auto &edge:planner.getConnectionScoutForwardTree())
        BOOST_CHECK(p.si->checkMotion(edge.source->raw(),edge.target->raw()));
    for(const auto &edge:planner.getConnectionScoutReverseTree())
        BOOST_CHECK(p.si->checkMotion(edge.target->raw(),edge.source->raw()));
    planner.clearQuery();
    BOOST_CHECK(planner.getConnectionScoutForwardTree().empty());
    BOOST_CHECK(planner.getConnectionScoutReverseTree().empty());
    BOOST_CHECK_EQUAL(planner.getConnectionScoutAttempts(),0u);
    BOOST_CHECK(!planner.isConnectionScoutActive());
}
