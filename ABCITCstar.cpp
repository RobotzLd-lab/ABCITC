/*********************************************************************
 * Software License Agreement (BSD License)
 *
 *  Copyright (c) 2023, Technical University of Munich
 *  All rights reserved.
 *
 *  Redistribution and use in source and binary forms, with or without
 *  modification, are permitted provided that the following conditions
 *  are met:
 *
 *   * Redistributions of source code must retain the above copyright
 *     notice, this list of conditions and the following disclaimer.
 *   * Redistributions in binary form must reproduce the above
 *     copyright notice, this list of conditions and the following
 *     disclaimer in the documentation and/or other materials provided
 *     with the distribution.
 *   * Neither the name of the University of Munich nor the names of its
 *     contributors may be used to endorse or promote products derived
 *     from this software without specific prior written permission.
 *
 *  THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
 *  "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
 *  LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS
 *  FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
 *  COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT,
 *  INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING,
 *  BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
 *  LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 *  CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
 *  LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN
 *  ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
 *  POSSIBILITY OF SUCH DAMAGE.
 *********************************************************************/

// Authors: Marlin Strub, Liding Zhang, Xu Liang

#include "ompl/geometric/planners/informedtrees/ABCITCstar.h"
#include "ompl/base/goals/GoalSampleableRegion.h"
#include <algorithm>
#include <chrono>
#include <memory>
#include <unordered_map>
#include <unordered_set>

using namespace ompl::geometric::abcitcstar;

namespace ompl
{
    namespace geometric
    {
        struct ABCITCstar::ConnectionScoutState
        {
            struct Node
            {
                std::shared_ptr<State> state;
                Node *parent;
                unsigned int failed{0};
                bool fromStart{true};
            };
            using Tree = ompl::NearestNeighborsGNATNoThreadSafety<Node *>;
            std::vector<std::unique_ptr<Node>> nodes;
            Tree forward, reverse;
            base::StateSamplerPtr sampler;
            std::shared_ptr<State> random;
            Node *connectionTarget{nullptr};
            bool fromStart{true};
            unsigned int connectionSteps{0};
            double elapsed{0.};
        };

        ABCITCstar::ABCITCstar(const base::SpaceInformationPtr &spaceInfo) : ABCITCSearch(spaceInfo)
        {
            setName("ABCITC*");
            declareParam<bool>("connection_scouts",this,&ABCITCstar::setConnectionScouts,
                               &ABCITCstar::getConnectionScouts,"0,1");
            declareParam<double>("connection_scout_time",this,&ABCITCstar::setConnectionScoutTime,
                                 &ABCITCstar::getConnectionScoutTime,"0.:0.1:100.");
            declareParam<double>("connection_scout_range",this,&ABCITCstar::setConnectionScoutRange,
                                 &ABCITCstar::getConnectionScoutRange,"0.001:0.001:1.");
            declareParam<bool>("connection_scout_reuse",this,&ABCITCstar::setConnectionScoutReuse,
                               &ABCITCstar::getConnectionScoutReuse,"0,1");
            declareParam<unsigned int>("connection_scout_reuse_limit",this,&ABCITCstar::setConnectionScoutReuseLimit,
                                       &ABCITCstar::getConnectionScoutReuseLimit,"0:1:10000");
        }

        base::PlannerStatus ABCITCstar::solve(const base::PlannerTerminationCondition &terminationCondition)
        {
            auto status = ensureSetup();
            if (status == base::PlannerStatus::ABORT)
                return status;
            status = ensureStartAndGoalStates(terminationCondition);
            if (status == base::PlannerStatus::INVALID_START || status == base::PlannerStatus::INVALID_GOAL)
                return status;
            if (connectionScouts_ && !connectionScoutsAttempted_ && !isMultiqueryEnabled_ &&
                !objective_->isFinite(solutionCost_))
            {
                runConnectionScouts(terminationCondition);
                if (connectionScoutSingleStep_)
                    return objective_->isFinite(solutionCost_) ? base::PlannerStatus::EXACT_SOLUTION :
                                                               base::PlannerStatus::TIMEOUT;
            }
            status = ABCITCSearch::solve(terminationCondition);
            const auto &samplingStats = graph_.getABCStatistics();
            if(connectionScouts_)
                OMPL_INFORM("%s: HYBRID_AUDIT attempts=%zu extensions=%zu path_states=%zu abc_batches=%zu "
                            "abc_base=%zu abc_guided=%zu iterations=%zu cost=%.8f",
                            name_.c_str(),connectionScoutAttempts_,connectionScoutExtensions_,connectionScoutPathStates_,
                            samplingStats.batches,samplingStats.base,samplingStats.guided,iteration_,solutionCost_.value());
            return status;
        }

