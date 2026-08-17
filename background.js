(() => {
  "use strict";

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status !== "complete") return;
    if (!tab.url || !tab.url.includes("leetcode.com")) return;

    chrome.scripting.executeScript({
      target: { tabId: tabId, allFrames: false },
      world: "MAIN",
      func: () => {
        if (window.__lcgh_interceptor__) return;
        window.__lcgh_interceptor__ = true;
        console.log("[LC-GH] Interceptor injected into page");

        window.__lcgh_pending = {};

        function lcghNotifyAccepted(titleSlug, lang, code, submissionId) {
          console.log("[LC-GH] Pushing accepted solution:", titleSlug, lang);
          window.postMessage({
            type: "__lcgh_submission__",
            detail: { title: titleSlug, lang: lang, code: code, submissionId: submissionId || null, runtime: null, memory: null }
          }, "*");
        }

        function lcghReadBlobAsText(blob, callback) {
          var reader = new FileReader();
          reader.onload = function () { callback(reader.result); };
          reader.onerror = function () { callback(null); };
          reader.readAsText(blob);
        }

        var origFetch = window.fetch;

        window.fetch = function () {
          var url = typeof arguments[0] === "string" ? arguments[0] : (arguments[0] && arguments[0].url) || "";

          if (url.indexOf("/submissions/detail/") !== -1 && url.indexOf("/check") !== -1) {
            return origFetch.apply(this, arguments).then(function (response) {
              var clone = response.clone();

              clone.json().then(function (body) {
                try {
                  if (!body) return;

                  var state = body.state || body.status || "";
                  var runSuccess = body.run_success;
                  var submissionId = body.submission_id || body.id;

                  console.log("[LC-GH] Submission check:", state, "run_success:", runSuccess, "id:", submissionId, "body:", JSON.stringify(body).substring(0, 500));

                  if (state === "SUCCESS" && runSuccess === true) {
                    var parts = window.location.pathname.split("/").filter(Boolean);
                    var titleSlug = "";
                    var idx = parts.indexOf("problems");
                    if (idx !== -1 && parts[idx + 1]) {
                      titleSlug = parts[idx + 1];
                    }
                    var lang = (body.lang || body.language || "").toLowerCase();
                    var code = null;
                    if (window.monaco) {
                      var editors = window.monaco.editor.getEditors();
                      if (editors && editors.length > 0) code = editors[0].getValue();
                    }
                    if (code) lcghNotifyAccepted(titleSlug, lang, code, submissionId);
                  }
                } catch (e) {
                  console.log("[LC-GH] Check error:", e.message);
                }
              }).catch(function (e) {
                console.log("[LC-GH] Check parse error:", e.message);
              });

              return response;
            });
          }

          return origFetch.apply(this, arguments);
        };

        var origOpen = XMLHttpRequest.prototype.open;
        var origSend = XMLHttpRequest.prototype.send;

        XMLHttpRequest.prototype.open = function (method, url) {
          this.__lcgh_url = url;
          return origOpen.apply(this, arguments);
        };

        XMLHttpRequest.prototype.send = function (body) {
          var self = this;
          var url = self.__lcgh_url || "";

          if (url.indexOf("/graphql") !== -1) {
            try {
              var payload = body ? JSON.parse(body) : null;
              var opName = payload && payload.operationName ? payload.operationName : "";
              if (opName) console.log("[LC-GH] XHR graphql op:", opName);
            } catch (e) {}
          }

          self.addEventListener("load", function () {
            if (url.indexOf("/graphql") === -1) return;

            try {
              var readAndParse = function (text) {
                if (!text) return;
                var data = JSON.parse(text);
                if (!data || !data.data) return;
                console.log("[LC-GH] XHR GraphQL keys:", Object.keys(data.data));

                var sub = null;
                if (data.data.submission_check) {
                  sub = data.data.submission_check["last submission"]
                      || data.data.submission_check.lastSubmission
                      || data.data.submission_check;
                }
                if (!sub && data.data.checkSubmission) sub = data.data.checkSubmission;
                if (!sub && data.data.submitSolution) sub = data.data.submitSolution;

                if (!sub) {
                  console.log("[LC-GH] XHR No sub field. Keys:", Object.keys(data.data));
                  return;
                }

                console.log("[LC-GH] XHR Sub:", JSON.stringify(sub).substring(0, 300));

                var status = (sub.statusDisplay || sub.status_display || sub.status || "").toLowerCase();
                if (status !== "accepted") return;

                var titleSlug = window.location.pathname.split("/").filter(Boolean).pop() || "";
                var lang = (sub.lang || sub.langSlug || "").toLowerCase();
                var code = null;
                if (window.monaco) {
                  var editors = window.monaco.editor.getEditors();
                  if (editors && editors.length > 0) code = editors[0].getValue();
                }
                if (code) lcghNotifyAccepted(titleSlug, lang, code, sub.id || null);
              };

              if (self.responseType === "blob") {
                lcghReadBlobAsText(self.response, readAndParse);
              } else if (self.responseType === "" || self.responseType === "text") {
                readAndParse(self.responseText);
              }
            } catch (e) {
              console.log("[LC-GH] XHR Error:", e.message);
            }
          });

          return origSend.apply(this, arguments);
        };
      }
    }).then(() => {
      console.log("[LC-GH] executeScript succeeded");
    }).catch((e) => {
      console.error("[LC-GH] executeScript failed:", e.message);
    });
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "leetcode") {
      chrome.action.setIcon({
        path: { 16: "icons/iconcolor.png", 32: "icons/iconcolor.png" }
      });
      return;
    }

    if (message.type === "not-leetcode") {
      chrome.action.setIcon({
        path: { 16: "icons/icongray.png", 32: "icons/icongray.png" }
      });
      return;
    }

    if (message.type === "accepted") {
      console.log("[LC-GH] Background received accepted:", message.title, message.lang, message.code ? message.code.length : 0);
      pushToGitHub(message);
      return;
    }
  });

  async function pushToGitHub(data) {
    const { title, lang, code, submissionId, runtime, memory } = data;

    const settings = await chrome.storage.sync.get([
      "ghToken", "ghRepo", "ghBranch", "ghFormat"
    ]);

    const token = settings.ghToken;
    const repo = settings.ghRepo;
    const branch = settings.ghBranch || "main";
    const format = settings.ghFormat || "raw";

    if (!token || !repo) {
      console.warn("[LC-GH] GitHub not configured. Open the extension popup. Token:", !!token, "Repo:", repo);
      return;
    }

    console.log("[LC-GH] Pushing to GitHub:", repo, branch, format);
    const ext = getFileExtension(lang);
    const filePath = format === "markdown"
      ? `solutions/${title}.${ext}.md`
      : `solutions/${title}.${ext}`;

    const content = format === "markdown"
      ? buildMarkdown(title, lang, code, submissionId, runtime, memory)
      : code;

    const encodedContent = btoa(unescape(encodeURIComponent(content)));
    const apiBase = `https://api.github.com/repos/${repo}/contents/${filePath}`;

    try {
      let sha = null;
      const existing = await fetch(apiBase, {
        headers: {
          Authorization: `token ${token}`,
          Accept: "application/vnd.github.v3+json"
        }
      });

      if (existing.ok) {
        const fileData = await existing.json();
        sha = fileData.sha;
      }

      const body = {
        message: `Add ${title} (${lang}) - LeetCode solution`,
        content: encodedContent,
        branch: branch
      };
      if (sha) body.sha = sha;

      const result = await fetch(apiBase, {
        method: "PUT",
        headers: {
          Authorization: `token ${token}`,
          Accept: "application/vnd.github.v3+json",
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });

      if (result.ok) {
        console.log(`[LC-GH Sync] Pushed ${filePath} to ${repo}`);
      } else {
        const err = await result.json();
        console.error(`[LC-GH Sync] GitHub API error: ${result.status}`, err);
      }
    } catch (err) {
      console.error("[LC-GH Sync] Network error:", err);
    }
  }

  function getFileExtension(lang) {
    const map = {
      javascript: "js", javascript_2: "js", typescript: "ts", typescript_2: "ts",
      python: "py", python3: "py",
      java: "java",
      "c++": "cpp", cpp: "cpp",
      c: "c",
      "c#": "cs", csharp: "cs",
      go: "go",
      ruby: "rb",
      swift: "swift",
      kotlin: "kt", kotlin_2: "kt",
      rust: "rs",
      scala: "scala",
      php: "php",
      dart: "dart",
      r: "r",
      lua: "lua",
      haskell: "hs",
      elixir: "ex",
      erlang: "erl",
      bash: "sh", shell: "sh",
      sql: "sql",
      matrix: "cpp",
      pythondata: "py"
    };
    return map[lang] || "txt";
  }

  function buildMarkdown(title, lang, code, submissionId, runtime, memory) {
    let md = `# ${title}\n\n`;
    md += `**Language:** ${lang}\n`;
    if (runtime) md += `**Runtime:** ${runtime}\n`;
    if (memory) md += `**Memory:** ${memory}\n`;
    if (submissionId) md += `**Submission ID:** ${submissionId}\n`;
    md += `\n## Solution\n\n`;
    md += `\`\`\`${lang}\n${code}\n\`\`\`\n`;
    return md;
  }
})();
