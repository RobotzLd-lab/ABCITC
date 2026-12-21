/* ABC-guided sampling for Flexible Informed Trees. Experimental; BSD-3-Clause. */
#ifndef OMPL_GEOMETRIC_ABCITCSTAR_ABCSAMPLER_H
#define OMPL_GEOMETRIC_ABCITCSTAR_ABCSAMPLER_H
#include "ompl/geometric/planners/informedtrees/abcitcstar/State.h"
#include "ompl/base/StateSampler.h"
#include "ompl/util/RandomNumbers.h"
#include <functional>
#include <unordered_map>
#include <array>

namespace ompl { namespace geometric { namespace abcitcstar {
struct ABCOptions
{
    // Standalone sampler defaults retain legacy behavior; ABCITCstar enables these.
    bool successFirst{false};
    bool endpointScouts{false};
    bool differentialScouts{false};
    bool coordinateScouts{false};
    // Optional query-direction scouts through the state's own interpolation API.
    // Suitable for MoveIt and manifold spaces without assuming a vector layout.
    bool interpolationScouts{false};
    double epsilon{0.4}, radius{0.12}, learningRate{0.3}, delta{0.1}, regionCap{0.35};
    unsigned int maxRegions{12}, localAttempts{24}, abandonLimit{32}, trialBudget{2};
    // Fixed scales, never per-batch min/max normalization.
    double connectionWeight{0.4}, noveltyWeight{0.6}, costWeight{0.3}, solutionWeight{0.2};
    double postCostWeight{0.7}, postSolutionWeight{1.0}, failureWeight{0.25};
    void validate() const;
};
struct ABCStatistics
{
    std::size_t batches{0}, requested{0}, baseBudget{0}, guidedBudget{0};
    std::size_t base{0}, guided{0}, attempts{0}, localRejected{0}, invalid{0}, duplicates{0}, fallback{0};
    std::size_t budgetExhausted{0};
    std::size_t interpolationProposals{0};
    std::size_t evaluated{0}, pending{0}, candidateProposals{0}, candidateChecks{0}, abandoned{0}, migrations{0}, validEdges{0}, failedEdges{0};
};
class ABCSampler
{
public:
    struct Region
    {
        std::size_t id{0}, life{1};
        bool endpoint{false};
        std::shared_ptr<State> mu, candidate;
        std::shared_ptr<State> partner;
        double radius{0}, quality{0}, reward{0};
        std::size_t allocated{0}, evaluated{0}, recentEvaluated{0}, pending{0}, noContribution{0};
        std::size_t valid{0}, invalid{0}, duplicate{0}, connections{0}, improvements{0};
        std::array<std::size_t,2> trialAllocated{{0,0}}, trialEvaluated{{0,0}}, trialPending{{0,0}};
        std::array<double,2> trialReward{{0,0}};
        std::size_t trial{0};
    };
    struct Ticket { int region{-1}; bool candidate{false}; bool employed{false}; };
    struct Origin
    {
        std::weak_ptr<State> state;
        int region{-1}; std::size_t life{0}, trial{0}, batch{0};
        bool candidate{false}, employed{false}, evaluated{false};
        std::size_t opportunities{0}, connections{0}, failures{0};
        double previousCost{std::numeric_limits<double>::infinity()}, reward{0};
    };
    explicit ABCSampler(const base::SpaceInformationPtr &si, const ABCOptions &options, const base::OptimizationObjectivePtr &objective);
    void setSeed(std::uint_fast32_t seed);
    /** Region-selection RNG seed, useful for reproducibility diagnostics. */
    std::uint_fast32_t getSeed() const { return rng_.getLocalSeed(); }
    void begin(std::size_t count, const std::vector<std::shared_ptr<State>> &states, bool solved,
               const std::function<bool(const std::shared_ptr<State>&)> &allowed = [](const std::shared_ptr<State>&){return true;},
               const std::vector<std::shared_ptr<State>> &endpoints = std::vector<std::shared_ptr<State>>());
    const Ticket &ticket(std::size_t index) const { return plan_.at(index); }
    bool propose(const Ticket &, const std::shared_ptr<State> &, const std::function<bool()> &stop,
                 const std::function<bool(const std::shared_ptr<State>&)> &allowed,
                 const std::function<bool(const std::shared_ptr<State>&)> &duplicate);
    void inserted(const Ticket &, const std::shared_ptr<State> &, bool local);
    void baseAttempt() { ++stats_.attempts; }
    void edge(const std::shared_ptr<State> &source, const std::shared_ptr<State> &target, bool valid, bool fresh);
    void solution(const std::vector<std::shared_ptr<State>> &path, double improvement);
    const ABCStatistics &statistics() const { return stats_; }
    const std::vector<Region> &regions() const { return regions_; }
    const std::unordered_map<std::size_t,Origin> &origins() const { return origins_; }
private:
    std::shared_ptr<State> clone(const std::shared_ptr<State> &) const;
    void settle();
    void credit(Origin &, double);
    void createCandidate(std::size_t);
    bool separated(const std::shared_ptr<State> &, int except=-1) const;
    void remember(const std::shared_ptr<State> &);
    base::SpaceInformationPtr si_;
    base::OptimizationObjectivePtr objective_;
    base::StateSamplerPtr sampler_;
    ABCOptions options_;
    std::function<bool(const std::shared_ptr<State>&)> allowed_;
    ompl::RNG rng_;
    bool solved_{false};
    std::size_t roundRobin_{0}, batch_{0};
    std::vector<Region> regions_;
    std::vector<Ticket> plan_;
    std::vector<std::shared_ptr<State>> seeds_, coverage_;
    std::unordered_map<std::size_t,Origin> origins_;
    ABCStatistics stats_;
    std::size_t batchLocalAttempts_{0}, localAttemptBudget_{0};
    double baseNovelty_{0}, guidedNovelty_{0};
    std::size_t baseAssessed_{0}, guidedAssessed_{0}, stagnantBatches_{0};
    double exploration_{0.8};
};
}}}
#endif
