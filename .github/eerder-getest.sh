#!/usr/bin/env bash
# Is precies deze code al getest? Geeft het nummer van de geslaagde run, of niets.
#
# Bij het samenvoegen van een pull request op een bijgewerkte tak zijn de bestanden op main gelijk aan die van de tak, en is
# alles daar al getest. Dan hoeft dat niet nog een keer. Bij elke twijfel (geen merge, andere bestanden, geen geslaagde run,
# GitHub antwoordt niet) komt er niets uit, en wordt alles gewoon getest.
#
# Gebruik: GH_TOKEN=… .github/eerder-getest.sh <workflowbestand>
set -uo pipefail
tak=$(git rev-parse -q --verify 'HEAD^2') || exit 0
[ "$(git rev-parse 'HEAD^{tree}')" = "$(git rev-parse "$tak^{tree}")" ] || exit 0
# alleen 'push': die draait in deze repo zelf, op precies deze commit
run=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/$1/runs?head_sha=$tak&event=push&status=success&per_page=1" \
  --jq '.workflow_runs[0].id // empty') || exit 0
[[ "$run" =~ ^[0-9]+$ ]] && echo "$run"
exit 0
