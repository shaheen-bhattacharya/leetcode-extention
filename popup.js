const tokenEl = document.getElementById("token");
const repoEl = document.getElementById("repo");
const branchEl = document.getElementById("branch");
const formatEl = document.getElementById("format");
const saveBtn = document.getElementById("save");
const statusEl = document.getElementById("status");

chrome.storage.sync.get(["ghToken", "ghRepo", "ghBranch", "ghFormat"], (data) => {
  if (data.ghToken) tokenEl.value = data.ghToken;
  if (data.ghRepo) repoEl.value = data.ghRepo;
  if (data.ghBranch) branchEl.value = data.ghBranch;
  if (data.ghFormat) formatEl.value = data.ghFormat;
});

saveBtn.addEventListener("click", () => {
  const token = tokenEl.value.trim();
  const repo = repoEl.value.trim();
  const branch = branchEl.value.trim() || "main";
  const format = formatEl.value;

  if (!token) {
    statusEl.className = "error";
    statusEl.textContent = "Please enter a GitHub token.";
    return;
  }
  if (!repo || !repo.includes("/")) {
    statusEl.className = "error";
    statusEl.textContent = "Please enter a valid repo (e.g. user/repo).";
    return;
  }

  chrome.storage.sync.set(
    { ghToken: token, ghRepo: repo, ghBranch: branch, ghFormat: format },
    () => {
      statusEl.className = "success";
      statusEl.textContent = "Settings saved.";
      setTimeout(() => { statusEl.textContent = ""; }, 2000);
    }
  );
});
