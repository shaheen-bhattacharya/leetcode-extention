chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "leetcode") {
    chrome.action.setIcon({
      path: {
        16: "icons/iconcolor.png"
      }
    });
  }

  if (message.type === "not-leetcode") {
    chrome.action.setIcon({
      path: {
        16: "icons/icongray.png"
      }
    });
  }
});