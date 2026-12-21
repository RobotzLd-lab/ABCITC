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

#ifndef OMPL_GEOMETRIC_PLANNERS_INFORMEDTREES_ABCITCSTAR_
#define OMPL_GEOMETRIC_PLANNERS_INFORMEDTREES_ABCITCSTAR_

#include "ompl/geometric/planners/informedtrees/ABCITCSearch.h"

namespace ompl
{
    namespace geometric
    {
        /** ABCITC* connects two trees before optimizing the path. */
        class ABCITCstar : public ABCITCSearch
        {
        public:
            explicit ABCITCstar(const base::SpaceInformationPtr &spaceInfo);
            base::PlannerStatus solve(const base::PlannerTerminationCondition &terminationCondition) override;
            void clear() override;
            void clearQuery() override;

            /** Optional bidirectional, fully validated feasibility phase, followed by ABCITC optimization.
             * Configure before solve. Enabled by default for this hybrid extension. */
            void setConnectionScouts(bool value) { connectionScouts_=value; }
            bool getConnectionScouts() const { return connectionScouts_; }
            void setConnectionScoutTime(double seconds);
            double getConnectionScoutTime() const { return connectionScoutTime_; }
            void setConnectionScoutRange(double fraction);
            double getConnectionScoutRange() const { return connectionScoutRange_; }
            std::size_t getConnectionScoutAttempts() const { return connectionScoutAttempts_; }
            std::size_t getConnectionScoutExtensions() const { return connectionScoutExtensions_; }
            std::size_t getConnectionScoutPathStates() const { return connectionScoutPathStates_; }
            /** Reuse spatially separated, ancestor-complete branches when connection fails. */
            void setConnectionScoutReuse(bool value) { connectionScoutReuse_=value; }
            bool getConnectionScoutReuse() const { return connectionScoutReuse_; }
            void setConnectionScoutReuseLimit(unsigned int value) { connectionScoutReuseLimit_=value; }
            unsigned int getConnectionScoutReuseLimit() const { return connectionScoutReuseLimit_; }
            std::size_t getConnectionScoutReusedForwardStates() const { return scoutReusedForward_; }
            std::size_t getConnectionScoutReusedReverseStates() const { return scoutReusedReverse_; }
            /** Graph diagnostics; inspect only while solve is stopped. */
            std::vector<std::shared_ptr<abcitcstar::State>> getGraphStates() const { return graph_.getStates(); }
            /** Visualization mode: one extension per solve, retaining both trees.
             * The scouting budget counts planning time, excluding time between frames. */
            void setConnectionScoutSingleStep(bool value) { connectionScoutSingleStep_=value; }
            bool isConnectionScoutActive() const { return connectionScoutState_ && !connectionScoutsAttempted_; }
            const std::vector<abcitcstar::Edge> &getConnectionScoutForwardTree() const { return scoutForwardEdges_; }
            const std::vector<abcitcstar::Edge> &getConnectionScoutReverseTree() const { return scoutReverseEdges_; }
            abcitcstar::Edge getConnectionScoutLastEdge() const { return scoutLastEdge_; }
            bool getConnectionScoutLastEdgeValid() const { return scoutLastEdgeValid_; }
        private:
            struct ConnectionScoutState;
            std::shared_ptr<ConnectionScoutState> connectionScoutState_;
            bool connectionScoutSingleStep_{false}, scoutLastEdgeValid_{false};
            std::vector<abcitcstar::Edge> scoutForwardEdges_, scoutReverseEdges_;
            abcitcstar::Edge scoutLastEdge_;
            bool connectionScouts_{true}, connectionScoutsAttempted_{false};
            bool connectionScoutReuse_{true};
            unsigned int connectionScoutReuseLimit_{64};  // Non-root states per tree.
            std::size_t scoutReusedForward_{0}, scoutReusedReverse_{0};
            double connectionScoutTime_{1.0}, connectionScoutRange_{0.03};
            std::size_t connectionScoutAttempts_{0}, connectionScoutExtensions_{0}, connectionScoutPathStates_{0};
            void runConnectionScouts(const ompl::base::PlannerTerminationCondition &termination);
            void reuseConnectionScoutBranches();
        };
    }
}

#endif
