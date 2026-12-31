#!/usr/bin/env bash
# 테스트와 빌드가 통과하면 dist만 gh-pages 브랜치에 올린다. (npm run deploy)
set -euo pipefail
cd "$(dirname "$0")/.."

npm test
npm run build
touch dist/.nojekyll

git fetch -q origin gh-pages 2>/dev/null || true
parent=$(git rev-parse -q --verify refs/remotes/origin/gh-pages || true)

# 작업 폴더와 스테이징을 건드리지 않도록 임시 인덱스를 쓴다.
export GIT_INDEX_FILE="$(git rev-parse --absolute-git-dir)/deploy-index"
trap 'rm -f "$GIT_INDEX_FILE"' EXIT
rm -f "$GIT_INDEX_FILE"
git --work-tree=dist add -A -f .
tree=$(git write-tree)
commit=$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "배포: $(git rev-parse --short HEAD)")
git push origin "$commit:refs/heads/gh-pages"
