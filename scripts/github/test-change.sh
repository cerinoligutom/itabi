# Read from main on a disposable runner. The public fetch needs no credentials.
cd "$HOME"
npm install --prefix tools --ignore-scripts "$MANAGER"
export PATH="$HOME/tools/node_modules/.bin:$PATH"
git init -q change
cd change
git remote add origin "$REPO"
git fetch --no-tags origin '+refs/heads/main:refs/remotes/origin/main' "$MERGE"
git checkout --detach "$MERGE"
pnpm install --frozen-lockfile
if [ "$EVENT" != closed ]; then
  printf '%s' "$TITLE" | pnpm commitlint
fi
pnpm check
