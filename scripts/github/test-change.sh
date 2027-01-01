# Read from main on a disposable runner. The public fetch needs no credentials.
cd "$HOME"
npm install --prefix tools --ignore-scripts "$MANAGER"
export PATH="$HOME/tools/node_modules/.bin:$PATH"
# Clone so Git learns the repository's object format before fetching by commit.
git clone --no-checkout --single-branch --branch main --no-tags "$REPO" change
cd change
git fetch --no-tags origin "$MERGE"
git checkout --detach "$MERGE"
pnpm install --frozen-lockfile
if [ "$EVENT" != closed ]; then
  printf '%s' "$TITLE" | pnpm commitlint
fi
pnpm check