        void ABCITCstar::clear()
        {
            ABCITCSearch::clear();
            connectionScoutState_.reset();
            scoutForwardEdges_.clear(); scoutReverseEdges_.clear(); scoutLastEdge_ = Edge();
            scoutLastEdgeValid_ = false;
            connectionScoutsAttempted_ = false;
            connectionScoutAttempts_ = connectionScoutExtensions_ = connectionScoutPathStates_ = 0;
            scoutReusedForward_ = scoutReusedReverse_ = 0;
        }

        void ABCITCstar::clearQuery()
        {
            const bool wasSetup = setup_;
            ABCITCSearch::clearQuery();
            if (wasSetup)
            {
                connectionScoutState_.reset();
                scoutForwardEdges_.clear(); scoutReverseEdges_.clear(); scoutLastEdge_ = Edge();
                scoutLastEdgeValid_ = false;
                connectionScoutsAttempted_ = false;
                connectionScoutAttempts_ = connectionScoutExtensions_ = connectionScoutPathStates_ = 0;
                scoutReusedForward_ = scoutReusedReverse_ = 0;
            }
        }

        void ABCITCstar::setConnectionScoutTime(double seconds)
        {
            if(!std::isfinite(seconds) || seconds<0.)
                throw ompl::Exception("ABCITC*: connection scout time must be finite and nonnegative");
            connectionScoutTime_=seconds;
        }

        void ABCITCstar::setConnectionScoutRange(double fraction)
        {
            if(!std::isfinite(fraction) || fraction<=0. || fraction>1.)
                throw ompl::Exception("ABCITC*: connection scout range must be in (0,1]");
            connectionScoutRange_=fraction;
        }

