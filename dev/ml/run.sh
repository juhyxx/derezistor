#!/bin/bash
# Celý pokus od začátku (asi 2 minuty). Nejdřív jednou `node test/run.mjs`, převede fotky do test/.cache.
cd "$(dirname "$0")" && mkdir -p data || exit 1
seq 0 5 | xargs -P 6 -I{} env SHARD={}/6 node extract.mjs || exit 1
node stat.mjs || exit 1
for v in ${@:-real synth both}; do for f in 0 1 2 3 4; do echo $v $f; done; done | xargs -P 5 -n 2 node cv.mjs || exit 1
node report.mjs ${@:-real synth both}
[ -f data/cv.both.0.json ] && node combine.mjs
