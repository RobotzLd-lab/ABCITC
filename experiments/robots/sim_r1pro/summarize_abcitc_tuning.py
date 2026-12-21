#!/usr/bin/env python3
"""Summarize complete or interrupted tune_abcitc_scene runs, including failures."""
import argparse
import collections
import csv
import json
import math
from pathlib import Path
import statistics


def summarize(root):
    groups = collections.defaultdict(list)
    for path in sorted(root.glob('*/trial_details.csv')):
        profile = path.parent.name.split('_', 1)[1]
        groups[profile].extend(csv.DictReader(path.open()))
    return summarize_groups(groups)


def summarize_groups(groups):
    """Use the same definitions for one session or several frozen holdout sessions."""
    result = []
    for profile, trials in groups.items():
        n = len(trials)
        if not n:
            continue
        good = [t for t in trials if t['Success'] == 'True']
        p = len(good)/n
        z = 1.959963984540054
        center = (p+z*z/(2*n))/(1+z*z/n)
        half = z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/(1+z*z/n)
        result.append(dict(profile=profile, successes=len(good), trials=n, rate=p,
                           wilson95_low=max(0., min(p, center-half)),
                           wilson95_high=min(1., max(p, center+half)),
                           mean_wall_seconds=statistics.mean(float(t['WallTime']) for t in trials),
                           median_returned_L1=(statistics.median(float(t['ReturnedTrajectoryCostL1'])
                                                                for t in good) if good else None),
                           errors=dict(collections.Counter(t['ErrorCode'] for t in trials))))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    result = summarize(args.directory)
    print(json.dumps(result, indent=2))
    (args.directory/'summary.json').write_text(json.dumps(result, indent=2))
    if not result:
        return
    with (args.directory/'summary.csv').open('w', newline='') as handle:
        writer = csv.DictWriter(handle, fieldnames=list(result[0]))
        writer.writeheader()
        writer.writerows(result)
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(9, 4.5), constrained_layout=True)
    means = [r['rate'] for r in result]
    ax.bar(range(len(result)), means, color=['#6694b8' if r['profile']=='fit' else '#db9c65' for r in result])
    ax.errorbar(range(len(result)), means,
                yerr=[[r['rate']-r['wilson95_low'] for r in result],
                      [r['wilson95_high']-r['rate'] for r in result]],
                fmt='none', color='black', capsize=4)
    for i, r in enumerate(result):
        ax.text(i, min(1.04, r['wilson95_high']+.025),
                '%d/%d' % (r['successes'], r['trials']), ha='center')
    ax.set_xticks(range(len(result)))
    ax.set_xticklabels([r['profile'].replace('_', '\n') for r in result])
    ax.set_ylim(0, 1.12)
    ax.set_ylabel('MoveIt success rate (Wilson 95% CI)')
    ax.set_title(args.directory.name)
    fig.savefig(args.directory/'comparison.png', dpi=180)
    fig.savefig(args.directory/'comparison.pdf')


if __name__ == '__main__':
    main()