        void ABCITCstar::runConnectionScouts(const base::PlannerTerminationCondition &termination)
        {
            if(connectionScoutTime_<=0.) { connectionScoutsAttempted_=true; return; }
            // Single-step mode uses its explicit work quota instead of consuming
            // the check-count based termination condition inside one extension.
            if(termination) return;
            const auto started=std::chrono::steady_clock::now();
            if (!connectionScoutState_)
            {
                connectionScoutState_=std::make_shared<ConnectionScoutState>();
                auto &state=*connectionScoutState_;
                const auto metric=[this](const ConnectionScoutState::Node *a,const ConnectionScoutState::Node *b) {
                    return spaceInfo_->distance(a->state->raw(),b->state->raw());
                };
                state.forward.setDistanceFunction(metric); state.reverse.setDistanceFunction(metric);
                state.sampler=spaceInfo_->allocStateSampler();
                state.random=std::make_shared<State>(spaceInfo_,objective_);
                for(const auto &root:graph_.getStartStates())
                {
                    state.nodes.emplace_back(new ConnectionScoutState::Node{root,nullptr,0,true});
                    state.forward.add(state.nodes.back().get());
                }
                for(const auto &root:graph_.getGoalStates())
                {
                    state.nodes.emplace_back(new ConnectionScoutState::Node{root,nullptr,0,false});
                    state.reverse.add(state.nodes.back().get());
                }
            }
            auto &context=*connectionScoutState_;
            using Node=ConnectionScoutState::Node;
            using Tree=ConnectionScoutState::Tree;
            auto &forward=context.forward; auto &reverse=context.reverse;
            auto &fromStart=context.fromStart;
            const auto stop=[&]() {
                return (!connectionScoutSingleStep_ && static_cast<bool>(termination)) ||
                    context.elapsed+std::chrono::duration<double>(std::chrono::steady_clock::now()-started).count()
                        >=connectionScoutTime_;
            };
            const auto distance=[&](const Node *a,const Node *b) {
                return spaceInfo_->distance(a->state->raw(),b->state->raw());
            };
            const auto add=[&](Tree &tree,const std::shared_ptr<State> &state,Node *parent) {
                context.nodes.emplace_back(new Node{state,parent,0,parent->fromStart});
                auto *node=context.nodes.back().get();tree.add(node);return node;
            };
            if(!forward.size() || !reverse.size()) { connectionScoutsAttempted_=true; return; }
            const double range=connectionScoutRange_*spaceInfo_->getMaximumExtent();
            if(!std::isfinite(range) || range<=0.) { connectionScoutsAttempted_=true; return; }
            enum class Growth { Trapped,Advanced,Reached };
            const auto grow=[&](Tree &tree,const std::shared_ptr<State> &target,bool fromStart) {
                Node query{target,nullptr,0};
                auto *near=tree.nearest(&query);
                const double span=distance(near,&query);
                if(spaceInfo_->equalStates(near->state->raw(),target->raw()))
                    return std::make_pair(near,Growth::Reached);

                // Repeated collisions shrink the local extension, rather than
                // spending the whole batch on long blocked robot motions.
                const double step=range/std::min(4.,1.+0.25*near->failed);
                const bool reached=span<=step;
                auto state=std::make_shared<State>(spaceInfo_,objective_);
                space_->interpolate(near->state->raw(),target->raw(),std::min(1.,step/span),state->raw());
                ++connectionScoutAttempts_;
                const bool valid=spaceInfo_->satisfiesBounds(state->raw()) &&
                    !spaceInfo_->equalStates(near->state->raw(),state->raw()) &&
                    spaceInfo_->isValid(state->raw()) &&
                    (fromStart ? spaceInfo_->checkMotion(near->state->raw(),state->raw()) :
                                 spaceInfo_->checkMotion(state->raw(),near->state->raw()));
                scoutLastEdge_=Edge(near->state,state);
                scoutLastEdgeValid_=valid;
                graph_.recordScoutAttempt(valid);
                if(!valid)
                {
                    near->failed=std::min(near->failed+1,12u);
                    return std::make_pair(near,Growth::Trapped);
                }
                near->failed/=2;
                ++connectionScoutExtensions_;
                (fromStart ? scoutForwardEdges_ : scoutReverseEdges_).emplace_back(near->state,state);
                return std::make_pair(add(tree,state,near),reached ? Growth::Reached : Growth::Advanced);
            };
            while(!stop())
            {
                auto &active=fromStart ? forward : reverse;
                auto &other=fromStart ? reverse : forward;
                if (!context.connectionTarget)
                {
                    context.sampler->sampleUniform(context.random->raw());
                    const auto a=grow(active,context.random,fromStart);
                    if(a.second!=Growth::Trapped)
                    {
                        context.connectionTarget=a.first;
                        context.connectionSteps=0;
                    }
                    else fromStart=!fromStart;
                }
                else
                {
                    auto *target=context.connectionTarget;
                    const auto b=grow(other,target->state,!fromStart);
                    ++context.connectionSteps;
                    if(b.second==Growth::Reached)
                    {
                        auto *left=fromStart ? target : b.first;
                        auto *right=fromStart ? b.first : target;
                        std::vector<std::shared_ptr<State>> path,tail;
                        for(auto *node=left;node;node=node->parent) path.push_back(node->state);
                        std::reverse(path.begin(),path.end());
                        // The two meeting states are equal; do not duplicate them.
                        for(auto *node=right->parent;node;node=node->parent) tail.push_back(node->state);
                        path.insert(path.end(),tail.begin(),tail.end());
                        auto *goalRoot=right;
                        while(goalRoot->parent) goalRoot=goalRoot->parent;
                        if(path.size()>1) path.back()=goalRoot->state;
                        auto goal=std::dynamic_pointer_cast<base::GoalSampleableRegion>(problem_->getGoal());
                        if(path.size()<2 || !goal->isStartGoalPairValid(path.front()->raw(),path.back()->raw()))
                        { context.connectionTarget=nullptr; fromStart=!fromStart; continue; }
                        // Import the certified chain into the search graph. The incumbent,
                        // costs, queues, pruning and later optimization stay in the same search.
                        std::vector<std::shared_ptr<State>> imported{path.front()};
                        for(std::size_t i=1;i+1<path.size();++i)
                            imported.push_back(graph_.registerScoutState(path[i]->raw()));
                        imported.push_back(path.back());
                        for(std::size_t i=1;i<imported.size();++i)
                        {
                            auto parent=imported[i-1]->asForwardVertex();
                            auto child=imported[i]->asForwardVertex();
                            child->updateParent(parent);parent->addChild(child);
                            const auto cost=objective_->motionCost(imported[i-1]->raw(),imported[i]->raw());
                            child->setEdgeCost(cost);
                            imported[i]->setCurrentCostToCome(combine(imported[i-1]->getCurrentCostToCome(),cost));
                            imported[i-1]->whitelist(imported[i]);
                            graph_.registerWhitelistedState(imported[i-1]);
                            graph_.registerWhitelistedState(imported[i]);
                        }
                        connectionScoutPathStates_=imported.size();
                        updateExactSolution(imported.back());
                        restartReverseSearch();
                        forwardQueue_->clear();expandStartVerticesIntoForwardQueue();
                        connectionScoutsAttempted_=true;
                        context.connectionTarget=nullptr;
                        break;
                    }
                    if(b.second==Growth::Trapped || context.connectionSteps>=32)
                    {
                        context.connectionTarget=nullptr;
                        fromStart=!fromStart;
                    }
                }
                if(connectionScoutSingleStep_) break;
            }
            context.elapsed+=std::chrono::duration<double>(std::chrono::steady_clock::now()-started).count();
            if(context.elapsed>=connectionScoutTime_) connectionScoutsAttempted_=true;
            if(!connectionScoutSingleStep_) connectionScoutsAttempted_=true;
            if(connectionScoutsAttempted_ && !objective_->isFinite(solutionCost_) && connectionScoutReuse_)
                reuseConnectionScoutBranches();
            if(connectionScoutsAttempted_)
                OMPL_INFORM("%s: connection scouts attempts=%zu extensions=%zu path_states=%zu time=%.6f",
                        name_.c_str(),connectionScoutAttempts_,connectionScoutExtensions_,connectionScoutPathStates_,
                        context.elapsed);
        }

