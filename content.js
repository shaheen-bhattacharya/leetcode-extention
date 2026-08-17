(() => {
  "use strict";

  window.addEventListener("message", (e) => {
    if (!e.data || e.data.type !== "__lcgh_submission__") return;

    var data = e.data.detail;
    if (!data || !data.code) return;

    console.log("[LC-GH] Content script received submission:", data.title, data.lang, data.code.length);
    chrome.runtime.sendMessage({
      type: "accepted",
      title: data.title,
      lang: data.lang,
      code: data.code,
      submissionId: data.submissionId,
      runtime: data.runtime,
      memory: data.memory
    });
  });

  var onLeetcode = /leetcode\.com/.test(window.location.hostname);
  chrome.runtime.sendMessage({
    type: onLeetcode ? "leetcode" : "not-leetcode"
  });
})();