        void ABCITCstar::reuseConnectionScoutBranches()
        {
            using Node = ConnectionScoutState::Node;
            if (!connectionScoutReuseLimit_ || !connectionScoutState_ || scoutReusedForward_ || scoutReusedReverse_)
                return;
            // Farthest-first coverage, constrained by an ancestor-complete budget on each side.
            // The original insertion order is topological, so every imported parent already exists.
            for (const bool fromStart : {true, false})
            {
                std::vector<Node *> candidates, covered;
                std::unordered_set<Node *> selected;
                for (const auto &node : connectionScoutState_->nodes)
                    if (node->fromStart == fromStart)
                    {
                        if (node->parent) candidates.push_back(node.get());
                        else { selected.insert(node.get()); covered.push_back(node.get()); }
                    }
                std::vector<double> separations(candidates.size(), std::numeric_limits<double>::infinity());
                for (std::size_t i = 0; i < candidates.size(); ++i)
                    for (auto *root : covered)
                        separations[i] = std::min(separations[i],
                            spaceInfo_->distance(candidates[i]->state->raw(), root->state->raw()));
                std::size_t count = 0;
                while (count < connectionScoutReuseLimit_)
                {
                    Node *best = nullptr;
                    double bestDistance = -1.;
                    for (std::size_t i = 0; i < candidates.size(); ++i)
                    {
                        auto *candidate = candidates[i];
                        if (selected.count(candidate)) continue;
                        std::size_t required = 0;
                        for (auto *node = candidate; node && !selected.count(node) &&
                             required <= connectionScoutReuseLimit_ - count; node = node->parent) ++required;
                        if (count + required > connectionScoutReuseLimit_) continue;
                        if (separations[i] > bestDistance) { best = candidate; bestDistance = separations[i]; }
                    }
                    if (!best) break;
                    covered.clear();
                    for (auto *node = best; node && !selected.count(node); node = node->parent)
                    { selected.insert(node); covered.push_back(node); ++count; }
                    for (std::size_t i = 0; i < candidates.size(); ++i)
                        if (!selected.count(candidates[i]))
                            for (auto *node : covered)
                                separations[i] = std::min(separations[i],
                                    spaceInfo_->distance(candidates[i]->state->raw(), node->state->raw()));
                }
                std::unordered_map<Node *, std::shared_ptr<State>> imported;
                for (const auto &owned : connectionScoutState_->nodes)
                {
                    auto *node = owned.get();
                    if (node->fromStart != fromStart || !selected.count(node)) continue;
                    if (!node->parent) { imported.emplace(node, node->state); continue; }
                    auto state = graph_.registerScoutState(node->state->raw());
                    imported.emplace(node, state);
                    auto parent = imported.at(node->parent);
                    if (fromStart)
                    {
                        graph_.registerScoutEdge(parent, state);
                        auto parentVertex = parent->asForwardVertex();
                        auto vertex = state->asForwardVertex();
                        vertex->updateParent(parentVertex);
                        parentVertex->addChild(vertex);
                        const auto cost = objective_->motionCost(parent->raw(), state->raw());
                        vertex->setEdgeCost(cost);
                        state->setCurrentCostToCome(combine(parent->getCurrentCostToCome(), cost));
                    }
                    else
                    {
                        // This certifies state -> parent toward a goal, never reachability from a start.
                        // Leave g at infinity and let normal reverse search compute its own heuristic labels.
                        graph_.registerScoutEdge(state, parent);
                    }
                }
                (fromStart ? scoutReusedForward_ : scoutReusedReverse_) = count;
            }
            if (scoutReusedForward_ || scoutReusedReverse_)
            {
                restartReverseSearch();
                forwardQueue_->clear();
                expandStartVerticesIntoForwardQueue();
                OMPL_INFORM("%s: reused scout branches forward=%zu reverse=%zu", name_.c_str(),
                            scoutReusedForward_, scoutReusedReverse_);
            }
        }

    }
}
